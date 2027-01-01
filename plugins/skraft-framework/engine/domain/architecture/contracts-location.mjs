import { joinRelative, normalizeRelative, pathUnder } from '../config/relative-path.mjs'

/**
 * Where a project keeps the contracts between its components (OpenAPI, AsyncAPI, Arazzo): one
 * line of its AGENTS.md, `Contracts: <folder>`, a folder relative to the working copy. A project
 * that names none is asked once, and the answer is kept on that line; a project of a single
 * component is not asked, and keeps them beside the architecture.
 *
 * @typedef {{ ok: true, answer: string, reason: string | null } | { ok: false, reason: string }} LocationReading
 */

/** The document of a project that says where its contracts live. */
export const RULES_FILE = 'AGENTS.md'

/** The answer that keeps the contracts beside the architecture, and the folder it names. */
export const BESIDE = 'BESIDE'
const BESIDE_ARCHITECTURE = 'docs/contracts/'

export const SINGLE_COMPONENT = 'the working copy holds a single component: its contracts live beside the architecture'
export const NAMED = `${RULES_FILE} says where the contracts live`
export const STOPPED_AT_CONTRACTS = 'A person stopped the design at the place of its contracts.'

export const LOCATION_TEXT = [
  `${RULES_FILE} does not say where the contracts between the components live (OpenAPI, AsyncAPI, Arazzo).`,
  `${BESIDE} keeps them in ${BESIDE_ARCHITECTURE}, beside docs/architecture/; a folder relative to the working copy, such as ../shop-contracts, names another place, a repository of their own cloned beside this one included; STOP ends this run.`,
  `The answer is kept in ${RULES_FILE}, and no later run asks again.`,
].join('\n')

/** The line that names the folder: `Contracts: docs/contracts/`, as a list item, in bold or as code too. */
const LINE = /^[ \t]*(?:[-*][ \t]+)?(?:\*\*)?contracts(?:\*\*)?[ \t]*:(?:\*\*)?[ \t]*(\S.*?)[ \t]*$/im
const FOLDER = /^[\w.-]+(?:\/[\w.-]+)*\/?$/
/** The folders of Git and of the runs, which hold no document of the project. */
const RESERVED = ['.git', '.copilot-tracking']

/** @param {string} folder */
const named = (folder) => normalizeRelative(folder).split('/').some((part) => part !== '.' && part !== '..')
/** @param {string} folder */
const reserved = (folder) => RESERVED.some((root) => pathUnder(folder, root) !== null)

/**
 * A folder as a person or AGENTS.md names it, ending with `/`; null for what is no folder
 * relative to the working copy a contract may live in: an address, an absolute path, a sentence.
 * @param {string} text
 */
const folderOf = (text) => {
  const folder = text.trim().replace(/^`(.*)`$/, '$1')
  return FOLDER.test(folder) && named(folder) && !reserved(folder) ? `${joinRelative(folder)}/` : null
}

/** The folder of the contracts AGENTS.md names; null when it names none a run may use. @param {string | null} rules the text of AGENTS.md */
export const contractsFolder = (rules) => {
  const [, folder] = LINE.exec(rules ?? '') ?? []
  return folder === undefined ? null : folderOf(folder)
}

/** AGENTS.md naming that folder: its line rewritten in place, else added at its end. @param {string | null} rules @param {string} folder */
export const withContractsFolder = (rules, folder) => {
  const line = `Contracts: ${folder}`
  if (rules === null || rules.trim() === '') return `${line}\n`
  return LINE.test(rules) ? rules.replace(LINE, () => line) : `${rules.replace(/\s*$/, '\n')}\n${line}\n`
}

/** The folder an answer to the question names. @param {string} answer BESIDE, or the folder a person named */
export const answeredFolder = (answer) => (answer === BESIDE ? BESIDE_ARCHITECTURE : answer)

/**
 * A person's answer: one of the options, in any case, or a folder.
 * @param {{ options: readonly string[] }} question @param {unknown} answer @returns {LocationReading}
 */
export const readLocation = ({ options }, answer) => {
  const given = typeof answer === 'string' ? answer.trim() : ''
  const chosen = options.includes(given.toUpperCase()) ? given.toUpperCase() : folderOf(given)
  if (chosen === null) return { ok: false, reason: `the answer must be ${options.join(', ')}, or a folder relative to the working copy, such as docs/contracts or ../shop-contracts` }
  return { ok: true, answer: chosen, reason: null }
}

/** The question that settles the folder. */
const QUESTION = 'contracts-location'

/**
 * The folder of the contracts the run settled before its first agent, kept by its journal: an
 * AGENTS.md an agent changes since widens nothing. Null for a run that never asked.
 * @param {import('../journal/run-state.mjs').RunEvent[]} events @returns {string | null}
 */
export const settledFolder = (events) => {
  const node = events.find((event) => event.type === 'step.started' && event.question === QUESTION)?.step
  const settled = events.findLast((event) => event.type === 'step.recorded' && event.step === node && typeof event.answer === 'string')
  return node === undefined || settled === undefined ? null : answeredFolder(settled.answer)
}

/** The folder a run may write contracts in: null for none, and for one out of the working copy, which no commit of the run reaches. @param {string | null} folder */
export const writableFolder = (folder) => (folder === null || folder.startsWith('../') ? null : folder)

/** A contract as its format names it: OpenAPI, AsyncAPI and Arazzo are YAML or JSON. @param {string} path */
export const isContract = (path) => /\.(?:ya?ml|json)$/.test(path)

/** Why a brief may not cite a contract, null when it may or when the path is none: it lives with the others. @param {string} path @param {string | null} folder */
export const contractProblem = (path, folder) => {
  if (!isContract(path) || (folder !== null && pathUnder(path, folder) !== null)) return null
  return folder === null ? 'a contract, while this run settled no folder for them' : `a contract out of ${folder}, where the contracts live`
}

/** Why a contract the run changed and no brief cites is refused: nothing pins it, and no delivery reads it. @param {string} path */
export const uncitedContract = (path) => `${path}: no brief of this run cites this contract; list it in the documents of the brief of each story that relies on it, or undo the change.`

/** The folder AGENTS.md names, else the one beside the architecture. @param {string | null} rules */
export const projectFolder = (rules) => contractsFolder(rules) ?? BESIDE_ARCHITECTURE

/** The subject of the commit that keeps the answer. @param {string} slug */
export const locationSubject = (slug) => `docs(${slug}): record where the contracts live`
