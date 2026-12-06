import { DEFAULT_BASE_BRANCH, loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'

/**
 * The forge a CI command that calls no model works on, and the base branch the configuration
 * names, or why it cannot: a configuration that does not read, a client that is missing or not
 * signed in (#662).
 * @param {import('../config/forge.mjs').ForgeDeps & Parameters<typeof loadConfig>[0]} deps
 * @returns {Promise<({ ok: true, base: string } & import('../config/forge.mjs').ForgeAdapters) | { ok: false, code: string, reason: string }>}
 */
export const ciForge = async (deps) => {
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return { ok: false, code: 'config-invalid', reason: loaded.reason }
  const adapters = await forgeAdapters(deps, loaded.config.forge)
  const missing = await adapters.codeHost.unavailable()
  return missing === null ? { ok: true, base: loaded.config.baseBranch ?? DEFAULT_BASE_BRANCH, ...adapters } : { ok: false, code: 'forge-unavailable', reason: missing }
}
