import { OPEN_QUESTIONS_FILE, openQuestions, questionsText } from '../../domain/architecture/open-questions.mjs'
import { STOP } from '../../domain/decisions/questions.mjs'
import { CI, modeOf } from '../../domain/pipeline/run-mode.mjs'
import { currentStories } from '../../domain/architecture/passes.mjs'

/**
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {import('../pipeline/run-questions.mjs').Plan} Plan
 */

/** Why the engine answered NONE itself. */
const NO_QUESTION = 'the architect left no open question for a person'
const SAME_QUESTIONS = 'the architect left the questions a person answered already'

/**
 * The open questions a CI design pass left on its stories, asked together before the review; a
 * developer's design, a pass that left none, and the very questions a person answered already go
 * on to the review without asking.
 * @param {Context} context @returns {Promise<Plan>}
 */
export const askOpenQuestions = async ({ deps, slug, journal }) => {
  if (modeOf(journal.events[0]) !== CI) return { answered: { answer: 'NONE', reason: 'a developer\'s architect leaves no open question in a batch' } }
  const questions = openQuestions(await deps.files.read(slug, OPEN_QUESTIONS_FILE), currentStories(journal.events).map(({ number }) => number))
  if (questions.length === 0) return { answered: { answer: 'NONE', reason: NO_QUESTION } }
  const asked = journal.events.filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-questions')
  if (asked.some((event) => JSON.stringify(event.questions) === JSON.stringify(questions))) return { answered: { answer: 'NONE', reason: SAME_QUESTIONS } }
  return { text: questionsText(questions), subjects: [], questions }
}

/**
 * The answers run the design again once, its architect handed them; the list is emptied so that
 * the next pass leaves only what is still open. STOP ends the design.
 * @param {Context} context @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked
 * @returns {Promise<import('../pipeline/run-questions.mjs').Act>}
 */
export const designWithAnswers = async ({ deps, slug }, asked) => {
  if (asked.answer === STOP) return { stop: 'A person stopped the design at its open questions.' }
  await deps.files.write(slug, OPEN_QUESTIONS_FILE, '[]')
  return { failures: [`A person answered the open questions; design the stories again with these answers, and leave in ${OPEN_QUESTIONS_FILE} only what is still open:\n${asked.reason}`] }
}
