import { createObserve } from '../../../../plugins/skraft-framework/engine/application/pipeline/observe-usecase.mjs'

/**
 * @typedef {{ from: string, to: string, label: string | null, maxVisits: number | null, taken: number }} DrawnEdge
 * @typedef {{ edges: DrawnEdge[], outcome: { status: string, code?: string, reason?: string } }} Walk
 */

/**
 * The edges of the workflow the active run follows, each with how often the run took it, as its
 * journal records each step it left and the step it went to.
 * @param {object} deps @param {Array<{ type: string, step?: string, next?: string | null }>} events the run's journal
 * @returns {Promise<DrawnEdge[]>}
 */
export const takenEdges = async (deps, events) => {
  const left = events.filter(({ type, next }) => type === 'step.recorded' && typeof next === 'string').map(({ step, next }) => `${step} -> ${next}`)
  const drawn = (await createObserve(/** @type {any} */ (deps)).workflows())[0].edges
  return drawn.map((edge) => ({ ...edge, taken: left.filter((taken) => taken === `${edge.from} -> ${edge.to}`).length }))
}

/** An edge as a route names it: `from -LABEL-> to`, or `from -> to` for an unlabeled one. @param {{ from: string, to: string, label: string | null }} edge */
export const named = ({ from, to, label }) => (label === null ? `${from} -> ${to}` : `${from} -${label}-> ${to}`)

/** The route a run took: each edge it took, with how often, in the workflow's order. @param {DrawnEdge[]} edges @returns {Array<[string, number]>} */
export const routeOf = (edges) => edges.filter(({ taken }) => taken > 0).map((edge) => [named(edge), edge.taken])

/** The edges a workflow draws, each with its max_visits. @param {DrawnEdge[]} edges @returns {Array<[string, number | null]>} */
export const transitions = (edges) => edges.map((edge) => [named(edge), edge.maxVisits])

/**
 * What the walks leave unwalked of a workflow: each edge no walk took, and each edge with a
 * max_visits no walk took that often before the run stopped on it.
 * @param {DrawnEdge[]} shipped @param {Walk[]} walks
 */
export const unwalked = (shipped, walks) => shipped.flatMap((edge) => {
  const taken = walks.map(({ edges }) => edges.find((drawn) => named(drawn) === named(edge))?.taken ?? 0)
  const ceiling = edge.maxVisits === null || walks.some(({ outcome }, at) => taken[at] === edge.maxVisits && stoppedOn(outcome, edge))
  return [...(taken.some((count) => count > 0) ? [] : [`${named(edge)} is walked by no path`]), ...(ceiling ? [] : [`${named(edge)} is walked to its max_visits ${edge.maxVisits} by no path`])]
})

/**
 * Whether the run stopped on that edge, blocked until a person answers: an ask node's edge taken as
 * often as its max_visits allows, or the rework edge of a review whose agent did not fix its findings.
 * @param {{ status: string, code?: string, reason?: string }} outcome @param {DrawnEdge} edge
 */
const stoppedOn = ({ status, code, reason = '' }, edge) => status === 'waiting' && code === 'blocked'
  && (reason.includes(`: ${edge.from} -> ${edge.to} was taken as often as its max_visits allows.`) || reason.startsWith(`${edge.from}: ${edge.to} did not fix every finding after ${(edge.maxVisits ?? 0) + 1} passes`))
