import { takesInstruction } from '../../domain/decisions/questions.mjs'

/**
 * A person answers a question of the run in `$.ui.ask`: the engine's text and options as they
 * are; a refusal asks for its reason next; text typed under "Other" is an instruction where the
 * question takes one (shown back, sent only once confirmed) or the reason of a question's one
 * refusal. A dismissed dialog is no answer: null.
 *
 * @typedef {(question: string, options: { options: readonly string[], header: string }) => Promise<string>} AskDialog `$.ui.ask`; rejects when dismissed.
 * @typedef {{ key: string, kind: string, text: string, options: string[], refusals: string[], header: string, questions?: Array<{ id: string, issue?: number, criterion?: string, question: string, options: Array<{ id: string, label: string, consequence: string }>, assumption?: string }> }} Asked
 * @typedef {{ answer: unknown, reason: string | null }} PersonAnswer
 */

/** The choices of the dialog that asks a refusal's reason; picking one gives none. */
export const NO_REASON = Object.freeze(['Not now', 'Answer later'])
/** The choices of the dialog that shows an instruction back. */
export const SEND = Object.freeze(['SEND', 'CANCEL'])
/** `$.ui.ask` takes 2 to 4 options. */
const MOST_OPTIONS = 4
const MORE = 'More options'
const LATER = 'Answer later'
/** How often an instruction is shown back before the run waits. */
const MAX_ROUNDS = 3

/**
 * @param {AskDialog} ask @param {Asked} question @param {{ refusal: string | null }} [context]
 * @returns {Promise<PersonAnswer | null>}
 */
export const askPerson = async (ask, question, { refusal } = { refusal: null }) => {
  const text = refusal === null ? question.text : `${refusal}\n\n${question.text}`
  if (Array.isArray(question.questions)) return askEach(ask, question, text)
  return instructs(question) ? instructed(ask, question, text) : answered(ask, question, text)
}

/** @param {Asked} question */
const instructs = (question) => {
  try {
    return takesInstruction(/** @type {any} */ (question.kind))
  } catch {
    return false
  }
}

/** The dialog, null when dismissed. @param {AskDialog} ask @param {string} text @param {readonly string[]} options @param {string} header */
const dialog = async (ask, text, options, header) => {
  try {
    return await ask(text, { options, header })
  } catch {
    return null
  }
}

/**
 * The options in pages the dialog can show: 2 to 4 labels, the last of a page but one being "More
 * options" when others follow; one option alone is joined by "Answer later" (which gives none).
 * @param {AskDialog} ask @param {string} text @param {string[]} options @param {string} header @returns {Promise<string | null>}
 */
const chosenFrom = async (ask, text, options, header) => {
  if (options.length < 2) return dialog(ask, text, [...options, LATER], header)
  if (options.length <= MOST_OPTIONS) return dialog(ask, text, options, header)
  const size = MOST_OPTIONS - 1
  for (let from = 0; ; from += size) {
    const rest = options.slice(from)
    const page = rest.length <= MOST_OPTIONS ? rest : [...rest.slice(0, size), MORE]
    const given = await dialog(ask, text, page, header)
    if (given !== MORE) return given
  }
}

/** @param {AskDialog} ask @param {Asked} question @param {string} text @returns {Promise<PersonAnswer | null>} */
const answered = async (ask, question, text) => {
  const given = await chosenFrom(ask, text, question.options, question.header)
  if (given === null || given === LATER) return null
  const chosen = question.options.find((option) => option === given.trim().toUpperCase())
  if (chosen === undefined) return typed(question, given)
  return question.refusals.includes(chosen) ? withReason(ask, question, chosen) : { answer: chosen, reason: null }
}

/** Text typed under "Other": the reason of the question's one refusal, else the answer as typed. @param {Asked} question @param {string} text @returns {PersonAnswer} */
const typed = (question, text) => (question.refusals.length === 1 ? { answer: question.refusals[0], reason: text } : { answer: text, reason: null })

/** @param {AskDialog} ask @param {Asked} question @param {string} refusal @returns {Promise<PersonAnswer | null>} */
const withReason = async (ask, question, refusal) => {
  const reason = await dialog(ask, `Why ${refusal}? Type the reason under Other; it goes back to the agent.`, NO_REASON, question.header)
  return reason === null || NO_REASON.includes(reason) ? null : { answer: refusal, reason }
}

/** An option, or an instruction shown back and sent. @param {AskDialog} ask @param {Asked} question @param {string} text @returns {Promise<PersonAnswer | null>} */
const instructed = async (ask, question, text) => {
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const given = await answered(ask, question, text)
    if (given === null) return null
    const words = typeof given.answer === 'string' ? given.answer : ''
    if (question.options.includes(words)) return given
    const sent = await dialog(ask, `Send this instruction? ${words}`, SEND, question.header)
    if (sent === null) return null
    if (sent === SEND[0]) return given
  }
  return null
}

/**
 * The architect's open questions: each asked with its options (label and consequence), the person's
 * own words allowed; the answer is the one JSON object the engine reads, STOP alone ends the run.
 * @param {AskDialog} ask @param {Asked} question @param {string} text @returns {Promise<PersonAnswer | null>}
 */
const askEach = async (ask, question, text) => {
  const note = text === question.text ? '' : text.slice(0, text.length - question.text.length)
  /** @type {Record<string, string>} */
  const answers = {}
  for (const open of question.questions ?? []) {
    const given = await chosenFrom(ask, `${note}${openText(open)}`, [...open.options.map(labelOf), 'STOP'], question.header)
    if (given === null || given === LATER) return null
    if (given.trim().toUpperCase() === 'STOP') return { answer: 'STOP', reason: null }
    answers[open.id] = optionIdOf(open, given)
  }
  return { answer: JSON.stringify(answers), reason: null }
}

/** The id of the option whose label was chosen, else the person's own words. @param {OpenQuestion} open @param {string} given */
const optionIdOf = (open, given) => open.options.find((option) => given === labelOf(option))?.id ?? given

/** @typedef {NonNullable<Asked['questions']>[number]} OpenQuestion */
/** @param {OpenQuestion['options'][number]} option */
const labelOf = (option) => `${option.id}: ${option.label}`

/** The question, its criterion, then each option with its consequence. @param {OpenQuestion} open */
const openText = (open) => [
  `${open.id}${open.criterion ? ` (${open.criterion})` : ''}: ${open.question}`,
  ...open.options.map((option) => `${labelOf(option)} — ${option.consequence}`),
].join('\n')
