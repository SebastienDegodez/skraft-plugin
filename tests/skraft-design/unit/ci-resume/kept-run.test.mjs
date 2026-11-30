import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { pipelineHost } from '../support/pipeline-host.mjs'
import { createDesignRun } from '../../../../plugins/skraft-design/engine/application/architecture/design-run.mjs'
import { createCiKeep } from '../../../../plugins/skraft-design/engine/application/architecture/ci-keep.mjs'

const story = (number) => ({ number, title: 'Card checkout', body: 'AC-1: the receipt is visible.', state: 'open', labels: [], story: true, forge: 'github', repository: 'shop/checkout' })

/** A working copy as a CI job leaves it, and the keep use case on it. */
const job = (options = {}) => {
  const host = pipelineHost({ slug: 'epic-42', ...options })
  const deps = { ...host.deps,
    hasher: { sha256: async (text) => createHash('sha256').update(text).digest('hex'), hmacSha256: async (key, text) => createHmac('sha256', key).update(text).digest('hex') },
    architectureForge: { read: async () => ({ ok: true, issue: story(42) }), descendants: async () => ({ ok: true, stories: [story(43), story(44)] }), research: async () => ({ ok: true, body: '' }) },
    architectureRepository: { branch: async () => ({ ok: true }), concurrent: async () => ({ ok: true, branches: [] }) },
  }
  const start = async (mode) => assert.equal((await createDesignRun(deps).start({ epic: 42, mode })).status, 'ready')
  return { host, deps, start, keep: () => createCiKeep(deps).keep() }
}

test('a CI run is kept under its name and the commit of its branch, which is pushed so that a reply finds it', async () => {
  const { host, start, keep } = job()
  await start('ci')
  host.codeHost.tip = 'c0ffee42'
  const kept = await keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, folder: kept.folder, code: kept.code }, { ok: true, name: 'skraft-design-epic-42-at-c0ffee42', folder: '.copilot-tracking/skraft-design-runs', code: null })
  assert.deepEqual(host.codeHost.remote, { 'design/epic-42': 'c0ffee42' })
  assert.deepEqual(host.git.bundles, [])
})

test('commits the remote does not take are kept in a bundle beside the run, and the job fails naming it', async () => {
  const { host, start, keep } = job()
  await start('ci')
  host.codeHost.fails.push = 'git push of design/epic-42 to origin failed or was refused'
  host.codeHost.remote['design/epic-42'] = 'someone-elses'
  const kept = await keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, code: kept.code }, { ok: false, name: 'skraft-design-epic-42-at-tip-1', code: 'push-failed' })
  assert.deepEqual(host.git.bundles, [{ dir: '.', path: '/work/.copilot-tracking/skraft-design-runs/epic-42/ci-commits.bundle', branch: 'design/epic-42' }])
  assert.match(kept.reason, /design\/epic-42 did not reach the remote: they are in ci-commits\.bundle/)
})

test('a remote that cannot be read back fails the job without promising a bundle git did not write', async () => {
  const { host, start, keep } = job()
  await start('ci')
  host.codeHost.fails.lsRemote = 'git ls-remote of design/epic-42 on origin failed'
  host.git.bundleFails = true
  const kept = await keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, code: kept.code }, { ok: false, name: 'skraft-design-epic-42-at-tip-1', code: 'push-failed' })
  assert.match(kept.reason, /git bundled no commit/)
  assert.doesNotMatch(kept.reason, /they are in/)
})

test('a run a developer started is not pushed: its branch is theirs', async () => {
  const { host, start, keep } = job()
  await start('interactive')
  const kept = await keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, folder: kept.folder, code: kept.code }, { ok: true, name: null, folder: null, code: 'not-a-ci-run' })
  assert.deepEqual(host.codeHost.calls, [])
})

test('a job that started no run has nothing to keep and does not fail for it', async () => {
  const { host, keep } = job()
  const kept = await keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, code: kept.code }, { ok: true, name: null, code: 'no-active-run' })
  assert.deepEqual(host.codeHost.calls, [])
})

test('a run whose branch the working copy lacks cannot be resumed, and the job says so', async () => {
  const { host, start, keep } = job()
  await start('ci')
  host.codeHost.tip = null
  const kept = await keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, code: kept.code }, { ok: false, name: null, code: 'run-branch-missing' })
  assert.match(kept.reason, /no branch design\/epic-42/)
  assert.deepEqual(host.codeHost.calls, [])
})

test('a working copy that cannot reach its forge keeps nothing, naming what it misses', async () => {
  const { host, start, keep } = job()
  await start('ci')
  host.codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  const kept = await keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, code: kept.code, reason: kept.reason }, { ok: false, name: null, code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
})
