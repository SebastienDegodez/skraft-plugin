import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from '../cli/standalone-run.mjs'
import { createRunSteps } from '../../application/pipeline/host-conductor.mjs'

/**
 * The run's operations (RunSteps) over the engine in this process: each one runs
 * `runStandalone` as `drivers/cli/step.mjs` does and reads the one JSON line it prints. The
 * directory is read when an operation starts, never at load. The agents are Copilot's.
 *
 * @param {{ directory: () => string | null, pluginRoot: string }} options
 * @returns {import('../../application/ports/run-steps.mjs').RunSteps}
 */
export const createStandaloneSteps = ({ directory, pluginRoot }) => createRunSteps((operation, args) => callEngine({ directory, pluginRoot }, operation, args))

/** @param {{ directory: () => string | null, pluginRoot: string }} where @param {string} operation @param {object} args */
const callEngine = async ({ directory, pluginRoot }, operation, args) => {
  const cwd = directory() ?? /** @type {any} */ (process).cwd()
  const lines = /** @type {string[]} */ ([])
  const console = { out: (/** @type {string} */ line) => lines.push(line), err: () => undefined }
  await runStandalone([operation, JSON.stringify(args)], servicesOf(cwd, pluginRoot), console)
  return JSON.parse(lines.at(-1) ?? '{}')
}

/** @param {string} cwd @param {string} pluginRoot */
const servicesOf = (cwd, pluginRoot) => ({
  cwd, host: 'copilot', then: { next: 'next', record: 'record', review: () => 'review' }, pluginVersion: () => '0.1.0',
  pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }),
})
