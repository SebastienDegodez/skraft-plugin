import { keptName, runBranch } from '../../domain/pipeline/ci-routes.mjs'
import { kindOf } from '../../domain/pipeline/run-kind.mjs'
import { CI, modeOf } from '../../domain/pipeline/run-mode.mjs'
import { loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'

/**
 * @typedef {Parameters<typeof openActiveRun>[0] & Parameters<typeof loadConfig>[0] & import('../config/forge.mjs').ForgeDeps & {
 *   files: Pick<import('../ports/tracking-files.mjs').TrackingFiles, 'folder' | 'location'>,
 *   sourceControl: Pick<import('../ports/source-control.mjs').SourceControl, 'bundle'>,
 * }} CiKeepDeps
 * @typedef {{ ok: boolean, name: string | null, folder: string | null, code: string | null, reason: string }} CiKeepOutcome
 *   name: what the job keeps the tracking folder under, carrying the commit of the run's branch; folder: the tracking folder to keep.
 */

/** The file the commits the remote did not take are kept in, in the run's folder. */
const BUNDLE = 'ci-commits.bundle'

/**
 * CI keep — what a CI job leaves for the reply that resumes its run: the run's branch on the
 * remote, where the next job checks it out, and the name its tracking folder is kept under,
 * which carries the commit that branch is at, so that a kept folder never goes with other
 * commits than its own. A run a developer started is theirs to push.
 * @param {CiKeepDeps} deps
 */
export const createCiKeep = (deps) => Object.freeze({
  /** @returns {Promise<CiKeepOutcome>} */
  keep: () => keep(deps),
})

/** Nothing to keep, which fails no job. @param {string} code @param {string} reason @returns {CiKeepOutcome} */
const nothing = (code, reason) => ({ ok: true, name: null, folder: null, code, reason })

/** @param {CiKeepDeps} deps @returns {Promise<CiKeepOutcome>} */
const keep = async (deps) => {
  const opened = await openActiveRun(deps, null)
  if (!opened.ok) return nothing('no-active-run', 'no run is active: nothing is kept')
  const { slug, journal } = opened
  if (modeOf(journal.events[0]) !== CI) return nothing('not-a-ci-run', `${slug} was not started in CI: its branch is its developer's to push`)
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return { ok: false, name: null, folder: null, code: 'config-invalid', reason: loaded.reason }
  const { codeHost } = await forgeAdapters(deps, loaded.config.forge)
  return keptOn(deps, codeHost, { slug, branch: runBranch(kindOf(journal.events[0]), slug) })
}

/** @param {CiKeepDeps} deps @param {import('../ports/code-host.mjs').CodeHost} codeHost @param {{ slug: string, branch: string }} run @returns {Promise<CiKeepOutcome>} */
const keptOn = async (deps, codeHost, { slug, branch }) => {
  const sha = await codeHost.localTip(branch)
  if (sha === null) return { ok: false, name: null, folder: null, code: 'run-branch-missing', reason: `the working copy has no branch ${branch}: no reply can resume run ${slug}` }
  const kept = { name: keptName(branch, sha), folder: deps.files.folder }
  if (await reached(codeHost, branch, sha)) return { ok: true, ...kept, code: null, reason: `${branch} is on the remote at ${sha}` }
  return { ok: false, ...kept, code: 'push-failed', reason: await unpushed(deps, { slug, branch }) }
}

/** Whether the remote shows the branch at the commit, once pushed; never forced. @param {import('../ports/code-host.mjs').CodeHost} codeHost @param {string} branch @param {string} sha */
const reached = async (codeHost, branch, sha) => {
  await codeHost.push(branch)
  const tip = await codeHost.remoteTip(branch)
  return tip.ok && tip.sha === sha
}

/** What became of the commits the remote does not show. @param {CiKeepDeps} deps @param {{ slug: string, branch: string }} run */
const unpushed = async (deps, { slug, branch }) => {
  const bundled = await deps.sourceControl.bundle('.', deps.files.location(slug, BUNDLE), branch)
  return bundled.ok
    ? `the commits of ${branch} did not reach the remote: they are in ${BUNDLE} of the kept run; fetch them from it and push the branch before any reply`
    : `the remote does not show ${branch} at its commit, and git bundled no commit: push the branch again before any reply`
}
