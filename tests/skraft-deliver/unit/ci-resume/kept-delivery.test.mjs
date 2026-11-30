import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps, InMemoryGit } from '../support/in-memory-host.mjs'
import { createCiKeep } from '../../../../plugins/skraft-deliver/engine/application/architecture/ci-keep.mjs'
import { createCiRestore } from '../../../../plugins/skraft-deliver/engine/application/architecture/ci-restore.mjs'

const FOLDER = '.copilot-tracking/skraft-deliver-runs'

/** A runner's working copy on a delivery's branch, with the forge both plugins keep their runs on. */
const runner = (branch) => {
  const sourceControl = new InMemoryGit({ branch })
  const deps = { ...inMemoryDeps(), sourceControl }
  return { deps, codeHost: deps.forges.github.codeHost }
}

/** What a job kept on the forge under that name: unpacked, the run it holds. */
const keptAs = ({ deps, codeHost }, name, slug) => codeHost.kept.push({ name, job: 7001, at: '2026-11-29T10:00:00Z', expired: false,
  unpack: () => { deps.files.files.set(`${slug}/events.jsonl`, `${name}\n`); deps.files.activeSlug = slug } })

test('a delivery in CI is kept under the delivery plugin\'s own name, its branch pushed, from its own tracking folder', async () => {
  const { deps, codeHost } = runner('deliver/issue-42')
  deps.files.files.set('issue-42/events.jsonl', `${JSON.stringify({ type: 'run.mode', mode: 'ci' })}\n`)
  deps.files.activeSlug = 'issue-42'
  codeHost.tip = 'c0ffee42'
  const kept = await createCiKeep(deps).keep()
  assert.deepEqual({ ok: kept.ok, name: kept.name, folder: kept.folder, code: kept.code }, { ok: true, name: 'skraft-deliver-issue-42-at-c0ffee42', folder: FOLDER, code: null })
  assert.deepEqual(codeHost.remote, { 'deliver/issue-42': 'c0ffee42' })
})

test('a reply restores the delivery of its branch, never the design run kept for the same issue at the same commit', async () => {
  const job = runner('deliver/issue-42')
  keptAs(job, 'skraft-design-issue-42-at-root-0', 'issue-42')
  const lost = await createCiRestore(job.deps).restore({ branch: 'deliver/issue-42' })
  assert.deepEqual({ ok: lost.ok, code: lost.code }, { ok: false, code: 'no-kept-run' })
  keptAs(job, 'skraft-deliver-issue-42-at-root-0', 'issue-42')
  const restored = await createCiRestore(job.deps).restore({ branch: 'deliver/issue-42' })
  assert.deepEqual({ ok: restored.ok, slug: restored.slug, sha: restored.sha, code: restored.code }, { ok: true, slug: 'issue-42', sha: 'root-0', code: null })
  assert.deepEqual(await job.deps.journal.lines('issue-42'), ['skraft-deliver-issue-42-at-root-0'])
  assert.deepEqual(job.codeHost.calls.filter((call) => call.startsWith('fetch ')), [`fetch skraft-deliver-issue-42-at-root-0 of job 7001 into ${FOLDER}`])
})

test('a design branch is no delivery to restore', async () => {
  const { deps, codeHost } = runner('design/issue-42')
  const refused = await createCiRestore(deps).restore({ branch: 'design/issue-42' })
  assert.deepEqual({ ok: refused.ok, code: refused.code }, { ok: false, code: 'invalid-request' })
  assert.deepEqual(codeHost.reads, [])
})
