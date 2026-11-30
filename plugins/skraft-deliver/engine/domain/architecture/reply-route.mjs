/**
 * Where a reply written on the forge goes: each skraft plugin answers only its own runs, so that
 * two of them installed in one repository never take each other's replies (#662). A run is known
 * by its branch, `<word>/issue-<n>` or `<word>/epic-<n>`, then `-run-<k>` for a later run of the
 * same issue, the word being the plugin's last one; a question by the plugin its comment's marker
 * names.
 */

/** The plugin this engine is. */
export const PLUGIN = 'skraft-deliver'

/** What every branch of this plugin's runs starts with. */
export const RUN_BRANCHES = `${PLUGIN.slice('skraft-'.length)}/`

const RUN_BRANCH = new RegExp(`^${RUN_BRANCHES}(?:epic|issue)-([1-9][0-9]*)(?:-run-([1-9][0-9]*))?$`)

/** Whether the branch is one of this plugin's runs. @param {string} branch */
export const isRunBranch = (branch) => RUN_BRANCH.test(branch)

/** The branch a run works on. @param {string} slug */
export const runBranch = (slug) => `${RUN_BRANCHES}${slug}`

/** The run a branch is the work of; null when it is no run of this plugin. @param {string} branch */
export const runOn = (branch) => (isRunBranch(branch) ? branch.slice(RUN_BRANCHES.length) : null)

/**
 * The name a run is kept under between two CI jobs: its plugin, its run and the commit its
 * branch was at, so that the job that resumes takes the state that goes with the commits it has.
 * @param {string} slug @param {string} sha
 */
export const keptName = (slug, sha) => `${PLUGIN}-${slug}-at-${sha}`

/** The issue a run's branch names and which run of it this is, the first being 1. @param {string} branch */
const runOf = (branch) => {
  const [, issue, index = '1'] = RUN_BRANCH.exec(branch) ?? []
  return { branch, issue: Number(issue), index: Number(index) }
}

/**
 * The branch of this plugin's latest run of an issue or epic, among the remote's; null when none is.
 * @param {string[]} branches @param {number} number
 */
export const latestRunBranch = (branches, number) => branches
  .map(runOf)
  .filter(({ issue }) => issue === number)
  .sort((one, other) => one.index - other.index)
  .at(-1)?.branch ?? null

/** A question comment opens with the marker of the plugin that asked. */
const ASKED_BY = /^<!-- (skraft-[a-z]+):question:v[0-9]+ /

/**
 * The plugin that asked the last question among an issue's comments, oldest first; null when
 * none of them is a question.
 * @param {string[]} bodies
 */
export const lastAsker = (bodies) => bodies.map((body) => ASKED_BY.exec(body)?.[1]).findLast((plugin) => plugin !== undefined) ?? null
