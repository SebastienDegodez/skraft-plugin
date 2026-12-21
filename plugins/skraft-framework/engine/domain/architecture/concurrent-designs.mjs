import { code } from '../reporting/markdown-safety.mjs'
import { contextsOf } from './layout.mjs'

/**
 * The designs open at the same time: each design run works on its own branch, and two of them may
 * rewrite the documents of one bounded context. Before a run writes its pull request, the branches
 * of origin that change a context it changes are put to a person, who publishes beside them or stops.
 *
 * @typedef {{ branch: string, paths: string[] }} OpenDesign what a design branch of origin changes since it left the base branch
 * @typedef {{ branch: string, contexts: string[] }} Overlap
 */

/** The branch a design run works on. @param {string} slug */
export const designBranch = (slug) => `design/${slug}`

/** Why the engine answered itself. */
export const NO_CONTEXT = 'This design changes no bounded context.'
export const NONE_SHARED = 'No other open design branch of origin changes a bounded context of this design.'
/** Why the run ends when a person stops it. */
export const STOPPED_BESIDE = 'A person stopped the design beside the open design branches that change its bounded contexts.'

/**
 * The open designs that change a bounded context of this one, each with those contexts.
 * @param {string[]} own the contexts this design changes @param {OpenDesign[]} others @returns {Overlap[]}
 */
export const overlaps = (own, others) => others
  .map(({ branch, paths }) => ({ branch, contexts: contextsOf(paths).filter((context) => own.includes(context)) }))
  .filter(({ contexts }) => contexts.length > 0)

/** The question the open designs put to a person, one line per branch. @param {Overlap[]} shared */
export const concurrentText = (shared) => [
  'Other open design branches of origin change bounded contexts this design changes:',
  ...shared.map(({ branch, contexts }) => `- ${code(branch)}: ${contexts.map((context) => code(context)).join(', ')}`),
  'CONTINUE publishes this design beside them; STOP ends this run, to design again once they are merged.',
].join('\n')
