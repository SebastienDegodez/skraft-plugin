import { currentStories, followingPass, PASS_COMPLETED, PASS_FILE, passFile } from '../../domain/architecture/passes.mjs'

/** The question of the node that ends a pass, which the engine answers itself. */
const PASS_QUESTION = 'architecture-pass'

/** Why the engine answered. */
const ACCOUNTED = 'The engine accounted for every story of this architecture pass.'

/**
 * Ends the pass a design run is on: the engine accounts for its stories once, hands the architect
 * those of the next pass, and answers where the run goes, NEXT while stories are left, else COMPLETE.
 * A run stopped after the pass was accounted for takes the same answer again.
 * @param {import('../pipeline/run-questions.mjs').Context} context
 * @returns {Promise<import('../pipeline/run-questions.mjs').Plan>}
 */
export const completePass = async ({ deps, slug, journal }) => {
  const { step, visit } = /** @type {import('../../domain/journal/run-state.mjs').RunEvent} */ (journal.events.findLast((event) => event.type === 'step.started' && event.question === PASS_QUESTION))
  const { next } = accounted(journal.events, step, visit) ?? await account(journal, step, visit)
  await deps.files.write(slug, PASS_FILE, passFile(currentStories(journal.events)))
  return { answered: { answer: next, reason: ACCOUNTED } }
}

/** @param {import('../../domain/journal/run-state.mjs').RunEvent[]} events @param {string} step @param {number} visit */
const accounted = (events, step, visit) => events.find((event) => event.type === PASS_COMPLETED && event.step === step && event.visit === visit)

/** @param {import('../journal/run-journal.mjs').OpenJournal} journal @param {string} step @param {number} visit */
const account = async (journal, step, visit) => {
  const pass = { step, visit, stories: currentStories(journal.events).map(({ number }) => number), next: followingPass(journal.events) }
  await journal.append(PASS_COMPLETED, pass)
  return pass
}
