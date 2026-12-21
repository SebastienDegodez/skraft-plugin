import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHostConductor } from '../../../../plugins/skraft-design/engine/application/pipeline/host-conductor.mjs'

const dispatchOf = (name, n = 1) => ({ agent: name, qualified: `skraft-design:${name}`, model: null, prompt: `Your brief is the file /run/dispatch-${n}.brief.md.`, brief: `/run/dispatch-${n}.brief.md`, reply: `/run/dispatch-${n}.reply.md` })
const stepOf = (status, more = {}) => ({ status, slug: 'issue-42', phase: 'RESEARCH', code: null, reason: '', dispatches: [], then: null, ...more })
const dispatching = (...names) => stepOf('dispatch', { dispatches: names.map((name, index) => dispatchOf(name, index + 1)), then: 'record' })
const done = () => stepOf('done')
const waiting = () => stepOf('waiting', { then: 'next' })
const QUESTION = { key: 'architecture-blocked-1', kind: 'architecture-blocked', text: 'Continue?', options: ['CONTINUE', 'STOP'], refusals: [], header: 'Blocked' }
const UNFORESEEN = { ...QUESTION, key: 'research-1', kind: 'unforeseen', options: ['RETRY', 'RETRY_WITH_NOTE', 'STOP'] }
const ACCEPTED = { ok: true, slug: 'issue-42', key: 'k', code: null, reason: 'answered' }
const refused = (code, reason = 'refused') => ({ ok: false, slug: 'issue-42', key: 'k', code, reason })

/** Scripted RunSteps and ConductorHost: each call is listed in `calls`, in order. */
const world = ({ steps = {}, host = {} } = {}) => {
  const calls = []
  const queue = (name, items) => async (...args) => { calls.push([name, ...args]); return typeof items === 'function' ? items(...args) : items.shift() }
  const fakeSteps = Object.fromEntries(['start', 'next', 'record', 'status', 'answer', 'setup'].map((name) => [name, queue(name, steps[name] ?? [])]))
  const fakeHost = {
    run: queue('run', host.run ?? (async () => ({ ok: true, text: 'reply' }))),
    writeReply: queue('writeReply', host.writeReply ?? (async () => undefined)),
    ask: queue('ask', host.ask ?? []),
    judge: queue('judge', host.judge ?? []),
    progress: queue('progress', host.progress ?? (async () => undefined)),
  }
  return { calls, conductor: createHostConductor({ steps: fakeSteps, host: fakeHost }) }
}
const names = (calls) => calls.filter(([name]) => name !== 'progress').map(([name]) => name)

test('the agent of a dispatch is started, its reply written unchanged to the reply file, then recorded', async () => {
  const reply = 'Findings\n\nskraft-reply: 0a1b\n'
  const { calls, conductor } = world({ steps: { start: [dispatching('design-solution-researcher')], record: [done()] }, host: { run: async () => ({ ok: true, text: reply }) } })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.equal(outcome.status, 'done')
  assert.deepEqual(names(calls), ['start', 'run', 'writeReply', 'record'])
  const made = calls.filter(([name]) => name !== 'progress')
  assert.deepEqual(made[0], ['start', { issue: 42 }])
  assert.equal(made[1][1].qualified, 'skraft-design:design-solution-researcher')
  assert.deepEqual(made[2], ['writeReply', '/run/dispatch-1.reply.md', reply])
})

test('without a start the run resumes where it stands', async () => {
  const { calls, conductor } = world({ steps: { next: [done()] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(names(calls), ['next'])
})

test('a run cut while its agents worked starts them again on resume, then records', async () => {
  const cut = { ...dispatching('design-solution-researcher'), status: 'refused', code: 'not-recorded' }
  const { calls, conductor } = world({ steps: { next: [cut], record: [done()] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(names(calls), ['next', 'run', 'writeReply', 'record'])
})

test('any other refusal ends the conduct, whatever it lists', async () => {
  const { calls, conductor } = world({ steps: { next: [{ ...dispatching('design-solution-researcher'), status: 'refused', code: 'loop-file-unreadable' }] } })
  assert.equal((await conductor.conduct()).code, 'loop-file-unreadable')
  assert.deepEqual(names(calls), ['next'])
})

test('the agents of a dispatch are started one after the other', async () => {
  let running = 0
  const overlaps = []
  const run = async () => { running += 1; overlaps.push(running); await new Promise((resolve) => setTimeout(resolve, 5)); running -= 1; return { ok: true, text: 'x' } }
  const { conductor } = world({ steps: { next: [dispatching('a', 'b', 'c')], record: [done()] }, host: { run } })
  await conductor.conduct()
  assert.deepEqual(overlaps, [1, 1, 1])
})

test('an agent that did not finish leaves no reply: the engine turns the missing reply into its own incident', async () => {
  const { calls, conductor } = world({ steps: { next: [dispatching('design-solution-researcher')], record: [done()] }, host: { run: async () => ({ ok: false, text: 'half', error: 'it crashed' }) } })
  await conductor.conduct()
  assert.deepEqual(names(calls), ['next', 'run', 'record'])
})

test('an agent a person stopped pauses the run with nothing recorded', async () => {
  const { calls, conductor } = world({ steps: { next: [dispatching('a')] }, host: { run: async () => ({ ok: false, text: '', interrupted: true }) } })
  const outcome = await conductor.conduct()
  assert.deepEqual([outcome.status, outcome.code], ['blocked', 'agent-interrupted'])
  assert.deepEqual(names(calls), ['next', 'run'])
})

test('a person answers a human question: the answer is relayed as the host, then the run goes on', async () => {
  const { calls, conductor } = world({ steps: { next: [waiting(), done()], status: [{ question: QUESTION }], answer: [ACCEPTED] }, host: { ask: [{ answer: 'CONTINUE', reason: null }] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(names(calls), ['next', 'status', 'ask', 'answer', 'next'])
  assert.deepEqual(calls.find(([name]) => name === 'answer')[1], { key: 'architecture-blocked-1', answer: 'CONTINUE', reason: null, by: 'host' })
  assert.equal(calls.find(([name]) => name === 'ask')[1], QUESTION)
})

test('a dismissed dialog pauses the run on its question, nothing recorded and nothing answered', async () => {
  const { calls, conductor } = world({ steps: { next: [waiting()], status: [{ question: QUESTION }] }, host: { ask: [null] } })
  const outcome = await conductor.conduct()
  assert.deepEqual([outcome.status, outcome.paused], ['waiting', true])
  assert.deepEqual(names(calls), ['next', 'status', 'ask'])
})

test('an answer the engine refuses as invalid is asked again, with what the engine said', async () => {
  const { calls, conductor } = world({ steps: { next: [waiting(), done()], status: [{ question: QUESTION }], answer: [refused('invalid-answer', 'the answer must be one of CONTINUE, STOP'), ACCEPTED] }, host: { ask: [{ answer: 'maybe', reason: null }, { answer: 'STOP', reason: null }] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.equal(calls.filter(([name]) => name === 'ask').length, 2)
  assert.deepEqual(calls.filter(([name]) => name === 'ask')[1][2], { refusal: 'the answer must be one of CONTINUE, STOP' })
})

test('a person who keeps answering wrongly is asked three times, then the run waits for decide', async () => {
  const bad = () => refused('invalid-answer')
  const { calls, conductor } = world({ steps: { next: [waiting()], status: [{ question: QUESTION }], answer: [bad(), bad(), bad(), bad()] }, host: { ask: [1, 2, 3, 4].map(() => ({ answer: 'maybe', reason: null })) } })
  const outcome = await conductor.conduct()
  assert.deepEqual([outcome.status, outcome.paused, outcome.code], ['waiting', true, 'invalid-answer'])
  assert.equal(calls.filter(([name]) => name === 'ask').length, 3)
  assert.equal(names(calls).at(-1), 'answer')
})

test('an unforeseen incident is judged by the host model, never put to a person', async () => {
  const judgment = { answer: 'RETRY', model: 'observed-model', cost: 0.02, costUnit: 'USD' }
  const { calls, conductor } = world({ steps: { next: [waiting(), done()], status: [{ question: UNFORESEEN }], answer: [ACCEPTED] }, host: { judge: [judgment] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(names(calls), ['next', 'status', 'judge', 'answer', 'next'])
  assert.deepEqual(calls.find(([name]) => name === 'answer')[1], { key: 'research-1', answer: 'RETRY', reason: undefined, by: 'host-llm', model: 'observed-model', cost: 0.02, costUnit: 'USD' })
})

test('an unforeseen incident the engine will not let the host judge is put to a person', async () => {
  const { calls, conductor } = world({ steps: { next: [waiting(), done()], status: [{ question: UNFORESEEN }], answer: [refused('human-required'), ACCEPTED] }, host: { judge: [{ answer: 'RETRY', model: 'm', cost: 0, costUnit: 'USD' }], ask: [{ answer: 'STOP', reason: null }] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(names(calls), ['next', 'status', 'judge', 'answer', 'ask', 'answer', 'next'])
  assert.equal(calls.filter(([name]) => name === 'answer')[1][1].by, 'host')
})

test('a host with no judgment to give pauses the run on the incident', async () => {
  const { calls, conductor } = world({ steps: { next: [waiting()], status: [{ question: UNFORESEEN }] }, host: { judge: [null] } })
  const outcome = await conductor.conduct()
  assert.deepEqual([outcome.status, outcome.paused], ['waiting', true])
  assert.deepEqual(names(calls), ['next', 'status', 'judge'])
})

test('a judgment the engine finds invalid goes on, so the run stops as the engine decided', async () => {
  const { calls, conductor } = world({ steps: { next: [waiting(), stepOf('blocked', { code: 'invalid-judgment' })], status: [{ question: UNFORESEEN }], answer: [refused('invalid-judgment')] }, host: { judge: [{ answer: 'RETRY', model: 'm', cost: 0, costUnit: 'USD' }] } })
  assert.equal((await conductor.conduct()).status, 'blocked')
  assert.equal(names(calls).at(-1), 'next')
})

test('any other refusal of an answer ends the conduct with a fixed outcome, never the engine text', async () => {
  const { conductor } = world({ steps: { next: [waiting()], status: [{ question: QUESTION }], answer: [refused('journal-changed', 'C:\\secret\\path changed')] }, host: { ask: [{ answer: 'CONTINUE', reason: null }] } })
  const outcome = await conductor.conduct()
  assert.deepEqual([outcome.paused, outcome.code], [true, 'journal-changed'])
  assert.doesNotMatch(JSON.stringify(outcome), /secret/)
})

test('a run that ends or blocks is returned as the engine said it, after each step was shown', async () => {
  const { calls, conductor } = world({ steps: { next: [dispatching('a')], record: [stepOf('blocked', { code: 'agent-failed', reason: 'stop' })] } })
  const outcome = await conductor.conduct()
  assert.deepEqual([outcome.status, outcome.code], ['blocked', 'agent-failed'])
  assert.deepEqual(calls.filter(([name]) => name === 'progress').map(([, step]) => step.status), ['dispatch', 'blocked'])
})

test('a failing host never throws out of the run: it is an outcome with a fixed reason', async () => {
  const { conductor } = world({ steps: { next: [dispatching('a')] }, host: { writeReply: async () => { throw new Error('EACCES /home/someone/secret') } } })
  const outcome = await conductor.conduct()
  assert.deepEqual([outcome.status, outcome.code], ['blocked', 'conductor-failed'])
  assert.doesNotMatch(JSON.stringify(outcome), /EACCES|secret/)
})

test('a failing agent start is a failed agent, left to the engine', async () => {
  const { calls, conductor } = world({ steps: { next: [dispatching('a')], record: [done()] }, host: { run: async () => { throw new Error('boom') } } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(names(calls), ['next', 'run', 'record'])
})

test('a cancellation is the one thing rethrown', async () => {
  const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' })
  const { conductor } = world({ steps: { next: [dispatching('a')] }, host: { run: async () => { throw abort } } })
  await assert.rejects(conductor.conduct(), { name: 'AbortError' })
})

test('a run that never settles is cut off with a fixed outcome', async () => {
  const forever = () => dispatching('a')
  const { conductor } = world({ steps: { next: [forever()], record: () => forever() } })
  assert.equal((await conductor.conduct()).code, 'too-many-steps')
})

const CONSENT = { key: 'pullRequest', text: 'Allow skraft to publish?', options: ['YES', 'NO'] }
const INCOMPLETE = () => stepOf('refused', { slug: null, code: 'configuration-incomplete', reason: 'not set up: call skraft_design_setup (pullRequest is unanswered)' })

test('a run refused for an unsettled publication consent asks the person, keeps the answer with setup and starts again once', async () => {
  const { calls, conductor } = world({ steps: { start: [INCOMPLETE(), done()], setup: [{ ok: true, questions: [CONSENT] }, { ok: true, questions: [] }] }, host: { ask: [{ answer: 'YES', reason: null }] } })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.equal(outcome.status, 'done')
  assert.deepEqual(names(calls), ['start', 'setup', 'ask', 'setup', 'start'])
  const made = calls.filter(([name]) => name !== 'progress')
  assert.deepEqual(made[1], ['setup', {}])
  assert.deepEqual(made[2][1], { key: 'pullRequest', kind: 'configuration', text: 'Allow skraft to publish?', options: ['YES', 'NO'], refusals: [], header: 'Publication' })
  assert.ok(made[2][1].header.length <= 12)
  assert.deepEqual(made[3], ['setup', { pullRequest: true }])
  assert.deepEqual(made[4], ['start', { issue: 42 }])
})

test('NO is kept as a refused consent, and a resume with no argument is retried with next', async () => {
  const { calls, conductor } = world({ steps: { next: [INCOMPLETE(), done()], setup: [{ ok: true, questions: [CONSENT] }, { ok: true, questions: [] }] }, host: { ask: [{ answer: 'NO', reason: null }] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(calls.find(([name, args]) => name === 'setup' && args.pullRequest !== undefined), ['setup', { pullRequest: false }])
})

test('a consent question nobody answers pauses the run on the refused step', async () => {
  const { calls, conductor } = world({ steps: { start: [INCOMPLETE()], setup: [{ ok: true, questions: [CONSENT] }] }, host: { ask: [null] } })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.deepEqual([outcome.status, outcome.code, outcome.paused], ['refused', 'configuration-incomplete', true])
  assert.deepEqual(names(calls), ['start', 'setup', 'ask'])
})

test('a refusal that waits on no consent is returned as it is, with no question and no loop', async () => {
  const { calls, conductor } = world({ steps: { start: [INCOMPLETE()], setup: [{ ok: true, questions: [] }] } })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.deepEqual([outcome.status, outcome.code], ['refused', 'configuration-incomplete'])
  assert.match(outcome.reason, /pullRequest is unanswered/)
  assert.deepEqual(names(calls), ['start', 'setup'])
})

test('a consent still unsettled after setup, or a setup refused, returns the first refusal without a second start', async () => {
  for (const kept of [{ ok: true, questions: [CONSENT] }, { ok: false, code: 'invalid-config', reason: 'x' }]) {
    const { calls, conductor } = world({ steps: { start: [INCOMPLETE()], setup: [{ ok: true, questions: [CONSENT] }, kept] }, host: { ask: [{ answer: 'YES', reason: null }] } })
    const outcome = await conductor.conduct({ start: { issue: 42 } })
    assert.equal(outcome.code, 'configuration-incomplete')
    assert.deepEqual(names(calls), ['start', 'setup', 'ask', 'setup'])
  }
})
