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
  install: (request = {}) => installWorkflow(deps, OWN, request),
})

/**
 * @typedef {import('../../domain/architecture/ci-settings.mjs').Setting} Setting
 * @typedef {{ workflow: string, file: string, command: string, secrets: readonly Setting[], variables: readonly Setting[] }} Shipped
 *   a workflow the plugin ships under `ci/`, where a project holds it, the command that writes
 *   it there, and what it reads
 */

/** @type {Shipped} */
const OWN = Object.freeze({ workflow: WORKFLOW, file: WORKFLOW_FILE, command: 'ci-install', secrets: SECRETS, variables: VARIABLES })

/** @param {Shipped} shipped @param {boolean} ok @param {boolean} written @param {string | null} code @param {string} reason */
const told = ({ file, secrets, variables }, ok, written, code, reason) => ({ ok, file, written, code, reason, secrets, variables })

/** What a project that is not written to is told, by the state of its file. */
const CHECKED = Object.freeze({
  /** @param {Shipped} shipped */
  current: (shipped) => told(shipped, true, false, null, `${shipped.file} is the plugin's`),
  /** @param {Shipped} shipped */
  changed: (shipped) => told(shipped, false, false, 'workflow-changed', `${shipped.file} differs from the plugin's: ${shipped.command} --force replaces it`),
  /** @param {Shipped} shipped */
  missing: (shipped) => told(shipped, false, false, 'workflow-missing', `${shipped.file} is missing: ${shipped.command} writes it`),
})

/**
 * One shipped workflow, put in the project or checked there.
 * @param {any} deps @param {Shipped} shipped @param {{ check?: boolean, force?: boolean }} request
 */
export const installWorkflow = async (deps, shipped, { check, force }) => {
  const text = await deps.ciWorkflows.read(shipped.workflow)
  if (text === null) return told(shipped, false, false, 'workflow-not-shipped', `the plugin holds no ci/${shipped.workflow}`)
  const state = stateOf(await deps.workspace.read(shipped.file), text)
  if (check === true) return CHECKED[state](shipped)
  return state === 'missing' || (state === 'changed' && force === true) ? write(deps, shipped, text) : CHECKED[state](shipped)
}

/** A checkout may have given the project's file other line endings: they change nothing. @param {string} text */
const lines = (text) => text.replaceAll('\r\n', '\n')

/** @param {string | null} held @param {string} shipped @returns {'missing' | 'current' | 'changed'} */
const stateOf = (held, shipped) => {
  if (held === null) return 'missing'
  return lines(held) === lines(shipped) ? 'current' : 'changed'
}

/** @param {any} deps @param {Shipped} shipped @param {string} text */
const write = async (deps, shipped, text) => {
  await deps.workspace.write(shipped.file, text)
  return told(shipped, true, true, null, `${shipped.file} written`)
}
