import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps, InMemoryGit } from '../support/in-memory-host.mjs'
import { createCiRestore } from '../../../../plugins/skraft-design/engine/application/architecture/ci-restore.mjs'

const BRANCH = 'design/epic-42-run-2'
const SLUG = 'epic-42-run-2'
const FOLDER = '.copilot-tracking/skraft-design-runs'

/**
 * The fresh working copy of the job a reply woke, on the run's branch, and the forge that holds
 * what earlier jobs kept. `keep` puts one kept run on the forge: unpacked, it writes the journal
 * line it is known by.
 */
const job = () => {
  const sourceControl = new InMemoryGit({ branch: BRANCH })
  const deps = { ...inMemoryDeps(), sourceControl }
  const { codeHost } = deps.forges.github
  const keep = ({ sha, job: number, at, expired = false, slug = SLUG, holds = `kept by job ${number}` }) => codeHost.kept.push({ name: `skraft-design-${SLUG}-at-${sha}`, job: number, at, expired,
    unpack: () => { deps.files.files.set(`${slug}/events.jsonl`, `${holds}\n`); deps.files.activeSlug = slug } })
  return { deps, codeHost, git: sourceControl, keep, restore: (branch = BRANCH) => createCiRestore(deps).restore({ branch }) }
}

const fetched = (codeHost) => codeHost.calls.filter((call) => call.startsWith('fetch '))

test('a reply restores the run kept at the commit its branch is at', async () => {
  const { deps, codeHost, keep, restore } = job()
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z' })
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, slug: restored.slug, sha: restored.sha, code: restored.code }, { ok: true, slug: SLUG, sha: 'root-0', code: null })
  assert.deepEqual(await deps.journal.lines(SLUG), ['kept by job 7001'])
  assert.equal(await deps.activePipeline.current(), SLUG)
  assert.deepEqual(fetched(codeHost), [`fetch skraft-design-${SLUG}-at-root-0 of job 7001 into ${FOLDER}`])
})

test('commits a person added on the branch since still find the run kept under them', async () => {
  const { deps, git, keep, restore } = job()
  git.commit('docs: the first design', ['docs/architecture/context-map.md'])
  keep({ sha: await git.head('.'), job: 7001, at: '2026-11-29T10:00:00Z' })
  git.commit('Merge branch main into design/epic-42-run-2', ['README.md'])
  git.commit('docs: a word fixed by hand', ['docs/architecture/context-map.md'])
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, sha: restored.sha }, { ok: true, sha: 'root-1' })
  assert.deepEqual(await deps.journal.lines(SLUG), ['kept by job 7001'])
})

test('of the runs kept at one commit the latest is restored, never an expired one', async () => {
  const { deps, codeHost, keep, restore } = job()
  keep({ sha: 'root-0', job: 7002, at: '2026-11-29T11:00:00Z' })
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z' })
  keep({ sha: 'root-0', job: 7003, at: '2026-11-29T12:00:00Z', expired: true })
  assert.equal((await restore()).ok, true)
  assert.deepEqual(await deps.journal.lines(SLUG), ['kept by job 7002'])
  assert.equal(fetched(codeHost).length, 1)
})

test('a kept run that expired is refused as expired, so that a new run is started', async () => {
  const { deps, codeHost, keep, restore } = job()
  keep({ sha: 'root-0', job: 7001, at: '2026-10-01T10:00:00Z', expired: true })
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, slug: restored.slug, code: restored.code }, { ok: false, slug: null, code: 'kept-run-expired' })
  assert.match(restored.reason, /design\/epic-42-run-2 expired/)
  assert.deepEqual(fetched(codeHost), [])
  assert.equal(await deps.activePipeline.current(), null)
})

test('a branch no run was kept under is refused, naming how far back it was looked for', async () => {
  const { codeHost, git, keep, restore } = job()
  for (let commit = 1; commit <= 25; commit += 1) git.commit(`docs: rewritten ${commit}`, ['docs/architecture/context-map.md'])
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z' })
  keep({ sha: 'root-5', job: 7002, at: '2026-11-29T11:00:00Z' })
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, code: restored.code }, { ok: false, code: 'no-kept-run' })
  assert.match(restored.reason, /no run is kept at one of the last 20 commits of design\/epic-42-run-2/)
  assert.equal(codeHost.reads.filter((read) => read.startsWith('kept ')).length, 20)
  assert.deepEqual(fetched(codeHost), [])
})

test('a tracking folder that already holds a run is left as it is', async () => {
  const { deps, codeHost, keep, restore } = job()
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z' })
  await deps.files.write('issue-7', 'events.jsonl', 'a run of this working copy\n')
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, code: restored.code }, { ok: false, code: 'run-present' })
  assert.deepEqual(codeHost.reads, [])
  assert.deepEqual(fetched(codeHost), [])
})

test('a branch that is no run of this plugin restores nothing, the forge not even asked', async () => {
  const { codeHost, restore } = job()
  for (const branch of ['deliver/issue-42', 'feat/checkout', '', null]) {
    const restored = await restore(branch)
    assert.deepEqual({ ok: restored.ok, code: restored.code }, { ok: false, code: 'invalid-request' }, String(branch))
  }
  assert.deepEqual(codeHost.reads, [])
})

test('a working copy without the branch of the run cannot tell which commits it has', async () => {
  const { codeHost, keep, restore } = job()
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z' })
  const restored = await restore('design/issue-9')
  assert.deepEqual({ ok: restored.ok, code: restored.code }, { ok: false, code: 'history-unreadable' })
  assert.match(restored.reason, /design\/issue-9/)
  assert.deepEqual(codeHost.reads, [])
})

test('a forge that does not list the kept runs fails the job with the forge\'s reason', async () => {
  const { codeHost, keep, restore } = job()
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z' })
  codeHost.fails.keptRuns = 'gh could not list the kept runs of github.com/acme/shop'
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, code: restored.code, reason: restored.reason }, { ok: false, code: 'kept-runs-unreadable', reason: 'gh could not list the kept runs of github.com/acme/shop' })
})

test('a kept run that does not download fails the job with the forge\'s reason', async () => {
  const { codeHost, keep, restore } = job()
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z' })
  codeHost.fails.fetchKept = 'gh could not download the kept run'
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, slug: restored.slug, code: restored.code, reason: restored.reason }, { ok: false, slug: null, code: 'download-failed', reason: 'gh could not download the kept run' })
})

test('what was unpacked is checked to be the run of the branch', async () => {
  const { keep, restore } = job()
  keep({ sha: 'root-0', job: 7001, at: '2026-11-29T10:00:00Z', slug: 'epic-42' })
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, slug: restored.slug, code: restored.code }, { ok: false, slug: null, code: 'kept-run-unusable' })
})

test('a working copy that cannot reach its forge restores nothing, naming what it misses', async () => {
  const { codeHost, restore } = job()
  codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  const restored = await restore()
  assert.deepEqual({ ok: restored.ok, code: restored.code, reason: restored.reason }, { ok: false, code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
})
