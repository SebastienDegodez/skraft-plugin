import { ARGS_SCHEMA, issueOf, runConductorWorkflow } from './conductor-workflow.mjs'
import { createSessionDirectory } from './session-directory.mjs'
import { createUsageMeter } from './usage-meter.mjs'

/**
 * @typedef {{
 *   log: (message: string, options?: { level?: string }) => unknown,
 *   workflow: { start: (name: string, options: object) => Promise<{ runId?: string, status?: string }> },
 *   rpc?: { metadata?: { snapshot?: () => Promise<{ workingDirectory?: unknown }> } },
 * }} JoinedSession
 * @typedef {{
 *   defineWorkflow: (definition: object) => object,
 *   joinSession: (config: object) => Promise<JoinedSession>,
 *   name: string, description: string, phases: Array<{ title: string, detail?: string }>, answerTool: string,
 *   pluginRoot: string, settleMs?: number,
 * }} Registration
 *   name: the workflow's and the command's name; answerTool: the MCP tool a person's answer falls back to.
 */

// Fixed texts shown in the session log; nothing the host or the person wrote is echoed.
/** @param {string} name */
const NO_WORKFLOW = (name) => `skraft: the ${name} workflow could not be defined; use the ${name} skill instead.`
/** @param {string} name */
const BAD_ISSUE = (name) => `skraft: /${name} takes an issue number, for example /${name} 42; nothing was started.`
/** @param {string} name */
const NOT_STARTED = (name) => `skraft: the ${name} workflow could not be started; use the ${name} skill instead.`

/**
 * Registers the plugin's workflow and its command in the Copilot session. The command starts the
 * workflow with the issue number it is given. Each failure goes to the session log, once joined,
 * with a fixed message; nothing is written to stdout, the JSON-RPC channel, and nothing starts at
 * import. The MCP server stays the agents' toolbox and the fallback when this path is missing.
 * @param {Registration} registration @returns {Promise<JoinedSession | null>} null when the host refuses the join
 */
export const register = async (registration) => {
  const directory = createSessionDirectory()
  const usage = createUsageMeter({ settleMs: registration.settleMs })
  const current = { session: /** @type {JoinedSession | null} */ (null) }
  const workflows = defined(registration, { directory, usage })
  const commands = workflows.length === 0 ? [] : [commandOf(registration, () => current.session)]
  const onEvent = (/** @type {any} */ event) => { directory.onEvent(event); usage.onEvent(event) }
  current.session = await /** @type {Promise<JoinedSession>} */ (registration.joinSession({ onEvent, workflows, commands })).catch(() => null)
  if (current.session !== null) await settle(current.session, directory, workflows.length === 0 ? NO_WORKFLOW(registration.name) : null)
  return current.session
}

/** @param {Registration} registration @param {{ directory: import('./session-directory.mjs').SessionDirectory, usage: import('./usage-meter.mjs').UsageMeter }} deps */
const defined = ({ defineWorkflow, name, description, phases, answerTool, pluginRoot }, { directory, usage }) => {
  try {
    const meta = { name, description, phases, argsSchema: ARGS_SCHEMA }
    return [defineWorkflow({ meta, run: (/** @type {any} */ ctx) => runConductorWorkflow(ctx, { directory: directory.current, pluginRoot, usage, answerTool }) })]
  } catch {
    return []
  }
}

/** @param {Registration} registration @param {() => JoinedSession | null} session */
const commandOf = ({ name, description }, session) => ({
  name,
  description,
  handler: async (/** @type {{ args?: unknown }} */ context) => start(name, session(), issueOf(context?.args)),
})

/** @param {string} name @param {JoinedSession | null} session @param {number | null} issue */
const start = async (name, session, issue) => {
  if (session === null) return
  if (issue === null) return say(session, BAD_ISSUE(name))
  try {
    await session.workflow.start(name, { args: { issue }, notifyOnComplete: true, logPhaseNames: true })
  } catch {
    await say(session, NOT_STARTED(name))
  }
}

/** @param {JoinedSession} session @param {string} message */
const say = async (session, message) => {
  try {
    await session.log(message, { level: 'error' })
  } catch {
    // the log is the only channel left; a failure there has nowhere to go
  }
}

/** Once joined: the directory the session started in, then what could not be defined. @param {JoinedSession} session @param {import('./session-directory.mjs').SessionDirectory} directory @param {string | null} missing */
const settle = async (session, directory, missing) => {
  try {
    directory.seed((await session.rpc?.metadata?.snapshot?.())?.workingDirectory)
  } catch {
    // no snapshot: the directory stays unknown until a session.context_changed
  }
  if (missing !== null) await say(session, missing)
}
