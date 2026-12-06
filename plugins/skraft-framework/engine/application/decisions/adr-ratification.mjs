import { acceptedOnMerge, acceptedOnMergeInIndex, ADR_FOLDER, ADR_INDEX, adrNumber, adrStatus, ratified, ratifiedInIndex } from '../../domain/decisions/adr.mjs'
import { engineMessage } from '../../domain/pipeline/commits.mjs'

/**
 * @typedef {{
 *   workspace: import('../ports/workspace.mjs').Workspace,
 *   sourceControl: import('../ports/source-control.mjs').SourceControl,
 * }} RatificationDeps
 */

/**
 * The ADRs of the working copy whose status is Proposed, in file order; a string says why the
 * ADR folder cannot be listed.
 * @param {Pick<RatificationDeps, 'workspace'>} deps
 * @returns {Promise<string[] | string>} paths relative to the working copy
 */
export const proposedAdrs = async ({ workspace }) => {
  const paths = await adrFiles({ workspace })
  if (typeof paths === 'string') return paths
  const texts = await Promise.all(paths.map((path) => workspace.read(path)))
  return paths.filter((_, index) => texts[index] !== null && adrStatus(/** @type {string} */ (texts[index])) === 'Proposed')
}

/**
 * The ADR files of the working copy, in file order; none without an ADR folder, and a fixed
 * string when the machine cannot list it: the error's text reaches the journal and the prompts.
 * @param {Pick<RatificationDeps, 'workspace'>} deps
 * @returns {Promise<string[] | string>} paths relative to the working copy
 */
export const adrFiles = async ({ workspace }) => {
  try {
    return adrPaths(await workspace.list(ADR_FOLDER))
  } catch {
    return `${ADR_FOLDER} cannot be listed: Git or the file system refused to read it`
  }
}

/** @param {import('../ports/workspace.mjs').WorkspaceEntry[] | null} entries */
const adrPaths = (entries) => (entries ?? [])
  .filter((entry) => entry.kind === 'file')
  .map((entry) => `${ADR_FOLDER}/${entry.name}`)
  .filter((path) => adrNumber(path) !== null)
  .sort()

/**
 * The human ratified the ADRs: each is marked Accepted, in its header and in the decisions
 * index, and the change is committed on its own, referencing the story's issue when it has one.
 * @param {RatificationDeps} deps
 * @param {{ adrs: string[], day: string, issue: number | null }} ratification day: YYYY-MM-DD
 */
export const ratify = (deps, { adrs, day, issue }) =>
  accept(deps, adrs, { adr: (text) => ratified(text, day), index: (text, number) => ratifiedInIndex(text, number, day) }, engineMessage(`docs(adr): ratify ${adrs.map(adrLabel).join(', ')}`, issue))

/**
 * A CI run's ADRs, accepted on its branch: they take effect when its pull request merges, which
 * no one ratifies before. Committed on its own, as a ratification is.
 * @param {RatificationDeps} deps @param {{ adrs: string[], issue: number | null }} acceptance
 */
export const acceptOnMerge = (deps, { adrs, issue }) =>
  accept(deps, adrs, { adr: acceptedOnMerge, index: acceptedOnMergeInIndex }, engineMessage(`docs(adr): accept on PR merge ${adrs.map(adrLabel).join(', ')}`, issue))

/** @typedef {{ adr: (text: string) => string, index: (text: string, number: number) => string }} Stamp */

/** @param {RatificationDeps} deps @param {string[]} adrs @param {Stamp} stamp @param {string} message */
const accept = async (deps, adrs, stamp, message) => {
  const changed = [...(await markAccepted(deps, adrs, stamp)), ...(await markIndex(deps, adrs, stamp))]
  return deps.sourceControl.commitFiles('.', changed, message)
}

/** @param {RatificationDeps} deps @param {string[]} adrs @param {Stamp} stamp @returns {Promise<string[]>} */
const markAccepted = async ({ workspace }, adrs, stamp) => {
  const marked = []
  for (const path of adrs) {
    const text = await workspace.read(path)
    if (text === null) continue
    await workspace.write(path, stamp.adr(text))
    marked.push(path)
  }
  return marked
}

/** @param {RatificationDeps} deps @param {string[]} adrs @param {Stamp} stamp @returns {Promise<string[]>} */
const markIndex = async ({ workspace }, adrs, stamp) => {
  const index = await workspace.read(ADR_INDEX)
  if (index === null) return []
  await workspace.write(ADR_INDEX, adrs.reduce((text, path) => stamp.index(text, /** @type {number} */ (adrNumber(path))), index))
  return [ADR_INDEX]
}

/** @param {string} path */
const adrLabel = (path) => `ADR-${String(adrNumber(path)).padStart(3, '0')}`
