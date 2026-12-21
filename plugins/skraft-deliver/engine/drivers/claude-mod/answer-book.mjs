/**
 * The answers of subagents, matched by agentId. A subagent's `turn.complete` can arrive before
 * anyone waits for it: it is kept, up to `keep` of them.
 *
 * @typedef {{ agentId?: string, answer?: string, reason?: string }} TurnComplete the fields of a `turn.complete` the conductor reads.
 * @typedef {{ complete: (turn: TurnComplete) => void, wait: (agentId: string) => Promise<TurnComplete> }} AnswerBook
 * @typedef {{ waiting: Map<string, (turn: TurnComplete) => void>, early: Map<string, TurnComplete>, keep: number }} Book
 * @param {{ keep?: number }} [options] @returns {AnswerBook}
 */
export const createAnswerBook = ({ keep = 32 } = {}) => {
  /** @type {Book} */
  const book = { waiting: new Map(), early: new Map(), keep }
  return Object.freeze({ complete: (turn) => completeTurn(book, turn), wait: (agentId) => waitForAnswer(book, agentId) })
}

/** Hands the answer to whoever waits for it, or keeps it for a later wait. @param {Book} book @param {TurnComplete} turn */
const completeTurn = (book, turn) => {
  const id = turn.agentId
  if (typeof id !== 'string') return
  const resolve = book.waiting.get(id)
  if (resolve === undefined) return keepEarly(book, id, turn)
  book.waiting.delete(id)
  resolve(turn)
}

/** Keeps the `keep` latest answers nobody waits for yet. @param {Book} book @param {string} id @param {TurnComplete} turn */
const keepEarly = (book, id, turn) => {
  book.early.set(id, turn)
  if (book.early.size > book.keep) book.early.delete(/** @type {string} */ (book.early.keys().next().value))
}

/** @param {Book} book @param {string} agentId @returns {Promise<TurnComplete>} */
const waitForAnswer = (book, agentId) => {
  const turn = book.early.get(agentId)
  if (turn === undefined) return new Promise((resolve) => book.waiting.set(agentId, resolve))
  book.early.delete(agentId)
  return Promise.resolve(turn)
}
