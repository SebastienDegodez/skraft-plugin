import { DESIGN, kindOf } from '../../domain/pipeline/run-kind.mjs'
import { roleOf } from '../../domain/pipeline/roles.mjs'
import { publishResearch } from './publish-research.mjs'

/**
 * What a design run does between two steps of its workflow, which no pipeline does. A step is
 * told by what its node is and by the role of its agent, never by its name, which a repository
 * that ejected the workflow may change.
 *
 * @typedef {import('./publish-research.mjs').ResearchRun} DesignContext
 * @typedef {import('../../domain/pipeline/next-step.mjs').NextStep} NextStep
 * @typedef {{ status: 'blocked', slug: string, phase: null, code: string, reason: string }} Stopped
 */

/**
 * The outcome that ends this call of the run before its next step; null when the step is taken.
 * @param {DesignContext} context @param {NextStep} next @returns {Promise<Stopped | null>}
 */
export const designCheckpoint = async (context, next) => {
  if (kindOf(context.journal.events[0]) !== DESIGN) return null
  return designs(next) ? researchCheckpoint(context) : null
}

/** Whether the step is a pass of the agent that keeps the design records. @param {NextStep} next */
const designs = (next) => next.kind === 'agent' && roleOf(next.node).records

/**
 * A design run that waits on a person keeps on the issue the research it holds, a researcher that
 * cannot go on included: the person who answers reads what it found. A research the forge refuses
 * here, or none written yet, leaves the run waiting as it is.
 * @param {DesignContext} context @param {{ status: string }} outcome
 */
export const researchWhileWaiting = async (context, outcome) => {
  if (outcome.status === 'waiting' && kindOf(context.journal.events[0]) === DESIGN) await publishResearch(context)
}

/** The research is on the issue before the architect reads it: a run that stops later leaves it to the next. @param {DesignContext} context */
const researchCheckpoint = async (context) => {
  const published = await publishResearch(context)
  return published.ok ? null : { status: 'blocked', slug: context.slug, phase: null, code: 'research-publication-failed', reason: published.reason }
}
