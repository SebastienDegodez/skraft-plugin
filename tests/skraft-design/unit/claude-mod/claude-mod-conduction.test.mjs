import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createAnswerBook } from '../../../../plugins/skraft-design/engine/drivers/claude-mod/answer-book.mjs'
import { createAgentEfforts } from '../../../../plugins/skraft-design/engine/drivers/claude-mod/agent-efforts.mjs'
import { parseRunCommand } from '../../../../plugins/skraft-design/engine/drivers/claude-mod/command-args.mjs'
import { createModConductorHost } from '../../../../plugins/skraft-design/engine/drivers/claude-mod/conductor-host.mjs'
import { askPerson, NO_REASON, SEND } from '../../../../plugins/skraft-design/engine/drivers/claude-mod/person-dialog.mjs'
import { judgePrompt, parseJudgment } from '../../../../plugins/skraft-design/engine/drivers/claude-mod/judge.mjs'
import { createRunController } from '../../../../plugins/skraft-design/engine/drivers/claude-mod/run-controller.mjs'

const dispatch = { agent: 'design-solution-researcher', qualified: 'skraft-design:design-solution-researcher', model: 'sonnet', prompt: 'Your brief is /run/b.md.\nExact.', brief: '/run/b.md', reply: '/run/r.md' }
const QUESTION = { key: 'architecture-blocked-1', kind: 'blocked', text: 'The run is blocked.\nWhat now?', options: ['STOP'], refusals: [], header: 'Blocked' }
const CONSENT = { key: 'scenario-review-1', kind: 'scenario-review', text: 'Approve the scenarios?', options: ['APPROVED', 'REVISE'], refusals: ['REVISE'], header: 'Scenarios' }
const UNFORESEEN = { key: 'research-1', kind: 'unforeseen', text: 'Incident. Log: /run/logs/incident.log', options: ['RETRY', 'RETRY_WITH_NOTE', 'STOP'], refusals: [], header: 'Incident' }

/** A scripted `$`: spawns are listed, an agent's turn completes on the book as the module's turn.complete hook would. */
const world = ({ turns = [], cost = [0, 0.5], asks = [], spawnResult } = {}) => {
  const answers = createAnswerBook()
  const spawns = []
  const written = []
  const dialogs = []
  const shown = []
  const costs = [...cost]
  const host = {
    spawn: async (args) => {
      spawns.push(args)
      if (spawnResult) return typeof spawnResult === 'function' ? spawnResult(args) : spawnResult
      const agentId = `agent-${spawns.length}`
      const turn = turns.shift() ?? { answer: 'reply', reason: 'answer' }
      queueMicrotask(() => answers.complete({ agentId, ...turn }))
      return { agentId, model: 'claude-sonnet-x' }
    },
    answers,
    efforts: createAgentEfforts(),
    ask: async (text, options) => {
      dialogs.push([text, options])
      const given = asks.shift()
      if (given === undefined || given instanceof Error) throw given ?? new Error('dismissed')
      return given
    },
    write: async (path, text) => void written.push([path, text]),
    sessionCostUsd: async () => (costs.length > 0 ? costs.shift() : null),
    show: (line) => shown.push(line),
  }
  return { host, spawns, written, dialogs, shown, conductorHost: createModConductorHost(host) }
}

test('the command takes an issue, an epic where the plugin designs one, nothing to resume, or shows its usage', () => {
  const both = { epic: true }
  assert.deepEqual(parseRunCommand('', both), { command: 'resume' })
  assert.deepEqual(parseRunCommand('42', both), { command: 'start', start: { issue: 42 } })
  assert.deepEqual(parseRunCommand(' #42 ', both), { command: 'start', start: { issue: 42 } })
  assert.deepEqual(parseRunCommand('epic 7', both), { command: 'start', start: { epic: 7 } })
  assert.deepEqual(parseRunCommand('--epic #7', both), { command: 'start', start: { epic: 7 } })
  assert.deepEqual(parseRunCommand('status', both), { command: 'status' })
  for (const bad of ['0', 'abc', '42 43', 'epic', 'epic x', '-1']) assert.deepEqual(parseRunCommand(bad, both), { command: 'usage' }, bad)
  assert.deepEqual(parseRunCommand('epic 7', { epic: false }), { command: 'usage' })
})

test('an agent is started as its qualified name with its exact prompt and model; its last message is the answer, unchanged', async () => {
  const text = 'Findings\n  indented\n\nskraft-reply: 0a1b\n'
  const { conductorHost, spawns } = world({ turns: [{ answer: text, reason: 'answer' }] })
  const answer = await conductorHost.run(dispatch)
  assert.deepEqual(spawns, [{ prompt: dispatch.prompt, subagentType: dispatch.qualified, description: dispatch.agent, model: 'sonnet' }])
  assert.deepEqual([answer.ok, answer.text, answer.model, answer.costUsd], [true, text, 'claude-sonnet-x', 0.5])
})

test('no model is passed when the dispatch names none, and an answer that completed before anyone waited is kept', async () => {
  const { conductorHost, spawns } = world()
  await conductorHost.run({ ...dispatch, model: null })
  assert.equal('model' in spawns[0], false)
})

test('a denied or unstarted agent is no answer; one a person stopped is interrupted; a turn that did not end on an answer is not ok', async () => {
  const denied = await world({ spawnResult: { deny: 'no such agent' } }).conductorHost.run(dispatch)
  assert.deepEqual([denied.ok, denied.unavailable, denied.error], [false, true, 'no such agent'])
  const noId = await world({ spawnResult: { model: 'x' } }).conductorHost.run(dispatch)
  assert.deepEqual([noId.ok, noId.unavailable], [false, true])
  const stopped = await world({ turns: [{ answer: 'half', reason: 'aborted' }] }).conductorHost.run(dispatch)
  assert.deepEqual([stopped.ok, stopped.interrupted], [false, true])
  const failed = await world({ turns: [{ answer: 'half', reason: 'error' }] }).conductorHost.run(dispatch)
  assert.deepEqual([failed.ok, failed.interrupted], [false, undefined])
})

test('a spawn that rejects once is asked again; twice is an agent that was not started', async () => {
  let calls = 0
  const once = world({ spawnResult: async () => { calls += 1; if (calls === 1) throw new Error('x'); return { agentId: 'a', model: 'm' } } })
  queueMicrotask(() => once.host.answers.complete({ agentId: 'a', answer: 'ok', reason: 'answer' }))
  assert.equal((await once.conductorHost.run(dispatch)).ok, true)
  const twice = await world({ spawnResult: async () => { throw new Error('x') } }).conductorHost.run(dispatch)
  assert.deepEqual([twice.ok, twice.unavailable], [false, true])
})

test('the reply is written unchanged to the path the run gave', async () => {
  const { conductorHost, written } = world()
  await conductorHost.writeReply('/run/r.md', ' a\r\n\nb  ')
  assert.deepEqual(written, [['/run/r.md', ' a\r\n\nb  ']])
})

test('a question is asked with its exact text, options and header; the label chosen is the answer', async () => {
  const { conductorHost, dialogs } = world({ asks: ['APPROVED'] })
  assert.deepEqual(await conductorHost.ask(CONSENT, { refusal: null }), { answer: 'APPROVED', reason: null })
  assert.deepEqual(dialogs, [[CONSENT.text, { options: CONSENT.options, header: 'Scenarios' }]])
})

test('a refusal asks its reason next; a dismissal, or no reason, leaves the question unanswered', async () => {
  const { conductorHost, dialogs } = world({ asks: ['REVISE', 'The title is wrong'] })
  assert.deepEqual(await conductorHost.ask(CONSENT, { refusal: null }), { answer: 'REVISE', reason: 'The title is wrong' })
  assert.deepEqual(dialogs[1][1].options, NO_REASON)
  assert.equal(await world({ asks: ['REVISE', 'Not now'] }).conductorHost.ask(CONSENT, { refusal: null }), null)
  assert.equal(await world({ asks: [] }).conductorHost.ask(CONSENT, { refusal: null }), null)
})

test('text typed under Other is the reason of a question with one refusal; an instruction is shown back and sent only once confirmed', async () => {
  assert.deepEqual(await world({ asks: ['too vague'] }).conductorHost.ask(CONSENT, { refusal: null }), { answer: 'REVISE', reason: 'too vague' })
  const { conductorHost, dialogs } = world({ asks: ['Try the other branch', SEND[0]] })
  assert.deepEqual(await conductorHost.ask(QUESTION, { refusal: null }), { answer: 'Try the other branch', reason: null })
  assert.deepEqual(dialogs[1], ['Send this instruction? Try the other branch', { options: SEND, header: 'Blocked' }])
  const cancelled = world({ asks: ['first words', SEND[1], 'second words', SEND[0]] })
  assert.equal((await cancelled.conductorHost.ask(QUESTION, { refusal: null })).answer, 'second words')
  assert.equal(await world({ asks: ['words here', new Error('dismissed')] }).conductorHost.ask(QUESTION, { refusal: null }), null)
})

test('the refusal of the engine is shown before the question when it is asked again', async () => {
  const { conductorHost, dialogs } = world({ asks: ['APPROVED'] })
  await conductorHost.ask(CONSENT, { refusal: 'the answer must be one of APPROVED, REVISE' })
  assert.equal(dialogs[0][0], `the answer must be one of APPROVED, REVISE\n\n${CONSENT.text}`)
})

test('more than four options are offered in pages with a way to the rest; one option alone is joined by Answer later', async () => {
  const many = { ...CONSENT, kind: 'adr-merge-acceptance', options: ['A', 'B', 'C', 'D', 'E', 'F'], refusals: [] }
  const { conductorHost, dialogs } = world({ asks: ['More options', 'E'] })
  assert.deepEqual(await conductorHost.ask(many, { refusal: null }), { answer: 'E', reason: null })
  assert.deepEqual(dialogs.map(([, { options }]) => options), [['A', 'B', 'C', 'More options'], ['D', 'E', 'F']])
  const single = world({ asks: ['Answer later'] })
  assert.equal(await single.conductorHost.ask(QUESTION, { refusal: null }), null)
  assert.deepEqual(single.dialogs[0][1].options, ['STOP', 'Answer later'])
})

test('the architect\'s open questions are asked one by one and answered as one JSON object; STOP ends the run', async () => {
  const open = { ...QUESTION, kind: 'architecture-questions', options: ['STOP'], questions: [
    { id: 'Q1', issue: 4, criterion: 'AC-1', question: 'Keep the basket?', assumption: 'A', options: [{ id: 'A', label: 'Keep', consequence: 'cheap' }, { id: 'B', label: 'Drop', consequence: 'simple' }] },
    { id: 'Q2', issue: 4, criterion: 'AC-2', question: 'Currency?', assumption: 'A', options: [{ id: 'A', label: 'EUR', consequence: 'one' }, { id: 'B', label: 'USD', consequence: 'two' }] },
  ] }
  const { conductorHost, dialogs } = world({ asks: ['B: Drop', 'Both, per market'] })
  const given = await conductorHost.ask(open, { refusal: null })
  assert.deepEqual(JSON.parse(given.answer), { Q1: 'B', Q2: 'Both, per market' })
  assert.match(dialogs[0][0], /^Q1 \(AC-1\): Keep the basket\?\nA: Keep — cheap\nB: Drop — simple$/)
  assert.deepEqual(dialogs[0][1].options, ['A: Keep', 'B: Drop', 'STOP'])
  assert.deepEqual(await world({ asks: ['STOP'] }).conductorHost.ask(open, { refusal: null }), { answer: 'STOP', reason: null })
})

test('the judge is a small general agent given the incident text, the allowed actions and the demand for one JSON line', async () => {
  const reply = 'Read the log.\n{"answer":"retry","reason":"a transient network error"}'
  const { conductorHost, spawns } = world({ turns: [{ answer: reply, reason: 'answer' }] })
  const judgment = await conductorHost.judge(UNFORESEEN)
  assert.equal(spawns[0].subagentType, 'general-purpose')
  assert.equal(spawns[0].prompt, judgePrompt(UNFORESEEN))
  assert.match(spawns[0].prompt, /Incident\. Log: \/run\/logs\/incident\.log/)
  assert.match(spawns[0].prompt, /Allowed actions: RETRY, RETRY_WITH_NOTE, STOP/)
  assert.deepEqual(judgment, { answer: 'RETRY', reason: 'a transient network error', model: 'claude-sonnet-x', cost: 0.5, costUnit: 'USD' })
})

test('the judge runs on Haiku, never on the model of the session', async () => {
  const { conductorHost, spawns } = world({ turns: [{ answer: '{"answer":"RETRY"}', reason: 'answer' }] })
  await conductorHost.judge(UNFORESEEN)
  assert.equal(spawns[0].model, 'haiku')
})

test('the model requests of an agent go out on the effort of its dispatch while it works, those of others unchanged', async () => {
  const efforts = createAgentEfforts()
  const seen = []
  const answers = { complete: () => {}, wait: async () => { seen.push(efforts.apply({ agentId: 'a1' }), efforts.apply({ agentId: 'other' }), efforts.apply({})); return { answer: 'x', reason: 'answer' } } }
  const host = createModConductorHost({ spawn: async () => ({ agentId: 'a1', model: 'm' }), answers, efforts, ask: async () => null, write: async () => {}, sessionCostUsd: async () => 0, show: () => {} })
  await host.run({ ...dispatch, effort: 'high' })
  assert.deepEqual(seen, [{ agentId: 'a1', effort: 'high' }, { agentId: 'other' }, {}])
  assert.deepEqual(efforts.apply({ agentId: 'a1' }), { agentId: 'a1' })
  await host.run({ ...dispatch, effort: null })
  assert.deepEqual(seen[3], { agentId: 'a1' })
})

test('no judgment without a valid action, an observed cost or an observed model: the incident stays paused', async () => {
  assert.equal(await world({ turns: [{ answer: '{"answer":"EXPLODE"}', reason: 'answer' }] }).conductorHost.judge(UNFORESEEN), null)
  assert.equal(await world({ turns: [{ answer: 'no json', reason: 'answer' }] }).conductorHost.judge(UNFORESEEN), null)
  assert.equal(await world({ turns: [{ answer: '{"answer":"STOP"}', reason: 'answer' }], cost: [null, null] }).conductorHost.judge(UNFORESEEN), null)
  const unnamed = world({ spawnResult: { agentId: 'a' } })
  queueMicrotask(() => unnamed.host.answers.complete({ agentId: 'a', answer: '{"answer":"STOP"}', reason: 'answer' }))
  assert.equal(await unnamed.conductorHost.judge(UNFORESEEN), null)
  assert.equal(await world({ spawnResult: { deny: 'no' } }).conductorHost.judge(UNFORESEEN), null)
  assert.deepEqual(parseJudgment('{"answer":"stop"}', ['STOP']), { answer: 'STOP' })
})

/** The whole conduct: the real conductor over scripted step.mjs processes and the scripted `$`. */
const controllerWorld = (script, hostOptions = {}) => {
  const base = world(hostOptions)
  const processes = []
  const notices = []
  const statuses = []
  const later = []
  const session = {
    stepScript: '/plugin/engine/drivers/cli/step.mjs',
    host: base.host,
    cwd: async () => '/repo/sub',
    run: async (argv, init) => {
      processes.push([argv, init])
      if (argv[0] === 'git') return { exitCode: 0, stdout: '/repo\n', stderr: '' }
      const outcome = script[argv[2]]?.shift()
      return { exitCode: outcome?.status === 'blocked' ? 1 : 0, stdout: `${JSON.stringify(outcome)}\n`, stderr: 'progress' }
    },
    later: (run) => later.push(run),
    status: (text) => statuses.push(text),
    notify: (line) => notices.push(line),
  }
  const controller = createRunController({ name: 'skraft-design', command: '/skraft-design', epic: true })
  return { ...base, processes, notices, statuses, later, session, controller }
}
const step = (status, more = {}) => ({ status, slug: 'issue-42', phase: 'RESEARCH', code: null, reason: '', dispatches: [], then: null, ...more })
const settled = async (w) => { for (const run of w.later.splice(0)) run(); await new Promise((resolve) => setTimeout(resolve, 20)) }

test('a command starts the run in the background and answers at once; the engine runs from the repository root with the host named', async () => {
  const w = controllerWorld({ start: [step('done')] })
  const text = await w.controller.command('42', w.session)
  assert.match(text, /started in the background/)
  assert.equal(w.processes.length, 0)
  await settled(w)
  const [argv, init] = w.processes.find(([argv]) => argv[0] === 'node')
  assert.deepEqual(argv, ['node', '/plugin/engine/drivers/cli/step.mjs', 'start', '{"issue":42}'])
  assert.deepEqual([init.cwd, init.env, init.timeoutMs], ['/repo', { SKRAFT_AGENT_HOST: 'claude-code' }, 600_000])
  assert.match(w.notices[0], /^skraft-design: done at RESEARCH/)
  assert.equal(w.statuses.at(-1), undefined)
})

test('a dispatch starts its qualified agent with the exact prompt, writes the reply unchanged and records it', async () => {
  const reply = 'Done.\nskraft-reply: abc\n'
  const w = controllerWorld({ start: [step('dispatch', { dispatches: [dispatch], then: 'record' })], record: [step('done')] }, { turns: [{ answer: reply, reason: 'answer' }] })
  await w.controller.command('#42', w.session)
  await settled(w)
  assert.deepEqual(w.spawns.map(({ subagentType, prompt }) => [subagentType, prompt]), [[dispatch.qualified, dispatch.prompt]])
  assert.deepEqual(w.written, [[dispatch.reply, reply]])
  assert.deepEqual(w.processes.filter(([argv]) => argv[0] === 'node').map(([argv]) => argv[2]), ['start', 'record'])
})

test('a question is asked with the engine\'s exact text and options, and the answer goes to host-answer', async () => {
  const w = controllerWorld({ start: [step('waiting', { then: 'next' })], status: [{ question: CONSENT }], 'host-answer': [{ ok: true, slug: 'issue-42', key: CONSENT.key }], next: [step('done')] }, { asks: ['APPROVED'] })
  await w.controller.command('42', w.session)
  await settled(w)
  assert.deepEqual(w.dialogs, [[CONSENT.text, { options: CONSENT.options, header: 'Scenarios' }]])
  const answered = w.processes.find(([argv]) => argv[2] === 'host-answer')[0]
  assert.deepEqual(JSON.parse(answered[3]), { key: CONSENT.key, answer: 'APPROVED', reason: null, by: 'host' })
})

test('a dismissed dialog pauses the run: nothing is answered, and the command with no argument resumes it', async () => {
  const w = controllerWorld({ start: [step('waiting', { then: 'next' })], status: [{ question: CONSENT }], next: [step('done')] }, { asks: [] })
  await w.controller.command('42', w.session)
  await settled(w)
  assert.equal(w.processes.some(([argv]) => argv[2] === 'host-answer' || argv[2] === 'answer'), false)
  assert.match(w.notices[0], /paused at RESEARCH/)
  assert.match(await w.controller.command('status', w.session), /paused/)
  await w.controller.command('', w.session)
  await settled(w)
  assert.equal(w.processes.filter(([argv]) => argv[2] === 'next').length, 1)
})

test('an unforeseen incident is judged by an agent and answered as host-llm with its observed usage', async () => {
  const w = controllerWorld({ start: [step('waiting', { then: 'next' })], status: [{ question: UNFORESEEN }], answer: [{ ok: true, slug: 'issue-42', key: UNFORESEEN.key }], next: [step('done')] }, { turns: [{ answer: '{"answer":"STOP","reason":"unrecoverable"}', reason: 'answer' }] })
  await w.controller.command('42', w.session)
  await settled(w)
  assert.equal(w.dialogs.length, 0)
  const answered = w.processes.find(([argv]) => argv[2] === 'answer')[0]
  assert.deepEqual(JSON.parse(answered[3]), { key: UNFORESEEN.key, answer: 'STOP', reason: 'unrecoverable', by: 'host-llm', model: 'claude-sonnet-x', cost: 0.5, costUnit: 'USD' })
})

test('one run at a time: a second command while one runs says so and starts nothing', async () => {
  const w = controllerWorld({ start: [step('done')] })
  await w.controller.command('42', w.session)
  const second = await w.controller.command('43', w.session)
  assert.match(second, /already in progress/)
  assert.equal(w.later.length, 1)
  await settled(w)
  assert.match(await w.controller.command('43', w.session), /started in the background/)
})

test('a step process that prints nothing ends the conduct with an outcome, never a throw, and frees the session', async () => {
  const w = controllerWorld({})
  w.session.run = async (argv) => (argv[0] === 'git' ? { exitCode: 0, stdout: '/repo\n', stderr: '' } : { exitCode: 2, stdout: '', stderr: 'boom' })
  await w.controller.command('42', w.session)
  await settled(w)
  assert.match(w.notices[0], /blocked.*conductor-failed/)
  assert.match(await w.controller.command('42', w.session), /started in the background/)
})

test('a bad argument answers with the usage and starts nothing', async () => {
  const w = controllerWorld({})
  assert.match(await w.controller.command('banana', w.session), /^Usage: \/skraft-design <issue> \| epic <number> \| status/)
  assert.equal(w.later.length, 0)
})

for (const plugin of ['skraft-design', 'skraft-deliver']) {
  test(`${plugin}: hooks.json names its module alone and the module spells only the calls the conductor needs`, () => {
    const root = fileURLToPath(new URL(`../../../../plugins/${plugin}/hooks/`, import.meta.url))
    assert.deepEqual(JSON.parse(readFileSync(`${root}hooks.json`, 'utf8')), { modules: [`./${plugin}-mod.tsx`] })
    const source = readFileSync(`${root}${plugin}-mod.tsx`, 'utf8')
    assert.match(source, new RegExp(`const NAME = '${plugin}'`))
    assert.doesNotMatch(source.replace(/^\s*\/\/.*$/gm, ''), /\bimport\s*\(|(?<![$.\w])process\.|\brequire\(|from 'node:/)
  })
}
