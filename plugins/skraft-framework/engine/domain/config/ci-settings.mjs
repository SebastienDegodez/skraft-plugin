/**
 * What a project holds to run skraft in CI: the workflow files, the same in every project, and
 * the secrets and variables they read, which are all a project chooses. Three sets: the runs (a
 * design's then a delivery's), the checks of every pull request, which call no model, and the
 * conductor, which launches the runs the cards of a board ask, with no model either.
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
export const PLUGIN_SOURCE = Object.freeze(VARIABLES.filter(({ name }) => name.startsWith('SKRAFT_PLUGIN_')))

/** The variables that set the conductor's mode, what makes an issue ready, its pause and its ceilings, each one empty for its default. */
export const MODE = 'SKRAFT_CONDUCTOR_MODE'
export const READY_BY = 'SKRAFT_CONDUCTOR_READY_BY'
export const PAUSED = 'SKRAFT_CONDUCTOR_PAUSED'
export const CEILINGS = Object.freeze({
  dailyLaunches: Object.freeze({ variable: 'SKRAFT_CONDUCTOR_DAILY_LAUNCHES', byDefault: 5 }),
  runningRuns: Object.freeze({ variable: 'SKRAFT_CONDUCTOR_RUNNING_RUNS', byDefault: 2 }),
})

/** What the conductor's workflow reads. */
const CONDUCTOR = Object.freeze({
  secrets: Object.freeze([
    setting('SKRAFT_BOARD_TOKEN', true, 'not needed when SKRAFT_CONDUCTOR_READY_BY is labels: a token that reads the boards (projects) the issues are cards of, and the repository\'s issues and pull requests: the workflow\'s own token reads no board'),
  ]),
  variables: Object.freeze([
    setting(MODE, false, 'act: the conductor launches what the cards in Ready ask; shadow, the default: it only says what it would'),
    setting(READY_BY, false, 'labels: an epic is ready once each open story under it carries skraft/ready; board, the default: a card is ready in the column Ready'),
    setting(PAUSED, false, 'true: the conductor launches nothing, and still says what it would'),
    setting(CEILINGS.dailyLaunches.variable, false, `the designs and deliveries started in a day (UTC), whoever starts them, from 1 to 100; ${CEILINGS.dailyLaunches.byDefault} by default`),
    setting(CEILINGS.runningRuns.variable, false, `the designs and deliveries going at once, from 1 to 100; ${CEILINGS.runningRuns.byDefault} by default`),
    ...PLUGIN_SOURCE,
  ]),
})

/**
 * @typedef {'runs' | 'pr-checks' | 'conductor'} WorkflowSet
 * @typedef {{ files: readonly string[], secrets: readonly Setting[], variables: readonly Setting[] }} WorkflowFiles
 *   files: as the plugin ships them, under its `ci/` folder
 */

/** @type {Readonly<Record<WorkflowSet, WorkflowFiles>>} */
export const CI_WORKFLOW_SETS = Object.freeze({
  'runs': Object.freeze({ files: Object.freeze(['skraft-design.yml', 'skraft-deliver.yml']), secrets: SECRETS, variables: VARIABLES }),
  'pr-checks': Object.freeze({ files: Object.freeze(['skraft-pr-tests.yml', 'skraft-pr-messages.yml']), secrets: Object.freeze([]), variables: PLUGIN_SOURCE }),
  'conductor': Object.freeze({ files: Object.freeze(['skraft-conductor.yml']), ...CONDUCTOR }),
})
