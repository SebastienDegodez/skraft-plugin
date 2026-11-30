import { PLUGIN } from './reply-route.mjs'

/**
 * What a project holds to run this plugin in CI (#662): the workflow file, the same in every
 * project, and the secrets and variables that file reads, which are all a project chooses.
 */

/** The workflow as the plugin ships it, under its `ci/` folder. */
export const WORKFLOW = `${PLUGIN}.yml`

/** Where a project holds it, from the root of its working copy. */
export const WORKFLOW_FILE = `.github/workflows/${WORKFLOW}`

/** @typedef {{ name: string, required: boolean, purpose: string }} Setting */

/** @param {string} name @param {boolean} required @param {string} purpose @returns {Setting} */
export const setting = (name, required, purpose) => Object.freeze({ name, required, purpose })

/** The repository secrets the workflow reads. */
export const SECRETS = Object.freeze([
  setting('SKRAFT_DELIVER_JOURNAL_KEY', true, '64 hexadecimal characters (openssl rand -hex 32): the journal is signed with it, so the job that resumes verifies what the pausing job wrote'),
  setting('ANTHROPIC_API_KEY', true, 'the key Claude Code runs with; not needed when SKRAFT_HOST is copilot'),
  setting('SKRAFT_FORGE_TOKEN', false, 'a token the run pushes, opens its pull request and comments with, so that its pull request starts the project\'s workflows'),
])

/** The repository variables that say where a workflow takes the plugin from. */
export const PLUGIN_SOURCE = Object.freeze([
  setting('SKRAFT_PLUGIN_REF', false, 'the tag, branch or commit the plugin is taken at; main by default'),
  setting('SKRAFT_PLUGIN_REPOSITORY', false, 'the github.com repository the plugin is taken from, when it is a fork'),
])

/** The repository variables the workflow reads. */
export const VARIABLES = Object.freeze([
  setting('SKRAFT_HOST', false, 'claude (the default) or copilot: the host that conducts the agents'),
  ...PLUGIN_SOURCE,
])
