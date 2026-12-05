import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, delivered, MAP, MERGED_MAP } from '../delivery-run/support.mjs'
import { createCiRestore } from '../../../../plugins/skraft-framework/engine/application/publish/ci-restore-usecase.mjs'

const BRANCH = 'deliver/issue-42'
const name = (sha) => `skraft-deliver-issue-42-at-${sha}`

/**
 * A runner the job of a reply starts on: the delivery a CI job kept at tip-1, its tracking folder
 * emptied as a fresh checkout has it, the branch at the given commits, newest first.
 * @param {string[]} lineage @param {Record<string, Array<{ job: number, at: string, expired?: boolean }>>} kept
 */
const freshRunner = async (lineage, kept) => {
  const delivery = await delivered({ [MAP]: MERGED_MAP }, { tracked: ['README.md', BRIEF], mode: 'ci', ...PUBLISHING })
  const { host } = delivery
  const keptFiles = new Map(host.tracking.files)
  host.tracking.files.clear()
  host.git.lineages = { [BRANCH]: lineage }
  Object.assign(host.codeHost, { kept, unpack: async () => { for (const [path, text] of keptFiles) host.tracking.files.set(path, text) } })
  return { host, restore: (branch = BRANCH) => createCiRestore(delivery.deps).restore({ branch }) }
}

test('a reply restores the latest run kept at the newest commit of its branch that has one: commits a person added since find the run kept under them, and a design of the same issue kept at the same commit is not its run', async () => {
  const design = { 'skraft-design-issue-42-at-tip-1': [{ job: 13, at: '2026-12-01T13:00:00Z' }] }
  const { host, restore } = await freshRunner(['person-2', 'person-1', 'tip-1', 'tip-0'], { ...design, [name('tip-1')]: [{ job: 7, at: '2026-12-01T10:00:00Z' }, { job: 9, at: '2026-12-01T11:00:00Z' }, { job: 11, at: '2026-12-01T12:00:00Z', expired: true }], [name('tip-0')]: [{ job: 3, at: '2026-11-30T10:00:00Z' }] })

  assert.deepEqual(await restore(), { ok: true, slug: 'issue-42', sha: 'tip-1', code: null, reason: `the run of ${BRANCH} kept at tip-1 is restored` })
  assert.deepEqual(host.codeHost.calls.filter((call) => call.startsWith('kept ') || call.startsWith('download ')), [`kept ${name('person-2')}`, `kept ${name('person-1')}`, `kept ${name('tip-1')}`, `download 9 ${name('tip-1')}`])
  assert.equal(await host.deps.activePipeline.current(), 'issue-42')
})

test('a branch whose kept run expired, or that no run was kept under, restores nothing and fails the job, saying how to go on; so does a forge that cannot list or give the kept runs', async () => {
  assert.deepEqual(await (await freshRunner(['tip-1'], { [name('tip-1')]: [{ job: 7, at: '2026-12-01T10:00:00Z', expired: true }] })).restore(), { ok: false, slug: null, sha: null, code: 'kept-run-expired', reason: `the run kept for ${BRANCH} expired: start a new run of its issue` })
  assert.deepEqual(await (await freshRunner(['tip-1', 'tip-0'], {})).restore(), { ok: false, slug: null, sha: null, code: 'no-kept-run', reason: `no run is kept at one of the last 20 commits of ${BRANCH}: it was never kept, or the branch was rewritten since` })

  const unlisted = await freshRunner(['tip-1'], { [name('tip-1')]: [{ job: 7, at: '2026-12-01T10:00:00Z' }] })
  unlisted.host.codeHost.fails = { kept: 'gh api of the artifacts failed' }
  assert.deepEqual(await unlisted.restore(), { ok: false, slug: null, sha: null, code: 'kept-runs-unreadable', reason: 'gh api of the artifacts failed' })
  const undownloaded = await freshRunner(['tip-1'], { [name('tip-1')]: [{ job: 7, at: '2026-12-01T10:00:00Z' }] })
  undownloaded.host.codeHost.fails = { download: 'gh run download 7 failed' }
  assert.deepEqual(await undownloaded.restore(), { ok: false, slug: null, sha: null, code: 'download-failed', reason: 'gh run download 7 failed' })
  assert.deepEqual(undownloaded.host.tracking.files.size, 0)
})

test('nothing is restored on a branch that is no run, into a folder that holds a run, from a history Git cannot read, from a forge the job cannot reach, nor what is not the run of the branch', async () => {
  const runner = await freshRunner(['tip-1'], { [name('tip-1')]: [{ job: 7, at: '2026-12-01T10:00:00Z' }] })
  runner.host.codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  assert.deepEqual(await runner.restore(), { ok: false, slug: null, sha: null, code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
  assert.deepEqual(runner.host.codeHost.calls.filter((call) => call.startsWith('kept ')), [])
  runner.host.codeHost.missing = null
  assert.deepEqual(await runner.restore('feat/checkout'), { ok: false, slug: null, sha: null, code: 'invalid-request', reason: 'a run is restored by the branch of a design or a delivery run' })
  assert.deepEqual(await runner.restore('deliver/issue-43'), { ok: false, slug: null, sha: null, code: 'history-unreadable', reason: 'the working copy has no branch deliver/issue-43: check it out before its run is restored' })

  const broken = await freshRunner(['tip-1'], { [name('tip-1')]: [{ job: 7, at: '2026-12-01T10:00:00Z' }] })
  broken.host.codeHost.unpack = async () => { broken.host.tracking.files.set('notes.md', 'not a run') }
  assert.deepEqual(await broken.restore(), { ok: false, slug: null, sha: null, code: 'kept-run-unusable', reason: `what was kept for ${BRANCH} is not its run: nothing is resumed from it` })

  const occupied = await freshRunner(['tip-1'], { [name('tip-1')]: [{ job: 7, at: '2026-12-01T10:00:00Z' }] })
  await occupied.host.codeHost.unpack()
  assert.deepEqual(await occupied.restore(), { ok: false, slug: null, sha: null, code: 'run-present', reason: 'the tracking folder already holds a run: a kept run is restored into an empty one' })
})
