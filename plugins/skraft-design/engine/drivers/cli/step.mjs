// One operation of a standalone run, for a host conductor (a Claude Code mod, a Copilot extension)
// that conducts the run in code instead of an MCP agent loop. No model runs here.
//   node step.mjs <operation> '<json arguments>'
// Operations: start, next, record, status, answer, host-answer, setup (the publication consents a person settles in a dialog). `host-answer` is a person's answer
// in a dialog the conductor opened, journaled `host`; no MCP tool offers it. Any other operation is
// refused with a fixed outcome and exit code 1.
// The working directory is the process's own. SKRAFT_AGENT_HOST (`claude-code` or `copilot`,
// `copilot` when absent) names the host that starts the agents, which picks their model names.
// stdout holds one JSON line, what the operation hands back; progress goes to stderr.
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const OPERATIONS = Object.freeze(['start', 'next', 'record', 'status', 'answer', 'host-answer', 'setup'])
/** Node's process, typed `any`: the Node type declarations are not installed in this package. */
const proc = /** @type {any} */ (process)
const HOSTS = Object.freeze(['claude-code', 'copilot'])

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))
const cwd = proc.cwd()
const host = proc.env.SKRAFT_AGENT_HOST ?? 'copilot'
const services = { cwd, host, then: { next: 'next', record: 'record', review: () => 'review' }, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
const console = { out: (/** @type {string} */ line) => proc.stdout.write(`${line}\n`), err: (/** @type {string} */ line) => proc.stderr.write(`${line}\n`) }

/** @param {string | undefined} operation @param {string | undefined} encoded @returns {string | null} the code of a refusal, null when the call is well formed */
const refusalCode = (operation, encoded) => {
  if (!OPERATIONS.includes(/** @type {string} */ (operation))) return 'unknown-operation'
  if (!HOSTS.includes(host)) return 'unknown-host'
  return isObject(encoded ?? '{}') ? null : 'invalid-arguments'
}

/** @param {string} encoded */
const isObject = (encoded) => {
  try {
    const parsed = JSON.parse(encoded)
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
  } catch {
    return false
  }
}

/** Fixed texts: a refusal never echoes what was given. */
/** @type {Readonly<Record<string, string>>} */
const REASONS = Object.freeze({
  'unknown-operation': `step.mjs takes one of: ${OPERATIONS.join(', ')}`,
  'unknown-host': `SKRAFT_AGENT_HOST must be ${HOSTS.join(' or ')}`,
  'invalid-arguments': 'the arguments must be one JSON object',
})

const [operation, encoded] = proc.argv.slice(2)
const code = refusalCode(operation, encoded)
if (code === null) {
  process.exitCode = await runStandalone([operation, encoded ?? '{}'], services, console)
} else {
  console.out(JSON.stringify({ status: 'refused', code, reason: REASONS[code] }))
  process.exitCode = 1
}
