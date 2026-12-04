/**
 * What a project holds to run skraft in CI: the two workflow files, the same in every project,
 * and the secrets and variables they read, which are all a project chooses.
 */

/** The workflows as the plugin ships them, under its `ci/` folder, a design's then a delivery's. */
export const CI_WORKFLOW_FILES = Object.freeze(['skraft-design.yml', 'skraft-deliver.yml'])

/** Where a project holds a workflow, from the root of its working copy. @param {string} name */
export const workflowPath = (name) => `.github/workflows/${name}`

/** @typedef {{ name: string, required: boolean, purpose: string }} Setting */

/** @param {string} name @param {boolean} required @param {string} purpose @returns {Setting} */
const setting = (name, required, purpose) => Object.freeze({ name, required, purpose })

/** The repository secrets the workflows read. */
export const SECRETS = Object.freeze([
  setting('SKRAFT_JOURNAL_KEY', true, '64 hexadecimal characters (openssl rand -hex 32), one for both workflows: the journal is signed with it, so the job that resumes verifies what the pausing job wrote'),
  setting('ANTHROPIC_API_KEY', true, 'the key Claude Code runs with; not needed when SKRAFT_HOST is copilot'),
  setting('SKRAFT_FORGE_TOKEN', false, 'a token the run pushes, opens its pull request and comments with, so that its pull request starts the project\'s workflows'),
])

/** The repository variables the workflows read. */
export const VARIABLES = Object.freeze([
  setting('SKRAFT_HOST', false, 'claude (the default) or copilot: the host that conducts the agents'),
  setting('SKRAFT_PLUGIN_REF', false, 'the tag, branch or commit the plugin is taken at; main by default'),
  setting('SKRAFT_PLUGIN_REPOSITORY', false, 'the github.com repository the plugin is taken from, when it is a fork'),
])
