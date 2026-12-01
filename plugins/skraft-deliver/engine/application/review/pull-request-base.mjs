import { branchName } from '../../domain/review/pull-request-tests.mjs'

/**
 * What the review's stages that call no model read of a pull request first (#662): the branch it
 * merges into, where it forks from it, and its own commit, from the working copy's git.
 */

export const ASKED = 'a check takes the branch the pull request merges into, by its name'

/** @param {unknown} request */
export const askedRightly = (request) => request !== null && typeof request === 'object' && Object.keys(request).every((key) => key === 'base') && branchName(/** @type {any} */ (request).base)

/** @param {string} branch */
export const unfetched = (branch) => `origin/${branch} is not in the working copy: fetch it (actions/checkout with fetch-depth: 0)`

/** git's output, null when it failed. @param {any} deps @param {string[]} argv @param {string} [cwd] */
export const git = async (deps, argv, cwd = '.') => {
  const result = await deps.commandRunner.run({ argv: ['git', ...argv], cwd })
  return result.started && result.exitCode === 0 ? result.stdout : null
}

/**
 * Where the pull request forks from its base, and its own commit; null when the working copy
 * does not hold the base.
 * @param {any} deps @param {string} branch @returns {Promise<{ base: string, head: string } | null>}
 */
export const forkOf = async (deps, branch) => {
  const base = (await git(deps, ['merge-base', 'HEAD', `refs/remotes/origin/${branch}`]))?.trim()
  const head = base ? (await git(deps, ['rev-parse', '--verify', 'HEAD^{commit}']))?.trim() : null
  return base && head ? { base, head } : null
}
