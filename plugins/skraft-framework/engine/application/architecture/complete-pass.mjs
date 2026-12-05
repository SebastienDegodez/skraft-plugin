import { pinSubject } from '../../domain/architecture/brief.mjs'
import { currentStories, followingPass, includedStories, PASS_COMPLETED, PASS_FILE, passFile } from '../../domain/architecture/passes.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { engineMessage, issueOf } from '../../domain/pipeline/commits.mjs'
import { commitRefusal } from '../pipeline/refused-commits.mjs'
import { pinBriefs } from './story-briefs.mjs'

/** The question of the node that ends a pass, which the engine answers itself. */
const PASS_QUESTION = 'architecture-pass'

/** Why the engine answered. */
const ACCOUNTED = 'The engine accounted for every story of this architecture pass.'

/**
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {{ step: string, visit: number }} At the node that ends the pass, and its visit
 */

/**
 * Ends the pass a design run is on: the engine accounts for its stories once, hands the architect
 * those of the next pass, and answers where the run goes, NEXT while stories are left, else COMPLETE.
 * Before it accounts for the last pass, it pins in every brief of the run the documents it cites
 * and commits them; Git refusing that commit asks a person, and nothing is accounted for.
 * A run stopped after the pass was accounted for takes the same answer again.
 * @param {Context} context
 * @returns {Promise<import('../pipeline/run-questions.mjs').Plan>}
 */
export const completePass = async (context) => {
  const { deps, slug, journal } = context
  const at = /** @type {import('../../domain/journal/run-state.mjs').RunEvent} */ (journal.events.findLast((event) => event.type === 'step.started' && event.question === PASS_QUESTION))
  const pass = accounted(journal.events, at) ?? await endPass(context, at)
  if ('environment' in pass) return pass
  await deps.files.write(slug, PASS_FILE, passFile(currentStories(journal.events)))
  return { answered: { answer: pass.next, reason: ACCOUNTED } }
}

/** @param {import('../../domain/journal/run-state.mjs').RunEvent[]} events @param {At} at */
const accounted = (events, { step, visit }) => events.find((event) => event.type === PASS_COMPLETED && event.step === step && event.visit === visit)

/** The pass accounted for, its briefs pinned first when no pass follows; else why Git refused their commit. @param {Context} context @param {At} at */
const endPass = async (context, at) => {
  const next = followingPass(context.journal.events)
  const commit = next === 'COMPLETE' ? await pinRun(context) : { ok: true }
  return commit.ok ? account(context.journal, at, next) : commitRefusal({ ...context, step: at.step }, commit)
}

/** Every brief of the run pins what it cites, in one commit of the engine. @param {Context} context */
const pinRun = async ({ deps, slug, journal }) => {
  const pinned = await pinBriefs(deps, { slug, stories: includedStories(journal.events) })
  if (pinned.length === 0) return /** @type {{ ok: true }} */ ({ ok: true })
  return deps.sourceControl.commitFiles('.', pinned, engineMessage(pinSubject(slug), issueOf(deriveRun(journal.events).story)))
}

/** @param {import('../journal/run-journal.mjs').OpenJournal} journal @param {At} at @param {import('../../domain/architecture/passes.mjs').Following} next */
const account = async (journal, { step, visit }, next) => {
  const pass = { step, visit, stories: currentStories(journal.events).map(({ number }) => number), next }
  await journal.append(PASS_COMPLETED, pass)
  return pass
}
