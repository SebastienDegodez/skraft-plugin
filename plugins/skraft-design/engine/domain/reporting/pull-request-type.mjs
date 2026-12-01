/**
 * The type the title of this plugin's pull requests takes in the commit convention, since a merge
 * may keep it in the project's history (#662). Each plugin holds its own version of this file: a
 * design's pull request holds architecture, documentation that cites no issue in its title.
 */
export const PULL_REQUEST_TYPE = Object.freeze({ type: 'docs', citesIssue: false })
