import { test } from 'node:test'
import assert from 'node:assert/strict'
import { register } from '../../../../plugins/skraft-deliver/engine/drivers/copilot-workflow/register.mjs'
import { issueOf, runConductorWorkflow } from '../../../../plugins/skraft-deliver/engine/drivers/copilot-workflow/conductor-workflow.mjs'
import { createSessionDirectory } from '../../../../plugins/skraft-deliver/engine/drivers/copilot-workflow/session-directory.mjs'
import { createUsageMeter } from '../../../../plugins/skraft-deliver/engine/drivers/copilot-workflow/usage-meter.mjs'
import { fakeCtx, usageEvent } from './support.mjs'

/** A simulated SDK: defineWorkflow keeps the definition, joinSession keeps its config and gives a session. */
const sdk = ({ defineFails = false, joinFails = false, startFails = false } = {}) => {
  const seen = { joins: [], logs: [], started: [] }
  const session = {
    log: async (message, options) => { seen.logs.push({ message, level: options?.level }) },
    workflow: { start: async (name, options) => { if (startFails) throw new Error('secret /path'); seen.started.push({ name, options }); return { runId: 'r', status: 'running' } } },
    rpc: { metadata: { snapshot: async () => ({ workingDirectory: '/work/copy' }) } },
  }
  return {
    seen,
    defineWorkflow: (definition) => { if (defineFails) throw new Error('bad'); return definition },
    joinSession: async (config) => { seen.joins.push(config); if (joinFails) throw new Error('refused'); return session },
  }
}
const registration = (fake, more = {}) => ({ ...fake, name: 'skraft-deliver', description: 'd', phases: [{ title: 'RESEARCH' }], answerTool: 'skraft_deliver_answer', pluginRoot: '/plugin', settleMs: 0, ...more })

test('the workflow and the command of the same name are registered; the command starts the workflow with the issue number', async () => {
  const fake = sdk()
  await register(registration(fake))
  const [join] = fake.seen.joins
  assert.equal(join.workflows[0].meta.name, 'skraft-deliver')
  assert.equal(join.commands[0].name, 'skraft-deliver')
  await join.commands[0].handler({ args: ' #42 ' })
  assert.deepEqual(fake.seen.started, [{ name: 'skraft-deliver', options: { args: { issue: 42 }, notifyOnComplete: true, logPhaseNames: true } }])
})

test('a command with no issue number, or a refused start, starts nothing and says so with a fixed message', async () => {
  const fake = sdk()
  await register(registration(fake))
  await fake.seen.joins[0].commands[0].handler({ args: 'rm -rf /' })
  assert.deepEqual(fake.seen.started, [])
  assert.match(fake.seen.logs[0].message, /takes an issue number/)
  assert.ok(!fake.seen.logs[0].message.includes('rm'))
  const failing = sdk({ startFails: true })
  await register(registration(failing))
  await failing.seen.joins[0].commands[0].handler({ args: '7' })
  assert.equal(failing.seen.logs.length, 1)
  assert.ok(!failing.seen.logs[0].message.includes('secret'))
})

test('a workflow the SDK rejects leaves no command, and is said once joined; a refused join gives null', async () => {
  const fake = sdk({ defineFails: true })
  assert.notEqual(await register(registration(fake)), null)
  assert.deepEqual(fake.seen.joins[0].commands, [])
  assert.match(fake.seen.logs[0].message, /could not be defined/)
  assert.equal(await register(registration(sdk({ joinFails: true }))), null)
})

test('the session events feed the directory and the usage meter', async () => {
  const fake = sdk()
  await register(registration(fake))
  assert.equal(typeof fake.seen.joins[0].onEvent, 'function')
  fake.seen.joins[0].onEvent({ type: 'session.context_changed', data: { cwd: '/elsewhere' } })
})

test('the issue is read from a command line or refused', () => {
  assert.equal(issueOf('42'), 42)
  assert.equal(issueOf('#42'), 42)
  for (const bad of ['', '0', '-1', '4 2', '42; ls', undefined, 42]) assert.equal(issueOf(bad), null)
})

test('the workflow refuses arguments other than a positive issue, with a reason that echoes none', async () => {
  const deps = { directory: () => '/x', pluginRoot: '/p', usage: createUsageMeter({ settleMs: 0 }), answerTool: 't' }
  for (const args of [undefined, {}, { issue: 0 }, { issue: '42' }, { issue: 42, slug: 'x' }, { issue: 1.5 }, [42]]) {
    const outcome = await runConductorWorkflow({ ...fakeCtx().ctx, args }, deps)
    assert.equal(outcome.code, 'invalid-args')
    assert.ok(!outcome.reason.includes('slug'))
  }
})

test('the session directory follows context changes and takes only an absolute path', () => {
  const directory = createSessionDirectory()
  directory.seed('relative')
  assert.equal(directory.current(), null)
  directory.seed('/start')
  directory.onEvent({ type: 'session.context_changed', data: { cwd: '/moved' } })
  directory.seed('/ignored')
  assert.equal(directory.current(), '/moved')
})

test('a usage meter counts only the sub-agent events seen while a call runs', async () => {
  const meter = createUsageMeter({ settleMs: 0 })
  meter.onEvent(usageEvent('early', 9))
  const { usage } = await meter.measure(async () => { meter.onEvent(usageEvent('a', 1)); meter.onEvent(usageEvent('b', 3)) })
  assert.deepEqual(usage, { model: 'b', cost: 4, costUnit: 'nano-AIU' })
  assert.equal((await meter.measure(async () => undefined)).usage, null)
})
