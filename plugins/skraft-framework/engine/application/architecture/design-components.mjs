import { loadConfig } from '../config/bases.mjs'

/** Where a design run keeps the components its documents may name, relative to its tracking folder. */
export const COMPONENTS_FILE = 'plans/components.json'

/**
 * The components a design run's documents may name, each by its root, with its stack: those of
 * skraft-config.json.
 * @param {Parameters<typeof loadConfig>[0]} deps @returns {Promise<Array<{ root: string, stack: string }>>}
 */
export const designComponents = async (deps) => {
  const loaded = await loadConfig(deps)
  const configured = loaded.ok ? loaded.config.components : []
  return configured.map((/** @type {{ root: string, stack: string }} */ { root, stack }) => ({ root, stack }))
}
