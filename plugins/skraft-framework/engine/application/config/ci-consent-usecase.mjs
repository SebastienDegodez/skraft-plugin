import { LOCAL_CONFIG_FILE, withPublishSetting } from '../../domain/config/skraft-config.mjs'
import { loadConfig } from './bases.mjs'

/**
 * @typedef {Parameters<typeof loadConfig>[0]} CiConsentDeps
 */

/**
 * CI consent — the publication consent a skraft CI workflow gives for its repository, in the
 * job's own skraft-config.local.json, never committed and read over the team's file: committing
 * the workflow is the team's consent, whatever `publish` the team's skraft-config.json holds. The
 * configuration is confirmed too, so that no question about it waits on a chat. The workflow
 * keeps the file out of Git (`.git/info/exclude`): the engine touches no tracked file here.
 * @param {CiConsentDeps} deps
 */
export const createCiConsent = (deps) => Object.freeze({
  /** @returns {Promise<{ ok: boolean, reason: string }>} */
  consent: () => consent(deps),
})

/** @param {CiConsentDeps} deps */
const consent = async (deps) => {
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return { ok: false, reason: loaded.reason }
  await deps.workspace.write(LOCAL_CONFIG_FILE, withPublishSetting({ ...(loaded.local ?? {}), configurationConfirmed: true }, 'pullRequest', true))
  return { ok: true, reason: `${LOCAL_CONFIG_FILE} consents to publish on this repository, and confirms its configuration` }
}
