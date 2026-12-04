/**
 * What a project holds to run skraft in CI: the workflow files, the same in every project, and
 * the secrets and variables they read, which are all a project chooses. Two sets: the runs (a
 * design's then a delivery's) and the checks of every pull request, which call no model.
 */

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

/** The variables that say where the plugin is taken from. */
const PLUGIN_SOURCE = Object.freeze(VARIABLES.filter(({ name }) => name.startsWith('SKRAFT_PLUGIN_')))

/**
 * @typedef {'runs' | 'pr-checks'} WorkflowSet
 * @typedef {{ files: readonly string[], secrets: readonly Setting[], variables: readonly Setting[] }} WorkflowFiles
 *   files: as the plugin ships them, under its `ci/` folder
 */

/** @type {Readonly<Record<WorkflowSet, WorkflowFiles>>} */
export const CI_WORKFLOW_SETS = Object.freeze({
  'runs': Object.freeze({ files: Object.freeze(['skraft-design.yml', 'skraft-deliver.yml']), secrets: SECRETS, variables: VARIABLES }),
  'pr-checks': Object.freeze({ files: Object.freeze(['skraft-pr-tests.yml', 'skraft-pr-messages.yml']), secrets: Object.freeze([]), variables: PLUGIN_SOURCE }),
})
