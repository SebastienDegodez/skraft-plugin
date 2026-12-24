/**
 * What a check of a pull request that calls no model reads besides git: the working copy's
 * skraft-config.json (none by default), no user settings, and a remote on github.com whose forge
 * gives `codeHost`.
 * @param {{ config?: string | null, codeHost?: object }} [given]
 */
export const checkDeps = ({ config = null, codeHost = {} } = {}) => ({
  workspace: { read: async (path) => (path === 'skraft-config.json' ? config : null) },
  userSettings: { read: async () => null },
  sourceControl: { remoteUrl: async () => 'https://github.com/acme/shop.git' },
  forges: { github: { codeHost } },
})
