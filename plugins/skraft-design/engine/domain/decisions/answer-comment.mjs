/**
 * A reply posted in a comment: `/skraft-answer`, then the answer as a person writes it (#662):
 * - one line per open question, `Q1: B`, `q2 = keep the basket` (an option or their own words);
 * - one word or line for a question with options, `continue`;
 * - or one JSON object, `{"key":"…","answer":…,"reason":"…"}`, as before;
 * - a refusal such as REVISE takes its reason after it, on its line or the next ones.
 * The key may be left out: the reply then answers the one decision the run waits on. A comment
 * that does not start with `/skraft-answer` is no reply; no model reads any of it.
 */
const COMMAND = '/skraft-answer'
/**
 * The word a project's own workflow once asked before every reply, to say which plugin it was for
 * (`/skraft-answer design CONTINUE`): the run's branch or the question's marker says it now, so
 * the word is left out when what follows it is a reply on its own, a JSON object, one line per
 * question or an option (`withoutFormerWord`). Before anything else it is the person's own word.
 */
const FORMER_WORD = /^(?:design|delivery)\s+(?=\S)/i
const NOT_A_REPLY = `a reply is ${COMMAND}, then one line per question such as "Q1: B", or one option, or one JSON object such as {"key":"…","answer":"…"}`
/** A line that answers one question: its id, then what the person chose or wrote. */
const QUESTION_LINE = /^(Q\d+)\b\s*[:=-]?\s*(.+)$/i

/** @param {string} text @returns {unknown} */
const parsed = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** @param {unknown} answer */
const answerShape = (answer) => (typeof answer === 'string' && answer.trim() !== '') || (answer !== null && typeof answer === 'object' && !Array.isArray(answer))

/** @typedef {{ ok: true, key: string | null, answer: unknown, reason?: string } | { ok: false, reason: string }} CommentReading */

/** A reason the JSON form gives, kept when it says something. @param {unknown} reason */
const reasonOf = (reason) => (typeof reason === 'string' && reason.trim() !== '' ? { reason: reason.trim() } : {})

/** The JSON form: its key and its answer. @param {string} rest @returns {CommentReading} */
const jsonReply = (rest) => {
  const reply = /** @type {any} */ (parsed(rest))
  if (!answerShape(reply?.answer) || (reply.key !== undefined && (typeof reply.key !== 'string' || reply.key.trim() === ''))) return { ok: false, reason: NOT_A_REPLY }
  return { ok: true, key: typeof reply.key === 'string' ? reply.key.trim() : null, answer: reply.answer, ...reasonOf(reply.reason) }
}

/** @param {string} rest */
const linesOf = (rest) => rest.split('\n').map((line) => line.trim()).filter((line) => line !== '')

/**
 * A reply in one of the two forms a person's words never take: a JSON object, or one line per
 * question; null for anything else.
 * @param {string} rest @returns {CommentReading | null}
 */
const formal = (rest) => {
  if (rest.startsWith('{')) return jsonReply(rest)
  const answers = linesOf(rest).map((line) => QUESTION_LINE.exec(line))
  if (answers.some((match) => match === null)) return null
  return { ok: true, key: null, answer: Object.fromEntries(answers.map((match) => [/** @type {RegExpExecArray} */ (match)[1].toUpperCase(), /** @type {RegExpExecArray} */ (match)[2].trim()])) }
}

/**
 * @param {unknown} body the comment as the forge gives it
 * @returns {CommentReading}
 */
export const readAnswerComment = (body) => {
  const text = typeof body === 'string' ? body.replaceAll('\r\n', '\n').trim() : ''
  if (text !== COMMAND && !/^\/skraft-answer\s/.test(text)) return { ok: false, reason: NOT_A_REPLY }
  const rest = text.slice(COMMAND.length).trim()
  if (rest === '') return { ok: false, reason: NOT_A_REPLY }
  // Anything else is the person's words, in one line: an option, or an instruction written over several lines.
  return formal(rest) ?? formal(rest.replace(FORMER_WORD, '')) ?? { ok: true, key: null, answer: linesOf(rest).join(' ') }
}

/** The option a reply opens with, as a person writes it: in any case, a mark after it. @param {string} answer */
const openingOption = (answer) => answer.trim().split(/\s+/)[0].replace(/[:.,;-]+$/, '').toUpperCase()

/**
 * @typedef {{ options?: readonly string[], refusals?: readonly string[] }} Answered the question a
 *   person's words answer: what it offers, and which of its options take a reason
 */

/**
 * A person's words without the former word, when an option the question offers follows it, alone
 * or, for a refusal, with its reason; as written otherwise.
 * @param {string} answer @param {Answered} question
 */
const withoutFormerWord = (answer, { options = [], refusals = [] }) => {
  const rest = answer.trim().replace(FORMER_WORD, '')
  const option = openingOption(rest)
  const alone = !/\s/.test(rest)
  return options.includes(option) && (alone || refusals.includes(option)) ? rest : answer
}

/**
 * A person's words as the question they answer reads them: a refusal such as REVISE apart from the
 * corrections after it, on its line or the next ones; anything else as written, the former word
 * left out.
 * @param {Answered} question @param {string} answer @returns {{ answer: string, reason?: string }}
 */
export const readWords = (question, answer) => {
  const said = withoutFormerWord(answer, question)
  const [, ...rest] = said.trim().split(/\s+/)
  const option = openingOption(said)
  return (question.refusals ?? []).includes(option) && rest.length > 0 ? { answer: option, reason: rest.join(' ') } : { answer: said }
}
