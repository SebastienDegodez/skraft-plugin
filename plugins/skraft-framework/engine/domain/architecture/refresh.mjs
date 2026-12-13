/**
 * REFRESH: what a person answers a blocked design run with once the base branch holds what the
 * run lacked (a component, a configuration). The run takes the base branch as origin has it now
 * into its own branch and designs again from its first step, in the same run.
 *
 * @typedef {import('../journal/run-state.mjs').RunState['base']} Bases
 * @typedef {import('../decisions/questions.mjs').Question} Question
 */

export const REFRESH = 'REFRESH'

/** The event of a run that took its base branch again. */
export const REFRESHED = 'run.refreshed'

const OFFER = ' REFRESH takes the base branch as origin has it now, reads the components again and designs again from its first step, in this run.'

/** A blocked question's text, saying what REFRESH does. @param {string} text */
export const refreshOffer = (text) => `${text}${OFFER}`

/** A blocked question that takes REFRESH too, before its other options. @template {Pick<Question, 'options'>} Asked @param {Asked} question @returns {Asked} */
export const offeringRefresh = (question) => ({ ...question, options: [REFRESH, ...question.options] })

/** What the run asks once Git could not merge the base branch. @param {string} step the blocked step */
export const conflictText = (step) => "REFRESH could not take the base branch into this run's branch: Git stopped on a conflict and undid the merge. "
  + `Merge the base branch into the run's branch yourself, then answer REFRESH again. An instruction runs ${step} again on a new pass; STOP ends the run.`

/** Why the step of a question answered REFRESH cannot go on once Git could not merge the base branch. */
export const CONFLICT_CAUSE = "REFRESH could not take the base branch into this run's branch: Git stopped on a conflict and undid the merge; merge the base branch into the run's branch yourself"

/** The subject of the commit that merges the base branch into the run's branch. @param {string} slug */
export const takeSubject = (slug) => `chore(${slug}): take the base branch as it is now`

/**
 * Where the run's bases are once it took the commit origin holds on its base branch: every base
 * of the working copy's repository is on that commit; another repository's stays where it was.
 * @param {Bases} base the run's bases, the working copy's own first
 * @param {string} sha
 * @returns {{ from: string, to: string, base: Bases }}
 */
export const baseMove = (base, sha) => {
  const [own] = base
  return { from: own.sha, to: sha, base: base.map((entry) => (entry.repository === own.repository ? { ...entry, sha } : entry)) }
}
