import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../../../../plugins/skraft-deliver/engine/drivers/cli/step.mjs', import.meta.url))
const CONFIG = { components: [{ name: 'shop', root: '.', stack: 'typescript', paths: { src: ['src/'], tests: ['test/'] }, commands: {} }],
  publish: { pullRequest: false, visuals: false, questionVersions: { pullRequest: 2, visuals: 1 } } }

/** A working copy with the design configuration and no run, step.mjs run in it as a conductor's process would. */
const stepIn = async (t, args, env = {}) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft deliver step ')))
  t.after(() => rm(root, { recursive: true, force: true }))
  spawnSync('git', ['init', '--quiet', '--initial-branch=main', root])
  writeFileSync(join(root, 'skraft-config.json'), JSON.stringify(CONFIG))
  const result = spawnSync(process.execPath, [entry, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: root, ...env } })
  const lines = result.stdout.split('\n').filter(Boolean)
  assert.equal(lines.length, 1, `stdout holds one JSON line only: ${result.stdout}`)
  return { status: result.status, outcome: JSON.parse(lines[0]), stderr: result.stderr }
}

test('an operation the conductor does not know is refused with a fixed outcome that never echoes it', async (t) => {
  const { status, outcome } = await stepIn(t, ['rm-rf-secret', '{}'])
  assert.equal(status, 1)
  assert.deepEqual([outcome.status, outcome.code], ['refused', 'unknown-operation'])
  assert.doesNotMatch(JSON.stringify(outcome), /secret/)
})

test('the operations of the MCP loop that a conductor never conducts are refused too', async (t) => {
  for (const operation of ['draft', 'report', 'ci-check', 'reply']) {
    const { outcome } = await stepIn(t, [operation, '{}'])
    assert.equal(outcome.code, 'unknown-operation', operation)
  }
})

test('arguments that are not one JSON object are refused', async (t) => {
  const { status, outcome } = await stepIn(t, ['status', '[1]'])
  assert.deepEqual([status, outcome.code], [1, 'invalid-arguments'])
})

test('an agent host it does not know is refused', async (t) => {
  const { status, outcome } = await stepIn(t, ['status', '{}'], { SKRAFT_AGENT_HOST: 'vim' })
  assert.deepEqual([status, outcome.code], [1, 'unknown-host'])
})

test('status of a working copy with no run is one JSON line on stdout, whatever the host', async (t) => {
  for (const SKRAFT_AGENT_HOST of ['claude-code', 'copilot']) {
    const { status, outcome } = await stepIn(t, ['status', '{}'], { SKRAFT_AGENT_HOST })
    assert.deepEqual([status, outcome.status, outcome.question], [0, 'idle', null], SKRAFT_AGENT_HOST)
  }
})

test('a person\'s answer with no run to answer is refused by the engine, as the MCP answer is', async (t) => {
  for (const operation of ['answer', 'host-answer']) {
    const { status, outcome } = await stepIn(t, [operation, JSON.stringify({ key: 'architecture-blocked-1', answer: 'CONTINUE' })])
    assert.deepEqual([status, outcome.ok], [1, false], operation)
    assert.notEqual(outcome.code, 'unknown-operation')
  }
})

test('start without an issue is refused by the engine with one JSON line, nothing run', async (t) => {
  const { status, outcome } = await stepIn(t, ['start', '{}'])
  assert.deepEqual([status, outcome.status, outcome.code], [1, 'blocked', 'invalid-issue'])
})

test('setup lists the publication consent a working copy left unsettled, then keeps the answer in the local configuration', async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft deliver setup ')))
  t.after(() => rm(root, { recursive: true, force: true }))
  spawnSync('git', ['init', '--quiet', '--initial-branch=main', root])
  writeFileSync(join(root, 'skraft-config.json'), JSON.stringify({ ...CONFIG, publish: {} }))
  const call = (args) => JSON.parse(spawnSync(process.execPath, [entry, 'setup', JSON.stringify(args)], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: root } }).stdout.trim())
  const listed = call({})
  assert.ok(listed.questions.some(({ key, options }) => key === 'pullRequest' && options.join() === 'YES,NO'), JSON.stringify(listed))
  const kept = call({ pullRequest: true, visuals: false })
  assert.equal(kept.ok, true, JSON.stringify(kept))
  assert.deepEqual(kept.questions, [])
})
