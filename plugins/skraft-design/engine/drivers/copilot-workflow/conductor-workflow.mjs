import { createHostConductor } from '../../application/pipeline/host-conductor.mjs'
import { createCtxConductorHost } from './conductor-host.mjs'
import { createStandaloneSteps } from './standalone-steps.mjs'

/**
 * The workflow that conducts the plugin's run from code: the host conductor over this process's
 * engine (`standalone-steps.mjs`) and the session's own agents and dialogs (`conductor-host.mjs`).
 * Its one argument is the issue number, read here and refused with a fixed reason that never echoes it.
 *
 * @typedef {import('./conductor-host.mjs').HostContext & { args?: unknown }} WorkflowContext
 * @typedef {{ directory: () => string | null, pluginRoot: string, usage: import('./usage-meter.mjs').UsageMeter, answerTool: string }} ConductorDeps
 * @typedef {{ status: string, code: string | null, reason: string, slug: string | null, phase: string | null, paused: boolean }} ConductorOutcome
 */

export const ARGS_SCHEMA = Object.freeze({ type: 'object', properties: Object.freeze({ issue: Object.freeze({ type: 'integer' }) }), required: Object.freeze(['issue']) })

/** @type {ConductorOutcome} */
const INVALID_ARGS = Object.freeze({ status: 'refused', code: 'invalid-args', reason: 'the workflow takes one argument, issue, a positive whole number; nothing was started', slug: null, phase: null, paused: false })

/** The issue number a command line holds (`42` or `#42`), null otherwise. @param {unknown} text @returns {number | null} */
export const issueOf = (text) => {
  const match = typeof text === 'string' ? /^\s*#?(\d{1,9})\s*$/.exec(text) : null
  return match !== null && Number(match[1]) > 0 ? Number(match[1]) : null
}

/** @param {unknown} args @returns {number | null} */
const issueArg = (args) => {
  const given = /** @type {any} */ (args)
  const keys = given !== null && typeof given === 'object' && !Array.isArray(given) ? Object.keys(given) : []
  return keys.length === 1 && keys[0] === 'issue' && Number.isInteger(given.issue) && given.issue > 0 ? given.issue : null
}

/**
 * @param {WorkflowContext} ctx @param {ConductorDeps} deps
 * @returns {Promise<ConductorOutcome>}
 */
export const runConductorWorkflow = async (ctx, deps) => {
  const issue = issueArg(ctx.args)
  if (issue === null) return INVALID_ARGS
  const steps = createStandaloneSteps(deps)
  const host = createCtxConductorHost({ ctx, usage: deps.usage, answerTool: deps.answerTool })
  const step = await createHostConductor({ steps, host }).conduct({ start: { issue } })
  ctx.log(`${step.status}${step.code ? ` (${step.code})` : ''}: ${step.reason}`)
  return { status: step.status, code: step.code ?? null, reason: step.reason ?? '', slug: step.slug ?? null, phase: step.phase ?? null, paused: step.paused === true }
}
