import { waitingOn } from './run-status.mjs'

/**
 * The decisions a person takes better with the run's documents in front of them on the code host:
 * the stories a design's architect cannot design, which its briefs and shared documents explain.
 */
const DRAFTABLE_QUESTIONS = Object.freeze(['architecture-blocked'])

/**
 * Whether a run may publish its branch as a draft pull request before it ends: only while it
 * waits on a person for one of those decisions.
 * @param {import('../journal/run-state.mjs').RunState} run
 */
export const draftAllowed = (run) => DRAFTABLE_QUESTIONS.includes(/** @type {string} */ (waitingOn(run)?.kind))

/** Why a run that may not publish a draft is refused one. @param {string} slug */
export const draftRefusal = (slug) => `${slug} does not wait on a person for stories its architect cannot design: skraft draft publishes a draft pull request only then`
