import { answeredFolder, BESIDE, contractsFolder, LOCATION_TEXT, locationSubject, NAMED, RULES_FILE, SINGLE_COMPONENT, STOPPED_AT_CONTRACTS, withContractsFolder } from '../../domain/architecture/contracts-location.mjs'
import { STOP } from '../../domain/decisions/questions.mjs'
import { engineMessage, issueOf } from '../../domain/pipeline/commits.mjs'
import { commitRefusal } from '../pipeline/refused-commits.mjs'
import { designComponents } from './design-components.mjs'

/**
 * The question a design run asks before its first agent: where the contracts between the
 * components live. AGENTS.md says it, or a single component keeps them beside the architecture: the
 * engine goes on itself.
 *
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {import('../pipeline/run-questions.mjs').Act} Act
 */

/** @param {Context} context @returns {Promise<import('../pipeline/run-questions.mjs').Plan>} */
export const askContractsLocation = async ({ deps }) => {
  const folder = contractsFolder(await deps.workspace.read(RULES_FILE))
  if (folder !== null) return { answered: { answer: folder, reason: NAMED } }
  const components = await designComponents(deps)
  return components.length < 2 ? { answered: { answer: answeredFolder(BESIDE), reason: SINGLE_COMPONENT } } : { text: LOCATION_TEXT, subjects: [], facts: {} }
}

/**
 * Keeps the answer in AGENTS.md, committed on its own; STOP ends the design.
 * @param {Context} context @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked
 * @param {import('../../domain/journal/run-state.mjs').RunState} run @returns {Promise<Act>}
 */
export const keepContractsLocation = async ({ deps, journal, slug }, asked, run) => {
  if (asked.answer === STOP) return { stop: STOPPED_AT_CONTRACTS }
  const rules = withContractsFolder(await deps.workspace.read(RULES_FILE), answeredFolder(/** @type {string} */ (asked.answer)))
  await deps.workspace.write(RULES_FILE, rules)
  const commit = await deps.sourceControl.commitFiles('.', [RULES_FILE], engineMessage(locationSubject(slug), issueOf(run.story)))
  return commit.ok ? { failures: [] } : commitRefusal({ deps, journal, slug, step: asked.step }, commit)
}
