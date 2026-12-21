// `claude plugin test`, run by ../run-plugin-test.mjs on a copy of the plugin: the real hooks module inside
// the engine's own runtime. The test's hooks stand for the machine beneath the mod: `step.mjs` as a scripted
// process, the file system in a Map, the Agent tool. The kit drops the agentId a hook answers `agent.spawn`
// with (core alone sets it), so a spawned agent counts as not started here; the Node tests under
// tests/skraft-design/unit/claude-mod/ drive the answered path (turn.complete) with scripted `$` functions.
import { describe, expect, mock, test } from 'claude-code/testing'

const NAME = 'skraft-design'
const CWD = '/work'
const DISPATCH = {
  agent: 'design-solution-researcher',
  qualified: 'skraft-design:design-solution-researcher',
  model: 'sonnet',
  prompt: 'Your brief is the file /work/run/dispatch-1.brief.md.\nOutput exactly what it says.',
  brief: '/work/run/dispatch-1.brief.md',
  reply: '/work/run/dispatch-1.reply.md',
}
const QUESTION = { key: 'blocked-1', kind: 'blocked', text: 'The run is blocked. What now?', options: ['STOP'], refusals: [], header: 'Blocked' }
const step = (status: string, more: object = {}) => ({ status, slug: 'issue-42', phase: 'RESEARCH', code: null, reason: '', dispatches: [], then: null, ...more })

type Process = { op: string; args: any; cwd?: string; env?: Record<string, string> }

const world = ($: any, on: any, script: Record<string, object[]>, answers: string[] = []) => {
  const processes: Process[] = []
  const spawns: any[] = []
  const asks: any[] = []
  const written: Array<[string, string]> = []
  const logs: string[] = []
  on('session.start', ($$: any, e: any) => ({ cwd: e.cwd }))
  on('command.register', ($$: any, e: any) => ({ value: { command: e.name } }))
  on('session.cwd', () => ({ value: CWD }))
  on('session.usage', () => ({ value: { startedAt: 0, context: {}, rateLimits: [] } }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.log', ($$: any, e: any) => {
    logs.push(typeof e === 'string' ? e : e.text)
    return { value: undefined }
  })
  on('process.run', ($$: any, e: any) => {
    if (e.argv[0] === 'git') return { value: { exitCode: 0, stdout: `${CWD}\n`, stderr: '' } }
    const [, script_, op, args] = e.argv
    processes.push({ op, args: JSON.parse(args), cwd: e.init?.cwd, env: e.init?.env })
    return { value: { exitCode: 0, stdout: `${JSON.stringify(script[op]?.shift() ?? step('done'))}\n`, stderr: '' } }
  })
  on('fs.write', ($$: any, e: any) => {
    written.push([e.path, e.text])
    return { value: undefined }
  })
  on('agent.spawn', ($$: any, e: any) => {
    spawns.push({ prompt: e.prompt, subagentType: e.subagentType ?? e.subagent_type, model: e.model })
    return { model: 'test', agentId: `agent-${spawns.length}` }
  })
  // `$.ui.ask` is a `tool.call` of AskUserQuestion: a denied one is a dismissed dialog.
  on('tool.call', { tool: 'AskUserQuestion' }, ($$: any, e: any) => {
    asks.push(e)
    if (answers.length === 0) return { deny: 'dismissed' }
    return { result: { questions: e.questions, answers: { [e.questions[0].question]: answers.shift() } } }
  })
  on('turn.complete', () => ({ text: '' }))
  return { processes, spawns, asks, written, logs }
}

const settle = async (clock: any) => {
  for (let i = 0; i < 200; i += 1) await clock.settle()
}

describe('skraft-design mod', () => {
  test('the command starts the run from code: step.mjs start from the repository, the qualified agent with the exact prompt', { timeoutMs: 20_000 } as any, async ($, on) => {
    const clock = mock.clock(on)
    const { processes, spawns, logs } = world($, on, { start: [step('dispatch', { dispatches: [DISPATCH], then: 'record' })], record: [step('done')] })
    await $.session.start({ surface: 'terminal', isInteractive: true, cwd: CWD } as any)

    const started = await $.command.run({ command: NAME, args: '42' } as any)
    expect(started.text).toMatch(/started in the background/)
    expect(spawns).toEqual([])
    await settle(clock)

    expect(processes.map((run) => run.op)).toEqual(['start', 'record'])
    expect(processes[0].args).toEqual({ issue: 42 })
    expect([processes[0].cwd, processes[0].env]).toEqual([CWD, { SKRAFT_AGENT_HOST: 'claude-code' }])
    expect(spawns).toEqual([{ prompt: DISPATCH.prompt, subagentType: DISPATCH.qualified, model: 'sonnet' }])
    expect(logs.join('\n')).toMatch(/done at RESEARCH/)
  })

  test('a question is asked with the engine\'s exact text and options; a dismissed dialog pauses the run with nothing answered', { timeoutMs: 20_000 } as any, async ($, on) => {
    const clock = mock.clock(on)
    const { processes, asks, logs } = world($, on, { start: [step('waiting', { then: 'next' })], status: [{ question: QUESTION }] })
    await $.session.start({ surface: 'terminal', isInteractive: true, cwd: CWD } as any)
    await $.command.run({ command: NAME, args: '#42' } as any)
    await settle(clock)

    expect(asks).toHaveLength(1)
    expect(asks[0].questions[0].question).toBe(QUESTION.text)
    expect(asks[0].questions[0].header).toBe(QUESTION.header)
    expect(processes.map((run) => run.op)).toEqual(['start', 'status'])
    expect(logs.join('\n')).toMatch(/paused at RESEARCH/)
    const again = await $.command.run({ command: NAME, args: 'status' } as any)
    expect(again.text).toMatch(/paused/)
  })

  test('an answer chosen in the dialog goes to the engine as host-answer', { timeoutMs: 20_000 } as any, async ($, on) => {
    const clock = mock.clock(on)
    const { processes, asks } = world($, on, { start: [step('waiting', { then: 'next' })], status: [{ question: { ...QUESTION, options: ['CONTINUE', 'STOP'] } }], 'host-answer': [{ ok: true, slug: 'issue-42', key: QUESTION.key }], next: [step('done')] }, ['STOP'])
    await $.session.start({ surface: 'terminal', isInteractive: true, cwd: CWD } as any)
    await $.command.run({ command: NAME, args: '42' } as any)
    await settle(clock)

    expect(asks[0].questions[0].options.map((option: any) => option.label)).toEqual(['CONTINUE', 'STOP'])
    expect(processes.map((run) => run.op)).toEqual(['start', 'status', 'host-answer', 'next'])
    expect(processes[2].args).toEqual({ key: QUESTION.key, answer: 'STOP', reason: null, by: 'host' })
  })

  test('a bad argument answers with the usage and starts nothing', async ($, on) => {
    const { processes } = world($, on, {})
    await $.session.start({ surface: 'terminal', isInteractive: true, cwd: CWD } as any)
    const answered = await $.command.run({ command: NAME, args: 'banana' } as any)
    expect(answered.text).toMatch(/^Usage: \/skraft-design /)
    expect(processes).toEqual([])
  })
})
