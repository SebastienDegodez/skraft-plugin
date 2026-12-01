import { contextsOf } from './layout.mjs'
import { latestRunBranch } from './reply-route.mjs'

/**
 * Design state — where the design of an issue stands, as a conductor reads it before it starts a
 * design or a delivery (#662):
 * - `delivered`: the issue is closed;
 * - `in-progress`: a design run of the issue or of one of its parents is on the remote, its pull
 *   request not merged, or a brief of the issue sits on an architecture branch not merged yet;
 * - `designed`: its merged brief reads the issue as it is now;
 * - `stale`: its merged brief is one delivery cannot rely on as it is;
 * - `absent`: nothing of the above.
 * An issue with stories below it is as designed as the least designed of its open stories.
 * @typedef {'delivered' | 'in-progress' | 'designed' | 'stale' | 'absent'} State
 * @typedef {{ issue: number, state: State, reason: string, branch: string | null, stories: Array<{ issue: number, state: State }>, contexts: string[] }} DesignState
 *   reason: what was examined; branch: the run branch a design in progress is on, when it has one;
 *   contexts: the bounded contexts of a story's merged brief, by the documents it cites
 */

/** @param {number} issue @param {State} state @param {string} reason @param {string | null} [branch] @returns {DesignState} */
const told = (issue, state, reason, branch = null) => ({ issue, state, reason, branch, stories: [], contexts: [] })

/** @param {any} found @param {DesignState} state @returns {DesignState} */
const inContexts = (found, state) => ({ ...state, contexts: contextsOf(found.brief?.documents ?? []) })

/** @param {number} issue */
export const delivered = (issue) => told(issue, 'delivered', `#${issue} is closed`)

/**
 * The latest design run of each issue that has one on the remote, in the order of the issues.
 * @param {string[]} branches the remote's run branches @param {number[]} issues an issue, then its parents
 */
export const runBranches = (branches, issues) => issues
  .map((issue) => latestRunBranch(branches, issue))
  .filter((branch) => branch !== null)

/**
 * Whether a run branch still holds a design: not once its pull request is merged, the branch
 * being what the merge left behind.
 * @param {{ state: string } | null} pull the branch's pull request, null when it has none
 */
export const onTheWay = (pull) => pull?.state !== 'merged'

/** @param {{ number: number, state: string } | null} pull */
const pullRequestOf = (pull) => {
  if (pull === null) return 'it has no pull request yet'
  return pull.state === 'closed'
    ? `its pull request #${pull.number} was closed without a merge, delete the branch on the remote to design again`
    : `its pull request #${pull.number} is open`
}

/** @param {number} issue @param {{ branch: string, pull: { number: number, state: string } | null }} run */
export const inProgress = (issue, { branch, pull }) => told(issue, 'in-progress', `the design run on ${branch} is on the way: ${pullRequestOf(pull)}`, branch)

/** @param {number[]} parents */
const orParents = (parents) => (parents.length === 0 ? '' : ` or of its parents ${parents.map((parent) => `#${parent}`).join(', ')}`)

/**
 * The state of an issue no design run is on the way for, from what the merged base holds for it.
 * @param {number} issue @param {any} found what the architecture reader found, null for nothing
 * @param {number[]} parents the issue's parents, nearest first
 */
export const ofBrief = (issue, found, parents) => {
  if (found === null) return told(issue, 'absent', `no brief of #${issue} is merged, and no design of #${issue}${orParents(parents)} is on the way`)
  if (found.status === 'unmerged') return told(issue, 'in-progress', `a brief of #${issue} is on an architecture branch that is not merged`)
  if (found.status === 'current') return inContexts(found, told(issue, 'designed', `${found.path} is merged and reads #${issue} as it is now`))
  return inContexts(found, told(issue, 'stale', found.status === 'changed' ? `${found.path} is merged, and #${issue} was edited since` : found.reason))
}

/** The least designed first: what one story is in, the issue above it is in. */
const LEAST_DESIGNED = Object.freeze(['in-progress', 'absent', 'stale', 'designed'])

/**
 * The state of an issue from those of its open stories.
 * @param {number} issue @param {DesignState[]} states one per open story @returns {DesignState}
 */
export const ofStories = (issue, states) => {
  if (states.length === 0) return told(issue, 'delivered', `every story of #${issue} is closed`)
  const state = /** @type {State} */ (LEAST_DESIGNED.find((least) => states.some((story) => story.state === least)))
  const branch = states.find((story) => story.state === state && story.branch !== null)?.branch ?? null
  const stories = states.map((story) => ({ issue: story.issue, state: story.state }))
  return { ...told(issue, state, `open stories of #${issue}: ${stories.map((story) => `#${story.issue} ${story.state}`).join(', ')}`, branch), stories }
}
