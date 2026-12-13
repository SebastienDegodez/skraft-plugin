/**
 * The runs of an issue on the remote, by their branches: `design/` or `deliver/`, then
 * `issue-<n>` or `epic-<n>`, then `-run-<k>` for a later run of the same issue (#662).
 */

const RUN_BRANCH = /^(?:design|deliver)\/(?:epic|issue)-([1-9][0-9]*)(?:-run-([1-9][0-9]*))?$/

/** The issue a run's branch names and which run of it this is, the first being 1. @param {string} branch */
const runOf = (branch) => {
  const [, issue, index = '1'] = RUN_BRANCH.exec(branch) ?? []
  return { branch, issue: Number(issue), index: Number(index) }
}

/**
 * The branch of the latest run of an issue or epic, among the branches given; null when none is.
 * @param {string[]} branches @param {number} number
 */
export const latestRunBranch = (branches, number) => branches
  .map(runOf)
  .filter(({ issue }) => issue === number)
  .sort((one, other) => one.index - other.index)
  .at(-1)?.branch ?? null
