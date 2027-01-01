/**
 * A design run designs the stories of its scope in passes: twenty at most, each designed, reviewed
 * and ratified before the next, so that an epic of any size is read by an agent a pass at a time.
 * The journal tells the pass a run is on: its scope, then one event per pass the engine accounted for.
 *
 * @typedef {import('../journal/run-state.mjs').RunEvent} RunEvent
 * @typedef {{ stories: import('./brief.mjs').Story[], contracts: string | null }} DesignPass contracts: the folder of the contracts the run settled
 * @typedef {'NEXT' | 'COMPLETE'} Following NEXT: stories are left for another pass; COMPLETE: none.
 */

import { DESIGN, kindOf } from '../pipeline/run-kind.mjs'
import { settledFolder } from './contracts-location.mjs'

/** The stories one pass of the architect designs, at most. */
export const PASS_SIZE = 20

/** The stories of the pass the run is on, relative to the run's tracking folder. */
export const PASS_FILE = 'plans/architecture-pass.json'

/** The event of a pass the engine accounted for: its node, its visit, the stories it designed, where the run goes from it. */
export const PASS_COMPLETED = 'architecture.pass-completed'

/** @param {RunEvent[]} events @returns {Array<{ number: number }>} */
const scopeStories = (events) => events.find((event) => event.type === 'architecture.scope')?.stories ?? []

/** The event of the stories a person left out of the run: the question they answered, its node and visit, each story with the architect's reason. */
export const EXCLUDED = 'architecture.excluded'

/** The stories of the scope no one left out. @param {RunEvent[]} events @returns {Array<{ number: number }>} */
export const includedStories = (events) => {
  const left = events.filter((event) => event.type === EXCLUDED).flatMap((event) => event.stories.map((/** @type {{ issue: number }} */ { issue }) => issue))
  return scopeStories(events).filter(({ number }) => !left.includes(number))
}

/**
 * The stories a design run does not design, for who reads its pull request: those closed when it
 * started, then those a person left out, each with the architect's reason.
 * @param {RunEvent[]} events @returns {Array<{ issue: number, reason: string | null }>}
 */
export const leftOutStories = (events) => [
  ...(events.find((event) => event.type === 'architecture.scope')?.excluded ?? []).map((/** @type {{ issue: number }} */ { issue }) => ({ issue, reason: null })),
  ...events.filter((event) => event.type === EXCLUDED).flatMap((event) => event.stories.map((/** @type {{ issue: number, reason: string }} */ { issue, reason }) => ({ issue, reason }))),
]

/** @param {RunEvent[]} events how many passes the engine accounted for */
const completed = (events) => events.filter((event) => event.type === PASS_COMPLETED).length

/** The stories of the pass the run is on that no one left out; none once every pass is accounted for. @param {RunEvent[]} events */
export const currentStories = (events) => {
  const included = includedStories(events)
  return scopeStories(events).slice(completed(events) * PASS_SIZE, (completed(events) + 1) * PASS_SIZE).filter((story) => included.includes(story))
}

/** The pass a design run is on, by which the engine checks what its architect leaves; null for a run of another kind. @param {RunEvent[]} events @returns {DesignPass | null} */
export const designPass = (events) => (kindOf(events[0]) === DESIGN ? { stories: /** @type {any} */ (currentStories(events)), contracts: settledFolder(events) } : null)

/** Where the run goes once the pass it is on is accounted for. @param {RunEvent[]} events @returns {Following} */
export const followingPass = (events) => (scopeStories(events).length > (completed(events) + 1) * PASS_SIZE ? 'NEXT' : 'COMPLETE')

/** The pass file: the stories the architect designs on this pass, as the scope identifies them. @param {object[]} stories */
export const passFile = (stories) => JSON.stringify({ stories }, null, 2)
