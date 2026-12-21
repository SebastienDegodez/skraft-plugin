/**
 * A reply posted in a comment: `/skraft-answer`, then the answer as a person writes it:
 * - one word or line for a question with options, `continue`;
 * - one line per open question of the architect, `Q1: B`, `q2 = keep the basket`;
 * - a key first names the question it answers, `/skraft-answer light_design_review-1 REVISE …`;
 * - or one JSON object, `{"key":"…","answer":"…","reason":"…"}`, whose answer may be the open
 *   questions' answers by their ids, `{"Q1":"B"}`, which may also stand alone;
 * - a refusal such as REVISE takes its reason after it, on its line or the next ones.
 * Without a key the reply answers the one decision the run waits on. A comment that does not
 * start with `/skraft-answer` is no reply; no model reads any of it.
 */
const COMMAND = '/skraft-answer'
const NOT_A_REPLY = `a reply is ${COMMAND}, then one option, or one JSON object such as {"key":"…","answer":"…"}`
/** A question key as the journal writes it: the node, then the number of its question. */
const KEY = /^[a-z][a-z0-9_]*-\d+$/

/**
 * @typedef {{ ok: true, key: string | null, answer: string, reason?: string, byIds?: true } | { ok: false, reason: string }} CommentReading
 *   byIds: the answer names the open questions it answers, one by one, and reads as written
 */

/** @param {string} text @returns {any} */
const parsed = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** @param {unknown} value */
const filled = (value) => typeof value === 'string' && value.trim() !== ''

/** Whether a value answers open questions by their ids: one JSON object of answers in words. @param {unknown} value */
const byIds = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every(filled)

/** The JSON form: its key, its answer and its reason; the answers by ids alone are its answer. @param {string} rest @returns {CommentReading} */
const jsonReply = (rest) => {
  const reply = parsed(rest)
  if (alone(reply)) return { ok: true, key: null, answer: rest, byIds: true }
  const answer = answerOf(reply)
  if (answer === null || !keyed(reply)) return { ok: false, reason: NOT_A_REPLY }
  return { ok: true, key: reply.key?.trim() ?? null, answer, ...(byIds(reply.answer) ? { byIds: true } : {}), ...(filled(reply.reason) ? { reason: reply.reason.trim() } : {}) }
}

/** Answers by ids that name neither a key nor an answer. @param {any} reply */
const alone = (reply) => byIds(reply) && !('answer' in reply) && !('key' in reply)

/** The answer, the answers by ids written as JSON; null when there is none. @param {any} reply @returns {string | null} */
const answerOf = (reply) => {
  const answer = byIds(reply?.answer) ? JSON.stringify(reply.answer) : reply?.answer
  return filled(answer) ? answer.trim() : null
}

/** A key, when given, is filled. @param {any} reply */
const keyed = (reply) => reply.key === undefined || filled(reply.key)

/** The person's words, in one line, after the key they name when they name one. @param {string} rest @returns {CommentReading} */
const wordsReply = (rest) => {
  const words = rest.split('\n').map((line) => line.trim()).filter((line) => line !== '').join(' ')
  const [first, ...others] = words.split(/\s+/)
  return KEY.test(first) && others.length > 0 ? { ok: true, key: first, answer: others.join(' ') } : { ok: true, key: null, answer: words }
}

/** A line that answers one of the architect's open questions: its id, then what the person chose or wrote. */
const QUESTION_LINE = /^(Q\d+)\b\s*[:=-]?\s*(.+)$/i

/** One line per open question, as one JSON object the question reads; null when a line names none. @param {string} rest @returns {CommentReading | null} */
const questionLines = (rest) => {
  const answers = rest.split('\n').map((line) => line.trim()).filter((line) => line !== '').map((line) => QUESTION_LINE.exec(line))
  if (answers.some((match) => match === null)) return null
  return { ok: true, key: null, byIds: true, answer: JSON.stringify(Object.fromEntries(answers.map((match) => [/** @type {RegExpExecArray} */ (match)[1].toUpperCase(), /** @type {RegExpExecArray} */ (match)[2].trim()]))) }
}

/** @param {unknown} body the comment as the forge gives it @returns {CommentReading} */
export const readAnswerComment = (body) => {
  const text = typeof body === 'string' ? body.replaceAll('\r\n', '\n').trim() : ''
  if (text !== COMMAND && !/^\/skraft-answer\s/.test(text)) return { ok: false, reason: NOT_A_REPLY }
  const rest = text.slice(COMMAND.length).trim()
  if (rest === '') return { ok: false, reason: NOT_A_REPLY }
  if (rest.startsWith('{')) return jsonReply(rest)
  return questionLines(rest) ?? wordsReply(rest)
}

/** The option a reply opens with, as a person writes it: in any case, a mark after it. @param {string} answer */
const openingOption = (answer) => answer.trim().split(/\s+/)[0].replace(/[:.,;-]+$/, '').toUpperCase()

/**
 * A person's words as the question they answer reads them: a refusal such as REVISE apart from the
 * corrections after it; anything else as written.
 * @param {{ refusals?: readonly string[] }} question @param {string} answer @returns {{ answer: string, reason?: string }}
 */
export const readWords = ({ refusals = [] }, answer) => {
  const [, ...rest] = answer.trim().split(/\s+/)
  const option = openingOption(answer)
  return refusals.includes(option) && rest.length > 0 ? { answer: option, reason: rest.join(' ') } : { answer }
}
