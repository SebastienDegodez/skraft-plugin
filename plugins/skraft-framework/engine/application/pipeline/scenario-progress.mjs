import { runsFolder } from '../../domain/evidence/run-trace.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { scenarioStates } from '../../domain/reporting/scenario-states.mjs'
import { loadConfig } from '../config/bases.mjs'
import { readTrace } from '../evidence/run-trace-store.mjs'

/**
 * Where the story's scenarios stand now, from the journal and the signed runs of every attempt
 * since the plan that lists them, the open one included.
 *
 * @typedef {import('../../domain/journal/run-state.mjs').RunEvent} RunEvent
 * @typedef {import('../../domain/reporting/scenario-states.mjs').ScenarioStates} ScenarioStates
 * @typedef {import('../../domain/reporting/scenario-states.mjs').Proof} Proof
 */

/**
 * @param {any} deps @param {{ slug: string, events: RunEvent[] }} run
 * @returns {Promise<ScenarioStates | null>} null until the acceptance designer's plan is recorded
 */
export const scenarioProgress = async (deps, { slug, events }) => {
  const { scenarios } = deriveRun(events)
  if (scenarios === null) return null
  const config = await loadConfig(deps)
  const { proofs, reason } = await proofsSince(deps, { slug, events, from: events.findLastIndex((event) => event.type === 'step.recorded' && event.scenarios) })
  return { ...scenarioStates(scenarios, proofs, config.ok ? config.config.components : []), reason }
}

/**
 * The proofs the journal and the traces hold after that event, in the order they came.
 * @param {any} deps @param {{ slug: string, events: RunEvent[], from: number }} run
 * @returns {Promise<{ proofs: Proof[], reason: string }>}
 */
const proofsSince = async (deps, { slug, events, from }) => {
  /** @type {Proof[]} */
  const proofs = []
  let reason = ''
  for (const event of events.slice(from + 1)) {
    if (event.type === 'step.recorded' && event.green) proofs.push({ group: event.green.group })
    if (event.type !== 'step.started') continue
    const trace = await readTrace(deps, { slug, folder: runsFolder(event.step, event.visit, event.attempt), events })
    if (trace.ok) proofs.push(...trace.records.flatMap((record) => (record.type === 'run' ? [{ run: record }] : [])))
    else reason = trace.reason
  }
  return { proofs, reason }
}
