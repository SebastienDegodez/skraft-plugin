/**
 * Epic gate — the epics to design by the labels of their stories, in place of a board: an epic is
 * designed once every open issue right under it carries `skraft/ready`, which skraft-refine sets on
 * an issue ready as it reads now and removes when it is edited. No model is called.
 *
 * @typedef {{ issue: number, parent: number | null, labels: string[], blockedBy: number[] }} OpenIssue
 * @typedef {{ issue: number, stories: number, missing: number[], blockedBy: number[] }} Epic
 *   stories: how many are open; missing: those not labelled yet
 */

/** The label skraft-backlog's refinement sets. Not `status/ready`, which triage sets by hand. */
export const READY_LABEL = 'skraft/ready'

/** @param {OpenIssue} issue */
const isReady = ({ labels }) => labels.includes(READY_LABEL)

/**
 * The open epics with a ready story, in the order of their numbers: an epic none of whose stories
 * is ready has nothing to say yet.
 * @param {OpenIssue[]} issues every open issue @returns {Epic[]}
 */
export const epicsOf = (issues) => issues
  .map(({ issue, blockedBy }) => ({ issue, blockedBy, under: issues.filter(({ parent }) => parent === issue) }))
  .filter(({ under }) => under.some(isReady))
  .map(({ issue, blockedBy, under }) => ({ issue, blockedBy, stories: under.length, missing: numbersOf(under.filter((story) => !isReady(story))) }))
  .sort((one, other) => one.issue - other.issue)

/** @param {OpenIssue[]} issues */
const numbersOf = (issues) => issues.map(({ issue }) => issue).sort((one, other) => one - other)

/** @param {Epic} epic */
export const isComplete = ({ missing }) => missing.length === 0

/** Why an epic waits for its stories. @param {Epic} epic */
export const incompleteReason = ({ stories, missing }) => {
  const ready = stories - missing.length
  return `${ready} of its ${stories} open stories ${ready === 1 ? 'is' : 'are'} ready, not ${missing.map((issue) => `#${issue}`).join(', ')}`
}

/** What a survey of the labels looked at. @param {OpenIssue[]} issues @param {Epic[]} epics */
export const epicsExamined = (issues, epics) => ({ issues: issues.length, epics: epics.length, complete: epics.filter(isComplete).length })
