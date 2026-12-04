import { keptName, runOnBranch } from '../../domain/pipeline/ci-routes.mjs'
import { loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'

/**
 * @typedef {Parameters<typeof openActiveRun>[0] & Parameters<typeof loadConfig>[0] & import('../config/forge.mjs').ForgeDeps & {
 *   files: Pick<import('../ports/tracking-files.mjs').TrackingFiles, 'folder' | 'pipelines'>,
 *   sourceControl: Pick<import('../ports/source-control.mjs').SourceControl, 'lineage'>,
 * }} CiRestoreDeps
 * @typedef {{ ok: boolean, slug: string | null, sha: string | null, code: string | null, reason: string }} CiRestoreOutcome
 *   sha: the commit of the branch the run was kept at.
 */

/** How far back on the branch a kept run is looked for: past it, the run was never kept or the branch was rewritten. */
const DEPTH = 20

/**
 * CI restore — the run a reply resumes, back in the tracking folder of a fresh working copy. A
 * run is kept under the commit its branch was at (`ci keep`), so the one restored is the latest
 * kept at the newest commit of the branch that has one: the tip, or a commit under what a person
 * added since. A state kept with commits the branch does not hold is never taken.
 * @param {CiRestoreDeps} deps
 */
export const createCiRestore = (deps) => Object.freeze({
  /** @param {{ branch: unknown }} request branch: the run's, checked out in the working copy @returns {Promise<CiRestoreOutcome>} */
  restore: (request) => restore(deps, request),
})

/** Nothing restored, which fails the job. @param {string} code @param {string} reason @returns {CiRestoreOutcome} */
const refused = (code, reason) => ({ ok: false, slug: null, sha: null, code, reason })

/** @param {CiRestoreDeps} deps @param {{ branch: unknown }} request @returns {Promise<CiRestoreOutcome>} */
const restore = async (deps, { branch }) => {
  const slug = typeof branch === 'string' ? runOnBranch(branch) : null
  if (slug === null) return refused('invalid-request', 'a run is restored by the branch of a design or a delivery run')
  if ((await deps.files.pipelines()).length > 0) return refused('run-present', 'the tracking folder already holds a run: a kept run is restored into an empty one')
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return refused('config-invalid', loaded.reason)
  const { codeHost } = await forgeAdapters(deps, loaded.config.forge)
  return restoredFrom({ deps, codeHost }, { slug, branch: /** @type {string} */ (branch) })
}

/** @param {{ deps: CiRestoreDeps, codeHost: import('../ports/code-host.mjs').CodeHost }} on @param {{ slug: string, branch: string }} run */
const restoredFrom = async (on, run) => {
  const shas = await on.deps.sourceControl.lineage('.', run.branch, DEPTH)
  if (shas === null) return refused('history-unreadable', `the working copy has no branch ${run.branch}: check it out before its run is restored`)
  const found = await latestKept(on.codeHost, run, shas)
  return 'job' in found ? unpacked(on, run, found) : found
}

/**
 * The latest run kept at the newest of the commits that has one.
 * @param {import('../ports/code-host.mjs').CodeHost} codeHost @param {{ slug: string, branch: string }} run @param {string[]} shas newest first
 * @returns {Promise<{ sha: string, job: number } | CiRestoreOutcome>}
 */
const latestKept = async (codeHost, { slug, branch }, shas) => {
  let expired = false
  for (const sha of shas) {
    const listed = await codeHost.keptRuns(keptName(slug, sha))
    if (!listed.ok) return refused('kept-runs-unreadable', listed.reason)
    const latest = listed.kept.filter((kept) => !kept.expired).sort((one, other) => other.at.localeCompare(one.at))[0]
    if (latest !== undefined) return { sha, job: latest.job }
    expired ||= listed.kept.length > 0
  }
  return expired ? refused('kept-run-expired', `the run kept for ${branch} expired: start a new run of its issue`) : refused('no-kept-run', `no run is kept at one of the last ${DEPTH} commits of ${branch}: it was never kept, or the branch was rewritten since`)
}

/** @param {{ deps: CiRestoreDeps, codeHost: import('../ports/code-host.mjs').CodeHost }} on @param {{ slug: string, branch: string }} run @param {{ sha: string, job: number }} kept @returns {Promise<CiRestoreOutcome>} */
const unpacked = async ({ deps, codeHost }, { slug, branch }, { sha, job }) => {
  const got = await codeHost.fetchKept({ job, name: keptName(slug, sha), folder: deps.files.folder })
  if (!got.ok) return refused('download-failed', got.reason)
  const opened = await openActiveRun(deps, null)
  return opened.ok && opened.slug === slug
    ? { ok: true, slug, sha, code: null, reason: `the run of ${branch} kept at ${sha} is restored` }
    : refused('kept-run-unusable', `what was kept for ${branch} is not its run: nothing is resumed from it`)
}
