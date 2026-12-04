import { BLOCKED_FILE, blockedStories, blockedText, CONTINUE, EMPTY, NONE_BLOCKED, NOTHING_BLOCKED, STOPPED } from '../../domain/architecture/blocked-stories.mjs'
import { REFRESH } from '../../domain/architecture/refresh.mjs'
import { currentStories, EXCLUDED, includedStories, PASS_FILE, passFile } from '../../domain/architecture/passes.mjs'

/**
 * The question a design run asks about the stories its architect cannot design, before any review
 * reads the pass: none listed, the engine goes on itself; CONTINUE leaves them out of the run.
 *
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 */

/** The stories of the pass the architect listed; none when its list does not read, which its own step refuses. @param {Context} context */
const listed = async ({ deps, slug, journal }) =>
  blockedStories(await deps.files.read(slug, BLOCKED_FILE), currentStories(journal.events).map(({ number }) => number)) ?? []

/** @param {Context} context @returns {Promise<import('../pipeline/run-questions.mjs').Plan>} */
export const askBlockedStories = async (context) => {
  const stories = await listed(context)
  return stories.length === 0 ? { answered: { answer: CONTINUE, reason: NOTHING_BLOCKED } } : { text: blockedText(stories), subjects: [], facts: { stories } }
}

/**
 * Acts on a person's answer: the stories are left out once, the architect is handed those left and
 * an empty list; a run with no story left ends there. REFRESH leaves none out: the run takes its
 * base branch again, and its architect is handed an empty list to design them from.
 * @param {Context} context @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked
 * @returns {Promise<import('../pipeline/run-questions.mjs').Act>}
 */
export const leaveOut = async (context, asked) => {
  if (asked.answer === REFRESH) return designAgain(context)
  if (asked.answer !== CONTINUE) return { stop: STOPPED }
  const { deps, slug, journal } = context
  if (!journal.events.some((event) => event.type === EXCLUDED && event.key === asked.key)) await exclude(context, asked)
  await deps.files.write(slug, PASS_FILE, passFile(currentStories(journal.events)))
  await deps.files.write(slug, BLOCKED_FILE, NONE_BLOCKED)
  return includedStories(journal.events).length === 0 ? { stop: EMPTY, code: 'architecture-empty' } : { failures: [] }
}

/** @param {Context} context @returns {Promise<import('../pipeline/run-questions.mjs').Act>} */
const designAgain = async ({ deps, slug }) => {
  await deps.files.write(slug, BLOCKED_FILE, NONE_BLOCKED)
  return { refresh: true }
}

/** @param {Context} context @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked */
const exclude = async (context, { key, step, visit }) => context.journal.append(EXCLUDED, { key, step, visit, stories: await listed(context) })
