/**
 * The research of a design run, kept in one comment of the issue the run started from, where the
 * next run on that issue reads it.
 */

/** The first line of that comment, by which the engine finds it again. */
export const RESEARCH_MARKER = '<!-- skraft:research:v1 -->'

/** The comment's body. @param {string} research the researcher's document */
export const researchComment = (research) => `${RESEARCH_MARKER}\n${research}`
