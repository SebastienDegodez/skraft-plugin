import { CONTINUE } from '../../domain/architecture/blocked-stories.mjs'
import { concurrentText, designBranch, NO_CONTEXT, NONE_SHARED, overlaps, STOPPED_BESIDE } from '../../domain/architecture/concurrent-designs.mjs'
import { contextsOf } from '../../domain/architecture/layout.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { DEFAULT_BASE_BRANCH } from '../config/bases.mjs'
import { changedSinceBase } from '../pipeline/design-records.mjs'

/**
 * The question a design run asks before its pull request is written, when another open design
 * branch of origin changes a bounded context it changes: none does, the engine goes on itself.
 *
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {import('../pipeline/run-questions.mjs').Plan} Plan
 */

/** A reason as a clause an environment question ends with its own period. @param {string} reason */
const clause = (reason) => reason.replace(/\.$/, '')

/** @param {Context} context @returns {Promise<Plan>} */
export const askConcurrentDesigns = async (context) => {
  const changed = await changedSinceBase(context.deps, deriveRun(context.journal.events).base)
  if (typeof changed === 'string') return { environment: changed }
  const own = contextsOf(changed)
  return own.length === 0 ? { answered: { answer: CONTINUE, reason: NO_CONTEXT } } : beside(context, own)
}

/** @param {Context} context @param {string[]} own the bounded contexts the run changes @returns {Promise<Plan>} */
const beside = async ({ deps, slug, config }, own) => {
  const others = await deps.architectureRepository.concurrent({ own: designBranch(slug), base: config.baseBranch ?? DEFAULT_BASE_BRANCH })
  if (!others.ok) return { environment: clause(others.reason) }
  const shared = overlaps(own, others.branches)
  return shared.length === 0 ? { answered: { answer: CONTINUE, reason: NONE_SHARED } } : { text: concurrentText(shared), subjects: [], facts: { overlaps: shared } }
}

/**
 * Acts on a person's answer: the design is published beside the others, or the run ends there.
 * @param {Context} _ @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked
 * @returns {Promise<import('../pipeline/run-questions.mjs').Act>}
 */
export const publishBeside = async (_, asked) => (asked.answer === CONTINUE ? { failures: [] } : { stop: STOPPED_BESIDE })
