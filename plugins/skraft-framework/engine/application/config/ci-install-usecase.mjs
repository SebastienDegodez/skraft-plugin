import { CI_WORKFLOW_SETS, workflowPath } from '../../domain/config/ci-settings.mjs'

/**
 * @typedef {{ workspace: import('../ports/workspace.mjs').Workspace, ciWorkflows: import('../ports/ci-workflows.mjs').CiWorkflows }} CiInstallDeps
 * @typedef {'written' | 'kept' | 'changed' | 'missing'} FileState
 *   written: the plugin's file is now in the project; kept: the project held it already, line
 *   endings aside; changed: the project holds another text, left as it is; missing: a check found none.
 * @typedef {{ ok: boolean, code: string | null, reason: string, files: Array<{ file: string, state: FileState }>, secrets: readonly import('../../domain/config/ci-settings.mjs').Setting[], variables: readonly import('../../domain/config/ci-settings.mjs').Setting[] }} CiInstallOutcome
 */

/**
 * CI install — puts a set of the plugin's CI workflows in a project, word for word (the runs by
 * default, or the checks of every pull request): a file is the
 * same in every project, so a project that holds another text has changed it, or holds the one
 * of another version of the plugin, and it is replaced only when the developer forces it. A check
 * writes nothing. Every outcome lists the secrets and the variables the workflows read.
 * @param {CiInstallDeps} deps
 */
export const createCiInstall = (deps) => Object.freeze({
  /** @param {{ check?: boolean, force?: boolean, set?: import('../../domain/config/ci-settings.mjs').WorkflowSet }} [request] @returns {Promise<CiInstallOutcome>} */
  install: (request = {}) => install(deps, request),
})

/** @param {CiInstallDeps} deps @param {{ check?: boolean, force?: boolean, set?: import('../../domain/config/ci-settings.mjs').WorkflowSet }} request @returns {Promise<CiInstallOutcome>} */
const install = async (deps, request) => {
  const set = CI_WORKFLOW_SETS[request.set ?? 'runs']
  const files = []
  for (const name of set.files) {
    const shipped = await deps.ciWorkflows.read(name)
    if (shipped === null) return told(set, false, 'no-workflow', [], 'the plugin ships no CI workflow: nothing is installed')
    files.push({ file: workflowPath(name), state: await placed(deps.workspace, { name, shipped }, request) })
  }
  return verdict(set, files, request.set === undefined || request.set === 'runs' ? '' : ` ${request.set}`)
}

/** @param {string} text */
const normal = (text) => text.replaceAll('\r\n', '\n')

/** @param {import('../ports/workspace.mjs').Workspace} workspace @param {{ name: string, shipped: string }} workflow @param {{ check?: boolean, force?: boolean }} request @returns {Promise<FileState>} */
const placed = async (workspace, { name, shipped }, request) => {
  const held = await workspace.read(workflowPath(name))
  const state = stateOf(held, shipped, request)
  if (state === 'written') await workspace.write(workflowPath(name), shipped)
  return state
}

/** What becomes of a project's file. @param {string | null} held @param {string} shipped @param {{ check?: boolean, force?: boolean }} request @returns {FileState} */
const stateOf = (held, shipped, { check, force }) => {
  if (held === null) return check === true ? 'missing' : 'written'
  if (normal(held) === normal(shipped)) return 'kept'
  return check !== true && force === true ? 'written' : 'changed'
}

/**
 * @param {import('../../domain/config/ci-settings.mjs').WorkflowFiles} set @param {Array<{ file: string, state: FileState }>} files
 * @param {string} named the set as the command names it, after `ci install`
 * @returns {CiInstallOutcome}
 */
const verdict = (set, files, named) => {
  if (files.some(({ state }) => state === 'missing')) return told(set, false, 'workflow-missing', files, `a skraft CI workflow is missing: run skraft ci install${named}`)
  if (files.some(({ state }) => state === 'changed')) return told(set, false, 'workflow-changed', files, `a skraft CI workflow is not the plugin's: it is left as it is; skraft ci install${named} --force replaces it`)
  return told(set, true, null, files, 'the project holds the plugin\'s CI workflows; set the secrets and the variables they read')
}

/**
 * @param {import('../../domain/config/ci-settings.mjs').WorkflowFiles} set @param {boolean} ok @param {string | null} code
 * @param {Array<{ file: string, state: FileState }>} files @param {string} reason @returns {CiInstallOutcome}
 */
const told = ({ secrets, variables }, ok, code, files, reason) => ({ ok, code, reason, files, secrets, variables })
