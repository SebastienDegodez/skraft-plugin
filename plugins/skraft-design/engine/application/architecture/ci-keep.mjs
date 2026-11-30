import { keptName, runBranch } from '../../domain/architecture/reply-route.mjs'
import { ciForge } from './ci-forge.mjs'
import { runMode } from './ci-mode.mjs'

/** The file the commits the remote did not take are kept in, in the run's folder. */
const BUNDLE = 'ci-commits.bundle'

/**
 * CI keep — what a CI job leaves for the reply that resumes its run (#662): the run's branch on
 * the remote, where the next job checks it out, and the name its tracking folder is kept under,
 * which carries the commit that branch is at. The job that resumes finds the folder by that
 * commit, so a kept folder never goes with other commits than its own.
 * @param {any} deps
 */
export const createCiKeep = (deps) => Object.freeze({
  keep: () => keep(deps),
})

/** Nothing to keep, which fails no job. @param {string} code @param {string} reason */
const nothing = (code, reason) => ({ ok: true, name: null, folder: null, code, reason })

/** A run no reply can resume, which fails the job. @param {string} code @param {string} reason */
const lost = (code, reason) => ({ ok: false, name: null, folder: null, code, reason })

/** Only a run started in CI is CI's to push. @param {any} deps */
const keep = async (deps) => {
  const slug = await deps.activePipeline.current()
  if (slug === null) return nothing('no-active-run', 'no run is active: nothing is kept')
  if ((await runMode(deps, slug)) !== 'ci') return nothing('not-a-ci-run', `run ${slug} was not started in CI: its branch is its developer's to push`)
  const forge = await ciForge(deps)
  return forge.ok ? keptOn(deps, forge.codeHost, slug) : lost(forge.code, forge.reason)
}

/** @param {any} deps @param {any} codeHost @param {string} slug */
const keptOn = async (deps, codeHost, slug) => {
  const branch = runBranch(slug)
  const sha = await codeHost.localTip(branch)
  if (sha === null) return lost('run-branch-missing', `the working copy has no branch ${branch}: no reply can resume run ${slug}`)
  const kept = { name: keptName(slug, sha), folder: deps.files.folder }
  if (await reached(codeHost, branch, sha)) return { ok: true, ...kept, code: null, reason: `${branch} is on the remote at ${sha}` }
  return { ok: false, ...kept, code: 'push-failed', reason: await unpushed(deps, slug, branch) }
}

/** Whether the remote shows the branch at the commit, once pushed; never forced. @param {any} codeHost @param {string} branch @param {string} sha */
const reached = async (codeHost, branch, sha) => {
  await codeHost.push(branch)
  const tip = await codeHost.remoteTip(branch)
  return tip.ok && tip.sha === sha
}

/** What became of the commits the remote does not show. @param {any} deps @param {string} slug @param {string} branch */
const unpushed = async (deps, slug, branch) => {
  const bundled = await deps.sourceControl.bundle('.', deps.files.location(slug, BUNDLE), branch)
  return bundled.ok
    ? `the commits of ${branch} did not reach the remote: they are in ${BUNDLE} of the kept run; fetch them from it and push the branch before any reply`
    : `the remote does not show ${branch} at its commit, and git bundled no commit: push the branch again before any reply`
}
