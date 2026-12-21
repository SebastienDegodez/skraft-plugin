import { createHostConductor, createRunSteps } from '../../application/pipeline/host-conductor.mjs'
import { createModConductorHost } from './conductor-host.mjs'
import { parseRunCommand } from './command-args.mjs'

/**
 * A command that conducts a standalone run from code: one run at a time per session, started in
 * the background so the command answers at once, its progress on the status line and its end in
 * the log. Free of Node and of `import()`; every `$` call comes in through `host`.
 *
 * @typedef {{ name: string, command: string, epic: boolean }} Plugin
 *   name: the plugin (`skraft-deliver`); command: what the person types (`/skraft-deliver`).
 * @typedef {{
 *   stepScript: string,
 *   host: Omit<import('./conductor-host.mjs').ModHost, 'show'>,
 *   run: (argv: string[], init: { cwd: string, timeoutMs: number, env: Record<string, string> }) => Promise<{ exitCode: number, stdout: string, stderr: string }>,
 *   cwd: () => Promise<string>,
 *   later: (run: () => void) => void,
 *   status: (text: string | undefined) => void,
 *   notify: (line: string) => void,
 * }} Session
 *   what one event's `$` offers; stepScript: the absolute path of drivers/cli/step.mjs. A run outlives the
 *   command that started it and keeps the `$` of that command.
 * @typedef {Plugin & Session} Controller
 */

/** A step may run the project's gates: the longest `$.process.run` allows. */
const STEP_MS = 600_000
const HOST = Object.freeze({ SKRAFT_AGENT_HOST: 'claude-code' })

/** @param {Plugin} plugin */
export const createRunController = (plugin) => {
  const state = { running: false, last: 'No run has been conducted in this session.' }
  return Object.freeze({
    /** @param {unknown} args @param {Session} session @returns {Promise<string>} the text the command answers at once */
    command: async (args, session) => answer(plugin, state, parseRunCommand(args, plugin), { ...plugin, ...session }),
  })
}

/**
 * @typedef {{ running: boolean, last: string }} State
 * @param {Plugin} plugin @param {State} state @param {import('./command-args.mjs').RunRequest} request @param {Controller} controller
 */
const answer = (plugin, state, request, controller) => {
  if (request.command === 'usage') return usageText(plugin)
  if (request.command === 'status') return state.running ? `${plugin.name}: a run is in progress.` : state.last
  if (state.running) return `${plugin.name}: a run is already in progress in this session; wait for it to end.`
  state.running = true
  const start = request.command === 'start' ? request.start : undefined
  controller.later(() => void conduct(controller, start, state).finally(() => { state.running = false }))
  return `${plugin.name}: ${start === undefined ? 'resuming the active run' : `${JSON.stringify(start)} started`} in the background; progress on the status line.`
}

/** @param {Plugin} plugin */
const usageText = ({ command, epic }) => `Usage: ${command} <issue>${epic ? ' | epic <number>' : ''} | status. With no argument the active run resumes.`

/** @param {Controller} controller @param {Record<string, unknown> | undefined} start @param {State} state */
const conduct = async (controller, start, state) => {
  try {
    const outcome = await conductor(controller, await root(controller)).conduct(start === undefined ? {} : { start })
    state.last = outcomeText(controller.name, outcome)
  } catch (error) {
    state.last = `${controller.name}: the conductor stopped (${error instanceof Error ? error.message : String(error)}); the run stays where it stands.`
  }
  controller.notify(state.last)
  controller.status(undefined)
}

/** @param {Controller} controller @param {string} cwd */
const conductor = (controller, cwd) => createHostConductor({
  steps: createRunSteps(stepCall(controller, cwd)),
  host: createModConductorHost({ ...controller.host, show: (line) => controller.status(`${controller.name}: ${line}`) }),
})

/** The repository's root from the session's folder: a Bash `cd` may have moved it into a subfolder. @param {Controller} controller */
const root = async ({ cwd, run }) => {
  const folder = await cwd()
  try {
    const top = await run(['git', 'rev-parse', '--show-toplevel'], { cwd: folder, timeoutMs: 30_000, env: {} })
    const line = top.stdout.trim()
    return top.exitCode === 0 && line !== '' ? line : folder
  } catch {
    return folder
  }
}

/**
 * `step.mjs <operation> '<json>'` in the repository; stdout holds one JSON line, whatever the exit code.
 * @param {Controller} controller @param {string} cwd
 */
const stepCall = ({ run, stepScript }, cwd) => async (/** @type {string} */ operation, /** @type {object} */ args) => {
  const { stdout, stderr } = await run(['node', stepScript, operation, JSON.stringify(args)], { cwd, timeoutMs: STEP_MS, env: { ...HOST } })
  const line = stdout.split('\n').map((text) => text.trim()).filter(Boolean).pop()
  if (line === undefined) throw new Error(`step ${operation} printed nothing${stderr.trim() === '' ? '' : `: ${stderr.trim().split('\n').pop()}`}`)
  return JSON.parse(line)
}

/** @param {string} name @param {import('../../application/ports/run-steps.mjs').ConductorStep} outcome */
const outcomeText = (name, { status, code, reason, paused, phase }) => {
  const head = `${name}: ${paused ? 'paused' : status}${phase ? ` at ${phase}` : ''}${code ? ` (${code})` : ''}`
  const tail = reason ? ` — ${reason}` : ''
  return paused || status === 'blocked' ? `${head}${tail} Run the command again with no argument to resume.` : `${head}${tail}`
}
