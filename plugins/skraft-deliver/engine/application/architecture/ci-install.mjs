import { SECRETS, VARIABLES, WORKFLOW, WORKFLOW_FILE } from '../../domain/architecture/ci-settings.mjs'

/**
 * CI install — puts the plugin's CI workflow in a project (#662), word for word: the file is the
 * same in every project, so a project that holds another text has changed it, or holds the one
 * of another version of the plugin. Such a file is replaced only when the developer forces it.
 * A check writes nothing and says whether the project holds the plugin's file. Every outcome
 * lists the secrets and the variables the workflow reads.
 * @param {any} deps
 */
export const createCiInstall = (deps) => Object.freeze({
  /** @param {{ check?: boolean, force?: boolean }} [request] */
  install: (request = {}) => install(deps, request),
})

/** @param {boolean} ok @param {boolean} written @param {string | null} code @param {string} reason */
const told = (ok, written, code, reason) => ({ ok, file: WORKFLOW_FILE, written, code, reason, secrets: SECRETS, variables: VARIABLES })

const CURRENT = told(true, false, null, `${WORKFLOW_FILE} is the plugin's`)
const CHANGED = told(false, false, 'workflow-changed', `${WORKFLOW_FILE} differs from the plugin's: ci-install --force replaces it`)
const MISSING = told(false, false, 'workflow-missing', `${WORKFLOW_FILE} is missing: ci-install writes it`)

/** @param {any} deps @param {{ check?: boolean, force?: boolean }} request */
const install = async (deps, { check, force }) => {
  const shipped = await deps.ciWorkflows.read(WORKFLOW)
  if (shipped === null) return told(false, false, 'workflow-not-shipped', `the plugin holds no ci/${WORKFLOW}`)
  const state = stateOf(await deps.workspace.read(WORKFLOW_FILE), shipped)
  if (check === true) return checked(state)
  return state === 'missing' || (state === 'changed' && force === true) ? write(deps, shipped) : checked(state)
}

/** A checkout may have given the project's file other line endings: they change nothing. @param {string} text */
const lines = (text) => text.replaceAll('\r\n', '\n')

/** @param {string | null} held @param {string} shipped */
const stateOf = (held, shipped) => {
  if (held === null) return 'missing'
  return lines(held) === lines(shipped) ? 'current' : 'changed'
}

/** What a project that is not written to is told. @param {string} state */
const checked = (state) => ({ current: CURRENT, changed: CHANGED, missing: MISSING })[state]

/** @param {any} deps @param {string} shipped */
const write = async (deps, shipped) => {
  await deps.workspace.write(WORKFLOW_FILE, shipped)
  return told(true, true, null, `${WORKFLOW_FILE} written`)
}
