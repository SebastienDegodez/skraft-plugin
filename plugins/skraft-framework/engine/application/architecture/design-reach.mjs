import { DEFAULT_BASE_BRANCH, loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'

/**
 * @typedef {import('../config/bases.mjs').ConfigDeps & import('../config/forge.mjs').ForgeDeps} ReachDeps
 * @typedef {{ ok: true, architectureForge: import('../ports/architecture-forge.mjs').ArchitectureForge, base: string }} Reach
 *   architectureForge: the forge the run reads its stories on; base: the branch the run leaves from.
 */

/**
 * What a design run, or a delivery run, reaches before it reads a story: the forge
 * skraft-config.json names, else the one of the Git remote, and the branch merged architecture
 * lives on, which the run's pull request merges into: `baseBranch` of skraft-config.json, else
 * main. A configuration that cannot be read, or a forge this machine does not reach, refuses the run.
 * @param {ReachDeps} deps @param {'design' | 'delivery'} [run] what the refusal tells to start again
 * @returns {Promise<Reach | { ok: false, code: string, reason: string }>}
 */
export const designReach = async (deps, run = 'design') => {
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return { ok: false, code: 'config-invalid', reason: loaded.reason }
  const { codeHost, architecture } = await forgeAdapters(deps, loaded.config.forge)
  const missing = await codeHost.unavailable()
  if (missing !== null) return { ok: false, code: 'forge-unreachable', reason: `${missing}. Fix it, then start the ${run} again.` }
  return { ok: true, architectureForge: architecture, base: loaded.config.baseBranch ?? DEFAULT_BASE_BRANCH }
}
