/**
 * The CI workflow files the plugin ships, `<pluginRoot>/ci/<name>`. No Node API here.
 * @param {{ files: { read: (path: string) => Promise<string | null>, join: (...parts: string[]) => string }, pluginRoot: string }} options
 * @returns {import('../../application/ports/ci-workflows.mjs').CiWorkflows}
 */
export const createPluginCiWorkflows = ({ files, pluginRoot }) => Object.freeze({
  read: (name) => files.read(files.join(pluginRoot, 'ci', name)),
})
