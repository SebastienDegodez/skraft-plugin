import { inert, oneLine } from '../reporting/markdown-safety.mjs'
import { refreshOffer } from './refresh.mjs'

/**
 * The stories of a pass its architect cannot design before a person decides something: it lists
 * them with its reason and designs the others. A person then lets the run go on without them, or
 * stops it; a story left out is designed by a later run, once refined.
 *
 * @typedef {{ issue: number, reason: string }} BlockedStory
 */

/** Where the architect lists them, relative to the run's tracking folder. */
export const BLOCKED_FILE = 'details/blocked-stories.json'

/** The list of an architect that designs every story of its pass. */
export const NONE_BLOCKED = '[]\n'

/** The answers to the question the stories put: the first goes on without them. */
export const CONTINUE = 'CONTINUE'

export const BLOCKED_PROBLEM = `${BLOCKED_FILE}: list the stories of this pass you cannot design in one JSON array, each as { "issue": <its number>, "reason": "<what a person must decide>" }; write [] when you design them all.`

/** Why the run ends, by what a person answered. */
export const STOPPED = 'A person stopped the design at the stories its architect cannot design.'
export const EMPTY = 'Every story of the design was left out: refine them, then start the design again.'
export const NOTHING_BLOCKED = 'The solution architect designs every story of the pass.'

/** @param {string} text @returns {unknown} */
const parsed = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Whether an entry names a story of the pass and why it is blocked. @param {any} entry @param {number[]} issues */
const reads = (entry, issues) => issues.includes(entry?.issue) && typeof entry.reason === 'string' && entry.reason.trim() !== ''

/**
 * The stories the list names; none without a list; null when it does not read.
 * @param {string | null} text the list as the architect left it @param {number[]} issues the stories of the pass
 * @returns {BlockedStory[] | null}
 */
export const blockedStories = (text, issues) => {
  if (text === null) return []
  const list = parsed(text)
  return Array.isArray(list) && list.every((entry) => reads(entry, issues)) ? list.map(({ issue, reason }) => ({ issue, reason })) : null
}

/** The question the stories put to a person, each with the architect's reason on one line. @param {BlockedStory[]} stories */
export const blockedText = (stories) => refreshOffer([
  'The solution architect cannot design these stories of the pass before a person decides:',
  ...stories.map(({ issue, reason }) => `- #${issue}: ${inert(oneLine(reason))}`),
  `${CONTINUE} designs the other stories without them, to be refined and designed by a later run; STOP ends this run.`,
].join('\n'))
