import { loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'

/**
 * The forge a CI command works on, or why it cannot: a configuration that does not read, a
 * client that is missing or not signed in (#662).
 * @param {any} deps
 * @returns {Promise<{ ok: true, codeHost: import('../ports/code-host.mjs').CodeHost } | { ok: false, code: string, reason: string }>}
 */
export const ciForge = async (deps) => {
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return { ok: false, code: 'config-invalid', reason: loaded.reason }
  const { codeHost } = await forgeAdapters(deps, loaded.config.forge)
  const missing = await codeHost.unavailable()
  return missing === null ? { ok: true, codeHost } : { ok: false, code: 'forge-unavailable', reason: missing }
}
