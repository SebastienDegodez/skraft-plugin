import { keptName, PLUGIN, runOn } from '../../domain/architecture/reply-route.mjs'
import { ciForge } from './ci-forge.mjs'

/** How far back on the branch a kept run is looked for: past it, the run was never kept or the branch was rewritten. */
const DEPTH = 20

/**
 * CI restore — the run a reply resumes, back in the tracking folder of a fresh working copy
 * (#662). A run is kept under the commit its branch was at (ci-keep), so the one restored is the
 * latest kept at the newest commit of the branch that has one: the tip, or a commit under what a
 * person added since. A state kept with commits the branch does not hold is never taken.
 * @param {any} deps
 */
export const createCiRestore = (deps) => Object.freeze({
  /** @param {{ branch: unknown }} request branch: the run's, checked out in the working copy */
  restore: (request) => restore(deps, request),
})

/** Nothing restored, which fails the job. @param {string} code @param {string} reason */
const refused = (code, reason) => ({ ok: false, slug: null, sha: null, code, reason })

/** @param {any} deps @param {{ branch: unknown }} request */
const restore = async (deps, { branch }) => {
  const slug = typeof branch === 'string' ? runOn(branch) : null
  if (slug === null) return refused('invalid-request', `a run is restored by the branch of a ${PLUGIN} run`)
  if ((await deps.files.pipelines()).length > 0) return refused('run-present', 'the tracking folder already holds a run: a kept run is restored into an empty one')
  const forge = await ciForge(deps)
  return forge.ok ? restoredFrom({ deps, codeHost: forge.codeHost }, { slug, branch }) : refused(forge.code, forge.reason)
}

/** @param {{ deps: any, codeHost: any }} on @param {{ slug: string, branch: string }} run */
const restoredFrom = async (on, run) => {
  const shas = await on.deps.sourceControl.lineage('.', run.branch, DEPTH)
  if (shas === null) return refused('history-unreadable', `the working copy has no branch ${run.branch}: check it out before its run is restored`)
  const found = await latestKept(on.codeHost, run, shas)
  return found.ok ? unpacked(on, run, found) : found
}

/**
 * The latest run kept at the newest of the commits that has one.
 * @param {any} codeHost @param {{ slug: string, branch: string }} run @param {string[]} shas newest first
 */
const latestKept = async (codeHost, { slug, branch }, shas) => {
  let expired = false
  for (const sha of shas) {
    const listed = await codeHost.keptRuns(keptName(slug, sha))
    if (!listed.ok) return refused('kept-runs-unreadable', listed.reason)
    const latest = latestOf(listed.kept)
    if (latest !== null) return { ok: /** @type {const} */ (true), sha, job: latest.job }
    expired ||= listed.kept.length > 0
  }
  return missing(branch, expired)
}

/** The latest of the kept runs the forge still holds; null when it holds none. @param {Array<{ job: number, at: string, expired: boolean }>} kept */
const latestOf = (kept) => kept.filter(({ expired }) => !expired).sort((one, other) => other.at.localeCompare(one.at))[0] ?? null

/** @param {string} branch @param {boolean} expired whether a run was kept there, which the forge no longer holds */
const missing = (branch, expired) => (expired
  ? refused('kept-run-expired', `the run kept for ${branch} expired: start a new run of its issue`)
  : refused('no-kept-run', `no run is kept at one of the last ${DEPTH} commits of ${branch}: it was never kept, or the branch was rewritten since`))

/** @param {{ deps: any, codeHost: any }} on @param {{ slug: string, branch: string }} run @param {{ sha: string, job: number }} kept */
const unpacked = async ({ deps, codeHost }, { slug, branch }, { sha, job }) => {
  const got = await codeHost.fetchKept({ job, name: keptName(slug, sha), folder: deps.files.folder })
  if (!got.ok) return refused('download-failed', got.reason)
  const usable = (await deps.activePipeline.current()) === slug && (await deps.journal.lines(slug)).length > 0
  return usable
    ? { ok: true, slug, sha, code: null, reason: `the run of ${branch} kept at ${sha} is restored` }
    : refused('kept-run-unusable', `what was kept for ${branch} is not its run: nothing is resumed from it`)
}
