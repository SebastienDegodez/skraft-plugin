/**
 * What `/skraft-deliver <args>` and `/skraft-deliver <args>` ask for, as the arguments of a run.
 *
 *   ''                    → resume the active run
 *   '42', '#42'           → start (or resume) the run of issue 42
 *   'epic 42', '--epic 42' → design only: the run of epic 42
 *   'status'              → what the last conduct of this session ended on
 *   anything else         → usage
 *
 * @typedef {{ command: 'resume' } | { command: 'status' } | { command: 'start', start: { issue: number } | { epic: number } } | { command: 'usage' }} RunRequest
 * @param {unknown} args everything after the command, as typed
 * @param {{ epic: boolean }} options epic: whether the plugin designs an epic
 * @returns {RunRequest}
 */
export const parseRunCommand = (args, { epic }) => {
  const words = String(args ?? '').split(/\s+/).filter((word) => word !== '')
  if (words.length === 0) return { command: 'resume' }
  if (words.length === 1 && words[0] === 'status') return { command: 'status' }
  return startRequest(words, epic)
}

/** @param {string[]} words @param {boolean} epic @returns {RunRequest} */
const startRequest = (words, epic) => {
  const scope = epic && (words[0] === 'epic' || words[0] === '--epic')
  const number = numberOf(scope ? words.slice(1) : words)
  if (number === null) return { command: 'usage' }
  return { command: 'start', start: scope ? { epic: number } : { issue: number } }
}

/** One positive whole number, with or without a leading `#`. @param {string[]} words @returns {number | null} */
const numberOf = (words) => (words.length === 1 && /^#?[1-9]\d*$/.test(words[0]) ? Number(words[0].replace('#', '')) : null)
