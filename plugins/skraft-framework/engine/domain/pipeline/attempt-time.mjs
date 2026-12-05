/**
 * How long the open attempt of a run took, read in its journal: from its step.started to now,
 * less the time the run waited on an answer meanwhile. The clock of the command that records an
 * attempt measures nothing: a run that hands its agents over records them in another command,
 * and in CI in another process, than the one that started them (#662).
 *
 * A run that stopped inside an attempt without asking anything, its host killed, counts the time
 * it stood still: the journal does not say when it was taken up again.
 *
 * @typedef {import('../journal/run-state.mjs').RunEvent} RunEvent
 */

/**
 * @param {RunEvent[]} events the run's journal, its last step.started the open attempt's
 * @param {Date} now
 * @returns {number} milliseconds; 0 when no attempt was ever started
 */
export const attemptMs = (events, now) => {
  const from = events.findLastIndex(({ type }) => type === 'step.started')
  if (from === -1) return 0
  const since = events.slice(from)
  return now.getTime() - Date.parse(since[0].at) - waitedMs(since)
}

/**
 * The time each question answered since waited for its answer.
 * @param {RunEvent[]} since the events of the attempt, its step.started first
 */
const waitedMs = (since) => since
  .filter(({ type }) => type === 'question.answered')
  .reduce((waited, answer) => waited + Date.parse(answer.at) - askedAt(since, answer), 0)

/**
 * When the question an answer settles was asked; one asked before the attempt waited outside it.
 * @param {RunEvent[]} since @param {RunEvent} answer
 */
const askedAt = (since, answer) => Date.parse((since.find(({ type, key }) => type === 'question.asked' && key === answer.key) ?? answer).at)
