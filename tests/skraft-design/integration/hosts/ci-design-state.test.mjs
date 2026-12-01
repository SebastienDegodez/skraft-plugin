import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { repository } from '../support/forge-on-disk.mjs'

const entry = fileURLToPath(new URL('../../../../plugins/skraft-design/engine/drivers/cli/ci-design-state.mjs', import.meta.url))

/** The executable asked for an issue, and the one JSON line it prints. */
const stateOf = ({ work, env }, issue) => {
  const result = spawnSync(process.execPath, [entry, '--issue', String(issue)], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stderr: result.stderr, stdout: result.stdout, outcome: JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}') }
}

const OPEN = { number: 60, url: 'https://github.com/acme/shop/pull/60', state: 'OPEN', body: '' }

test('a story is being designed while the run of a parent two levels above is on the real remote, its pull request open', async (t) => {
  const copy = await repository(t, { parents: { 42: 7, 7: 3 }, branches: ['design/epic-3', 'design/issue-421', 'deliver/issue-42'], pulls: { 'design/epic-3': [OPEN] } })
  const { status, stderr, outcome } = stateOf(copy, 42)
  assert.equal(status, 0, stderr)
  assert.deepEqual(outcome, { ok: true, issue: 42, state: 'in-progress', branch: 'design/epic-3', contexts: [], stories: [], reason: 'the design run on design/epic-3 is on the way: its pull request #60 is open' })
})

test('an epic answers for its open stories, each one read on the forge: its own run on the remote holds them both', async (t) => {
  const copy = await repository(t, { issues: { 7: {}, 42: {}, 43: {}, 44: { state: 'closed' } }, stories: { 7: [42, 43, 44] }, parents: { 42: 7, 43: 7, 44: 7 }, branches: ['design/epic-7'] })
  const { status, stderr, outcome } = stateOf(copy, 7)
  assert.equal(status, 0, stderr)
  assert.deepEqual(outcome, { ok: true, issue: 7, state: 'in-progress', branch: 'design/epic-7', contexts: [], stories: [{ issue: 42, state: 'in-progress' }, { issue: 43, state: 'in-progress' }], reason: 'open stories of #7: #42 in-progress, #43 in-progress' })
})

test('a closed issue is delivered', async (t) => {
  const copy = await repository(t, { issues: { 42: { state: 'closed' } } })
  assert.deepEqual(stateOf(copy, 42).outcome, { ok: true, issue: 42, state: 'delivered', branch: null, contexts: [], stories: [], reason: '#42 is closed' })
})

test('parents the forge does not give fail the job with a fixed reason, and none of what gh printed', async (t) => {
  const copy = await repository(t, { parents: null })
  const { status, stdout, stderr, outcome } = stateOf(copy, 42)
  assert.equal(status, 1)
  assert.deepEqual(outcome, { ok: false, code: 'hierarchy-unreadable', reason: 'GitHub did not return the parents of issue #42.' })
  assert.doesNotMatch(`${stdout}${stderr}`, /SECRET-STDERR/)
})

test('an issue that is no number fails the job before the forge is asked', async (t) => {
  const copy = await repository(t)
  for (const issue of ['7; echo yes', '']) assert.deepEqual([stateOf(copy, issue).status, stateOf(copy, issue).outcome.code], [1, 'invalid-request'])
})
