/**
 * A reply posted in a comment: `/skraft-answer`, then the answer as a person writes it:
 * - one word or line for a question with options, `continue`;
 * - a key first names the question it answers, `/skraft-answer light_design_review-1 REVISE …`;
 * - or one JSON object, `{"key":"…","answer":"…","reason":"…"}`;
 * - a refusal such as REVISE takes its reason after it, on its line or the next ones.
 * Without a key the reply answers the one decision the run waits on. A comment that does not
 * start with `/skraft-answer` is no reply; no model reads any of it.
 */
const COMMAND = '/skraft-answer'
const NOT_A_REPLY = `a reply is ${COMMAND}, then one option, or one JSON object such as {"key":"…","answer":"…"}`
/** A question key as the journal writes it: the node, then the number of its question. */
const KEY = /^[a-z][a-z0-9_]*-\d+$/

/** @typedef {{ ok: true, key: string | null, answer: string, reason?: string } | { ok: false, reason: string }} CommentReading */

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

/** The JSON form: its key, its answer and its reason. @param {string} rest @returns {CommentReading} */
const jsonReply = (rest) => {
  const reply = parsed(rest)
  if (!filled(reply?.answer) || (reply.key !== undefined && !filled(reply.key))) return { ok: false, reason: NOT_A_REPLY }
  return { ok: true, key: reply.key?.trim() ?? null, answer: reply.answer.trim(), ...(filled(reply.reason) ? { reason: reply.reason.trim() } : {}) }
}

/** The person's words, in one line, after the key they name when they name one. @param {string} rest @returns {CommentReading} */
const wordsReply = (rest) => {
  const words = rest.split('\n').map((line) => line.trim()).filter((line) => line !== '').join(' ')
  const [first, ...others] = words.split(/\s+/)
  return KEY.test(first) && others.length > 0 ? { ok: true, key: first, answer: others.join(' ') } : { ok: true, key: null, answer: words }
}

/** @param {unknown} body the comment as the forge gives it @returns {CommentReading} */
export const readAnswerComment = (body) => {
  const text = typeof body === 'string' ? body.replaceAll('\r\n', '\n').trim() : ''
  if (text !== COMMAND && !/^\/skraft-answer\s/.test(text)) return { ok: false, reason: NOT_A_REPLY }
  const rest = text.slice(COMMAND.length).trim()
  if (rest === '') return { ok: false, reason: NOT_A_REPLY }
  return rest.startsWith('{') ? jsonReply(rest) : wordsReply(rest)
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
