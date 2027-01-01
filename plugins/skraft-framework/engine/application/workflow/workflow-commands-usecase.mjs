import { CONFIG_FILE, LOCAL_CONFIG_FILE, readConfig } from '../../domain/config/skraft-config.mjs'
import { DELIVERY, DESIGN } from '../../domain/pipeline/run-kind.mjs'
import { diffWorkflows, stampVersion } from '../../domain/workflow/workflow.mjs'
import { BUILT_IN, loadWorkflow, readWorkflows, WORKFLOW_FILE } from './load-workflow.mjs'
import { ejectedPath } from './called-workflows.mjs'
import { maskedFamilies } from './masked-families.mjs'
import { FIX, following, followingFix, OWN_WORKFLOW } from './run-workflow.mjs'

/**
 * @typedef {Omit<import('./load-workflow.mjs').WorkflowDeps, 'workspace'> & { workspace: import('../ports/workspace.mjs').Workspace }} WorkflowCommandDeps
 * @typedef {{ ok: boolean, path: string, reason: string }} EjectOutcome
 * @typedef {{ ok: boolean, name: string, errors: string[], warnings: string[], reason: string }} CheckOutcome
 *   warnings: the families the workflow names that an agent rule of skraft-config.json or
 *   skraft-config.local.json masks.
 * @typedef {{ ok: boolean, name: string, changes: string[], reason: string }} DiffOutcome
 * @typedef {import('../../domain/workflow/workflow.mjs').Workflow} Workflow
 * @typedef {{ workflow?: 'design' | 'delivery' }} Designation design, delivery: the workflow a run of that kind follows, else the pipeline
 * @typedef {{ workflow?: 'design' | 'delivery' | 'fix' }} Checked fix: the fix workflow
 */

export { WORKFLOW_FILE }

/** The plugin's review workflow, which `skraft workflow eject review` copies. */
export const REVIEW = 'review'

/** What each workflow copied alone is, and who runs its copy. @type {Map<string | undefined, string>} */
const COPIED_ALONE = new Map([
  [REVIEW, `${REVIEW}; every call to ${REVIEW} runs it`],
  [DESIGN, `${DESIGN}; a design run follows it`],
  [DELIVERY, `${DELIVERY}; a delivery run follows it`],
])

/**
 * The `skraft workflow` commands: copy a plugin workflow into the repository, check the workflow
 * a run would follow, compare the repository's with the plugin's.
 * @param {WorkflowCommandDeps} deps
 */
export const createWorkflowCommands = (deps) => Object.freeze({
  /**
   * @param {{ pluginVersion: string, workflow?: 'review' | 'design' | 'delivery' }} request review,
   *   design, delivery: copy that workflow alone, review.skraft.dot, design.skraft.dot or delivery.skraft.dot
   * @returns {Promise<EjectOutcome>}
   */
  eject: (request) => (COPIED_ALONE.has(request.workflow) ? ejectAlone(deps, request) : ejectWorkflow(deps, request)),
  /** @param {Checked} [request] @returns {Promise<CheckOutcome>} */
  check: ({ workflow } = {}) => checkWorkflow(workflow === FIX ? followingFix(deps) : designated(deps, { workflow })),
  /** @param {{ pluginVersion: string } & Designation} request @returns {Promise<DiffOutcome>} */
  diff: (request) => diffWorkflow(designated(deps, request), request),
})

/** What reads the designated workflow. @param {WorkflowCommandDeps} deps @param {Designation} request @returns {WorkflowCommandDeps} */
const designated = (deps, { workflow }) => (workflow !== undefined && OWN_WORKFLOW.includes(workflow) ? following(deps, workflow) : deps)

/** @param {WorkflowCommandDeps} deps @param {{ pluginVersion: string }} request @returns {Promise<EjectOutcome>} */
const ejectWorkflow = async (deps, { pluginVersion }) => ejectCopy(deps, WORKFLOW_FILE, {
  text: await deps.workflowSource.builtIn(), pluginVersion, follows: 'pipeline; the run follows it',
})

/** @param {WorkflowCommandDeps} deps @param {{ pluginVersion: string, workflow?: string }} request @returns {Promise<EjectOutcome>} */
const ejectAlone = async (deps, { pluginVersion, workflow }) => ejectCopy(deps, ejectedPath(/** @type {string} */ (workflow)), {
  text: /** @type {string} */ (await deps.workflowSource.called(/** @type {string} */ (workflow))),
  pluginVersion,
  follows: /** @type {string} */ (COPIED_ALONE.get(workflow)),
})

/**
 * The plugin's workflow, stamped, at its path in `.skraft/`; never over a copy already there.
 * @param {WorkflowCommandDeps} deps @param {string} path
 * @param {{ text: string, pluginVersion: string, follows: string }} copy follows: what the copy is and who runs it
 * @returns {Promise<EjectOutcome>}
 */
const ejectCopy = async (deps, path, { text, pluginVersion, follows }) => {
  if ((await deps.workspace.read(path)) !== null) return { ok: false, path, reason: `${path} already exists; edit it, or remove it` }
  await deps.workspace.write(path, stampVersion(text, pluginVersion))
  return { ok: true, path, reason: `${path} holds the skraft ${pluginVersion} ${follows}` }
}

/** @param {WorkflowCommandDeps} deps @returns {Promise<CheckOutcome>} */
const checkWorkflow = async (deps) => {
  const reading = readConfig(await deps.workspace.read(CONFIG_FILE), await deps.workspace.read(LOCAL_CONFIG_FILE))
  if (!reading.ok) return { ok: false, name: CONFIG_FILE, errors: reading.errors, warnings: [], reason: invalidConfig(reading.errors) }
  const loaded = await loadWorkflow(deps, {})
  if (!loaded.ok) return { ok: false, name: loaded.name, errors: loaded.errors, warnings: [], reason: loaded.reason }
  const warnings = maskedFamilies(reading.config, loaded.workflow)
  const names = [loaded.name, ...ownCalled(loaded.workflow).map(([, { path }]) => path)]
  return { ok: true, name: loaded.name, errors: [], warnings, reason: `${names.join(' and ')} ${names.length > 1 ? 'are' : 'is'} valid: phases ${loaded.workflow.phases.join(', ')}` }
}

/**
 * The workflows of the working copy the workflow calls, by file.
 * @param {Workflow} workflow @returns {Array<[string, { path: string, workflow: Workflow }]>}
 */
const ownCalled = (workflow) => /** @type {Array<[string, { path: string, workflow: Workflow }]>} */ (Object.entries(workflow.called).filter(([, { path }]) => path !== null))

/** @param {WorkflowCommandDeps} deps @param {{ pluginVersion: string }} request @returns {Promise<DiffOutcome>} */
const diffWorkflow = async (deps, { pluginVersion }) => {
  const { name, builtIn, read } = await readWorkflows(deps)
  if (!read.ok) return { ok: false, name, changes: [], reason: `${name} is invalid: ${read.errors.join('; ')}` }
  const called = ownCalled(read.workflow).map(([file, own]) => calledDiff(builtIn.called[file]?.workflow, own, pluginVersion))
  const ejected = name !== BUILT_IN
  if (!ejected && called.length === 0) return { ok: false, name, changes: [], reason: nothingEjected(deps) }
  const own = ejected ? [fileDiff(name, diffWorkflows(builtIn, read.workflow), read.workflow.skraftVersion, pluginVersion)] : []
  return outcomeOf(name, [...own, ...called])
}

const NOTHING_EJECTED = `the working copy has neither ${WORKFLOW_FILE} nor ${ejectedPath(REVIEW)}; the plugin's run as shipped (skraft workflow eject [review] copies them)`
/** What a run of that kind follows when the working copy holds no copy of its workflow. @param {string} kind */
const notEjected = (kind) => `the working copy has no ${ejectedPath(kind)}; a ${kind} run follows the plugin's as shipped (skraft workflow eject ${kind} copies it)`

/** @param {WorkflowCommandDeps} deps */
const nothingEjected = (deps) => (OWN_WORKFLOW.includes(/** @type {any} */ (deps.workflowSource.name)) ? notEjected(deps.workflowSource.name) : NOTHING_EJECTED)

/** @typedef {{ changes: string[], reason: string }} FileDiff */

/** @param {string} name @param {FileDiff[]} diffs @returns {DiffOutcome} */
const outcomeOf = (name, diffs) => ({ ok: true, name, changes: diffs.flatMap(({ changes }) => changes), reason: diffs.map(({ reason }) => reason).join('; ') })

/**
 * A called workflow of the working copy against the plugin's of the same file, each change
 * prefixed with its path.
 * @param {Workflow | undefined} shipped @param {{ path: string, workflow: Workflow }} own @param {string} pluginVersion
 * @returns {FileDiff}
 */
const calledDiff = (shipped, { path, workflow }, pluginVersion) => {
  if (shipped === undefined) return { changes: [`+ workflow ${path}`], reason: `${path}: no workflow of the plugin to compare with` }
  const { changes, reason } = fileDiff(path, diffWorkflows(shipped, workflow), workflow.skraftVersion, pluginVersion)
  return { changes: changes.map((change) => `${path}: ${change}`), reason }
}

/**
 * @param {string} name @param {string[]} changes the repository file's changes to the plugin's
 * @param {string | null} from the skraft_version it carries @param {string} pluginVersion
 * @returns {FileDiff}
 */
const fileDiff = (name, changes, from, pluginVersion) => {
  const counted = `${changes.length} changes from the skraft ${pluginVersion} workflow`
  if (from === pluginVersion) return { changes, reason: `${name}: ${counted}` }
  return {
    changes: [`skraft_version ${from ?? 'none'} → ${pluginVersion}`, ...changes],
    reason: `${name} carries skraft_version ${from ?? 'none'}, this plugin is ${pluginVersion}; ${counted}`,
  }
}

/** @param {string[]} errors */
const invalidConfig = (errors) => `${CONFIG_FILE} is invalid: ${errors.join('; ')}`
