/**
 * The CI workflow files the plugin ships, `<pluginRoot>/ci/<name>`. No Node API here.
 * @param {{ files: Pick<import('../tracking/tracking-store.mjs').FileFunctions, 'read' | 'join'>, pluginRoot: string }} options
 * @returns {import('../../application/ports/ci-workflows.mjs').CiWorkflows}
 */
export const createPluginCiWorkflows = ({ files, pluginRoot }) => Object.freeze({
  read: (name) => files.read(files.join(pluginRoot, 'ci', name)),
})
