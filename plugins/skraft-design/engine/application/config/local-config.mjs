import { LOCAL_CONFIG_FILE, REPL_PACKAGES, withPublishSetting } from '../../domain/config/skraft-config.mjs'
import { ignoring } from '../../domain/config/git-ignore.mjs'

const GIT_IGNORE = '.gitignore'

/**
 * Lists the developer's own layer, skraft-config.local.json, in the working copy's `.gitignore`,
 * once: it is never committed.
 * @param {Pick<import('../ports/workspace.mjs').Workspace, 'read' | 'write'>} workspace
 */
export const ignoreLocalConfig = async (workspace) => {
  const text = ignoring(await workspace.read(GIT_IGNORE), LOCAL_CONFIG_FILE)
  if (text !== null) await workspace.write(GIT_IGNORE, text)
}

/** The consents a setup may be handed, in the order they are kept. */
const SETUP_CONSENTS = /** @type {const} */ (['pullRequest', 'visuals'])

/**
 * Keeps the publication consents a setup was answered in the developer's own layer beside the
 * team's file, each with the version of its question, and lists that file in `.gitignore`: a
 * developer's host and a CI job keep theirs the same way. Nothing is written when none is answered.
 * @param {Pick<import('../ports/workspace.mjs').Workspace, 'read' | 'write'>} workspace
 * @param {Partial<Record<'pullRequest' | 'visuals', boolean>>} answers
 */
export const keepConsents = async (workspace, answers) => {
  const keys = SETUP_CONSENTS.filter((key) => answers[key] !== undefined)
  if (keys.length === 0) return
  const kept = keys.reduce((text, key) => withPublishSetting(JSON.parse(text), key, /** @type {boolean} */ (answers[key])), (await workspace.read(LOCAL_CONFIG_FILE)) ?? '{}')
  await workspace.write(LOCAL_CONFIG_FILE, kept)
  await ignoreLocalConfig(workspace)
}

/**
 * Lists the packages the developer installs for the project's REPL library, `.repl/node_modules/`,
 * in the working copy's `.gitignore`, once: `.repl/package.json` and its lockfile are committed,
 * the installed packages never.
 * @param {Pick<import('../ports/workspace.mjs').Workspace, 'read' | 'write'>} workspace
 */
export const ignoreReplPackages = async (workspace) => {
  const text = ignoring(await workspace.read(GIT_IGNORE), '.repl/node_modules/', REPL_PACKAGES)
  if (text !== null) await workspace.write(GIT_IGNORE, text)
}
