import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, delivered, deliveryHost, MAP, MERGED_MAP } from '../delivery-run/support.mjs'
import { createCiKeep } from '../../../../plugins/skraft-framework/engine/application/publish/ci-keep-usecase.mjs'
import { runCli } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'

/** A delivery of story 42 that waits for a design. @param {string | undefined} mode */
const waiting = (mode) => delivered({ [MAP]: MERGED_MAP }, { tracked: ['README.md', BRIEF], mode, ...PUBLISHING })

test('a CI job keeps its run under a name that carries the commit of the run\'s branch, which it pushes so that the job of a reply checks it out', async () => {
  const { host, deps } = await waiting('ci')

  const kept = await createCiKeep(deps).keep()

  assert.deepEqual(kept, { ok: true, name: 'skraft-deliver-issue-42-at-tip-1', folder: '.copilot-tracking/skraft-plans', code: null, reason: 'deliver/issue-42 is on the remote at tip-1' })
  assert.equal(host.codeHost.remote['deliver/issue-42'], 'tip-1')
})

test('a CI job whose working copy lost the run\'s branch keeps nothing and fails: no reply could resume the run', async () => {
  const { host, deps } = await waiting('ci')
  host.codeHost.tip = null

  assert.deepEqual(await createCiKeep(deps).keep(), { ok: false, name: null, folder: null, code: 'run-branch-missing', reason: 'the working copy has no branch deliver/issue-42: no reply can resume run issue-42' })
  assert.deepEqual(host.codeHost.remote, {})
})

test('a CI job that cannot reach its forge keeps nothing and fails, naming what it misses', async () => {
  const { host, deps } = await waiting('ci')
  host.codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'

  assert.deepEqual(await createCiKeep(deps).keep(), { ok: false, name: null, folder: null, code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
  assert.deepEqual(host.codeHost.remote, {})
})

test('commits the remote does not take are kept in a bundle beside the run, and the job fails naming it', async () => {
  const { host, deps } = await waiting('ci')
  host.codeHost.fails = { push: 'git push was refused' }

  const kept = await createCiKeep(deps).keep()

  assert.deepEqual(kept, { ok: false, name: 'skraft-deliver-issue-42-at-tip-1', folder: '.copilot-tracking/skraft-plans', code: 'push-failed', reason: 'the commits of deliver/issue-42 did not reach the remote: they are in ci-commits.bundle of the kept run; fetch them from it and push the branch before any reply' })
  assert.deepEqual(host.git.bundles, [{ dir: '.', path: '/work/.copilot-tracking/skraft-plans/issue-42/ci-commits.bundle', branch: 'deliver/issue-42' }])
})

test('a run a developer started is theirs to push, and a job that started no run keeps nothing; neither fails the job', async () => {
  const developer = await waiting(undefined)
  assert.deepEqual(await createCiKeep(developer.deps).keep(), { ok: true, name: null, folder: null, code: 'not-a-ci-run', reason: 'issue-42 was not started in CI: its branch is its developer\'s to push' })
  assert.deepEqual(developer.host.codeHost.remote, {})

  assert.deepEqual(await createCiKeep(deliveryHost(PUBLISHING).deps).keep(), { ok: true, name: null, folder: null, code: 'no-active-run', reason: 'no run is active: nothing is kept' })
})

test('skraft ci keep prints only what the upload step reads, and its reason on stderr', async () => {
  const { deps } = await waiting('ci')
  const out = []
  const err = []
  const services = { pluginVersion: () => '2.0.0', workingCopyName: () => 'work', adapters: () => deps, command: () => 'skraft', confirm: async () => null }

  const code = await runCli(['ci', 'keep'], /** @type {any} */ (services), { out: (line) => out.push(line), err: (line) => err.push(line) })

  assert.deepEqual({ code, out, err }, { code: 0, out: ['name=skraft-deliver-issue-42-at-tip-1', 'path=.copilot-tracking/skraft-plans'], err: ['skraft ci keep: kept — deliver/issue-42 is on the remote at tip-1'] })
})
