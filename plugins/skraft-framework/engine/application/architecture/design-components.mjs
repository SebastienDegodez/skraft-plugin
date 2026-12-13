import { loadConfig } from '../config/bases.mjs'
import { newComponents } from '../config/detected-components.mjs'

/** Where a design run keeps the components its documents may name, relative to its tracking folder. */
export const COMPONENTS_FILE = 'plans/components.json'

/**
 * The components a design run's documents may name, each by its root or its name, with its stack: those of
 * skraft-config.json, else the projects the working copy holds, detected as `skraft init` detects
 * them, at each run, and kept nowhere but the run's plans/components.json.
 * @param {Parameters<typeof loadConfig>[0] & { workspace: import('../ports/workspace.mjs').Workspace }} deps @returns {Promise<Array<{ name: string, root: string, stack: string }>>}
 */
export const designComponents = async (deps) => {
  const loaded = await loadConfig(deps)
  const configured = loaded.ok ? loaded.config.components : []
  const found = configured.length > 0 ? configured : await newComponents(deps.workspace, ['.'], [], { workingCopyName: 'working-copy' })
  return found.map((/** @type {{ name: string, root: string, stack: string }} */ { name, root, stack }) => ({ name, root, stack }))
}
