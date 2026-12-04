/**
 * The content questions a CI design pass leaves for a person: each names its story and
 * criterion, offers options with their consequence, and states the option the pass assumed
 * meanwhile. A question of scope is no such question: a story the architect cannot design goes to
 * `details/blocked-stories.json`. A developer's architect is asked nothing in a batch.
 *
 * @typedef {{ id: string, label: string, consequence: string }} QuestionOption
 * @typedef {{ id: string, issue: number, criterion: string, question: string, options: QuestionOption[], assumption: string }} OpenQuestion
 */

export const OPEN_QUESTIONS_FILE = 'details/open-questions.json'

/** @param {unknown} value */
const filled = (value) => typeof value === 'string' && value.trim() !== ''

/** @param {unknown} text @returns {unknown} */
const parsed = (text) => {
  if (typeof text !== 'string') return text
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Whether a question names itself, its story and what it asks. @param {any} question */
const named = (question) => question !== null && typeof question === 'object' && filled(question.id) && Number.isSafeInteger(question.issue)

/** @param {any} question */
const shaped = (question) => named(question) && filled(question.question) && Array.isArray(question.options) && question.options.length > 0

/**
 * The open questions the pass left on its stories, as written; none when the file is absent, does
 * not read, or names none of them.
 * @param {string | null} text @param {number[]} issues @returns {OpenQuestion[]}
 */
export const openQuestions = (text, issues) => {
  const questions = text === null ? [] : parsed(text)
  return Array.isArray(questions) ? questions.filter((question) => shaped(question) && issues.includes(question.issue)) : []
}

/** One question as a person reads it: the question, then each option and its consequence. @param {OpenQuestion} question */
const questionLines = ({ id, issue, criterion, question, options, assumption }) => [
  `${id} (#${issue} ${criterion}): ${question}`,
  ...options.map((option) => `  ${option.id}: ${option.label} — ${option.consequence}`),
  `  Assumed meanwhile: ${assumption}`,
]

/** @param {OpenQuestion[]} questions */
export const questionsText = (questions) => [
  `The solution architect left ${questions.length} question(s) for a person; answer each by its id with one of its options, or with your own words; STOP ends the run.`,
  ...questions.flatMap(questionLines),
].join('\n')

const ANSWERS_SHAPE = 'answer every question by its id in one JSON object, such as {"Q1":"A","Q2":"your own words"}, or one line per question such as Q1: A, or STOP'

/** One answer as the architect reads it: the option a person chose, or their own words. @param {OpenQuestion} question @param {string} given */
const answerLine = ({ id, issue, criterion, options }, given) => {
  const option = options.find((each) => each.id.toUpperCase() === given.trim().toUpperCase())
  return `${id} (#${issue} ${criterion}): ${option ? `${option.id} — ${option.label}` : given.trim().replace(/\s+/g, ' ')}`
}

/** @param {OpenQuestion[]} questions @param {Record<string, unknown>} answers */
const answersProblem = (questions, answers) => {
  const unknown = Object.keys(answers).filter((id) => !questions.some((question) => question.id === id))
  if (unknown.length > 0) return `no open question has the id ${unknown.join(', ')}; ${ANSWERS_SHAPE}`
  const missing = questions.filter(({ id }) => !filled(answers[id])).map(({ id }) => id)
  return missing.length > 0 ? `${missing.join(', ')} has no answer; ${ANSWERS_SHAPE}` : null
}

/**
 * A person's answers to every open question: ANSWERED, with the lines the architect's next pass
 * reads as its reason; STOP alone ends the run. A set that leaves a question out, or answers one
 * the run did not ask, is refused naming it.
 * @param {OpenQuestion[]} questions @param {unknown} answer a JSON object, or its text
 * @returns {{ ok: true, answer: string, reason: string | null } | { ok: false, reason: string }}
 */
export const readQuestionAnswers = (questions, answer) => {
  if (typeof answer === 'string' && answer.trim().toUpperCase() === 'STOP') return { ok: true, answer: 'STOP', reason: null }
  const answers = parsed(answer)
  if (answers === null || typeof answers !== 'object' || Array.isArray(answers)) return { ok: false, reason: ANSWERS_SHAPE }
  const problem = answersProblem(questions, /** @type {Record<string, unknown>} */ (answers))
  if (problem !== null) return { ok: false, reason: problem }
  return { ok: true, answer: 'ANSWERED', reason: questions.map((question) => answerLine(question, /** @type {any} */ (answers)[question.id])).join('\n') }
}
