import { briefFolder, briefName, citationProblem, citedPaths, identityGaps, isBriefOf, normalBody, pinnedBrief, readBrief } from '../../domain/architecture/brief.mjs'
import { regularFile } from '../shared/workspace-reading.mjs'

/**
 * @typedef {{ workspace: import('../ports/workspace.mjs').ConfigSource }} BriefDeps
 * @typedef {import('../../domain/architecture/brief.mjs').Story} Story
 * @typedef {Array<{ name?: string, root: string }> | null} Components the components the run lists, null when it lists none
 */

/**
 * Why the briefs a design pass leaves send its architect back: a story of the pass without its one
 * brief in the run's folder, a brief the engine cannot read or that designs another story than the
 * one the run read, a component the run does not list, a document or an ADR it may not cite.
 * @param {BriefDeps} deps @param {{ slug: string, stories: Story[], components?: Components, contracts?: string | null }} pass contracts: the folder of the contracts
 * @returns {Promise<string[]>}
 */
export const briefFailures = async ({ workspace }, { slug, stories, components = null, contracts = null }) => {
  const folder = briefFolder(slug)
  const names = ((await workspace.list(folder)) ?? []).map(({ name }) => name)
  const failures = []
  for (const story of stories) failures.push(...await storyFailures(workspace, story, { folder, names, components, contracts }))
  return failures
}

/** What the briefs of the run cite, those of its earlier passes included; a brief that does not read cites nothing. @param {BriefDeps} deps @param {string} slug @returns {Promise<Set<string>>} */
export const citedByRun = async ({ workspace }, slug) => {
  const cited = new Set()
  for (const { name } of (await workspace.list(briefFolder(slug))) ?? []) {
    const read = readBrief((await regularFile(workspace, `${briefFolder(slug)}/${name}`)) ?? '')
    if ('brief' in read) for (const path of citedPaths(read.brief)) cited.add(path)
  }
  return cited
}

/** @param {BriefDeps['workspace']} workspace @param {Story} story @param {{ folder: string, names: string[], components: Components, contracts: string | null }} written */
const storyFailures = async (workspace, story, { folder, names, components, contracts }) => {
  const briefs = names.filter((name) => isBriefOf(name, story.number))
  if (briefs.length !== 1) return [briefCount(story.number, { folder, briefs })]
  const path = `${folder}/${briefs[0]}`
  const read = readBrief((await regularFile(workspace, path)) ?? '')
  if ('problem' in read) return [`${path}: the brief is unreadable: ${read.problem}.`]
  const gaps = identityGaps(read.brief, story)
  if (gaps.length > 0) return [`${path}: the brief header does not match the engine's identity; copy exactly ${gaps.join(', ')}.`]
  return [...unlisted(path, read.brief.components, components), ...await citedFailures(workspace, path, { cited: citedPaths(read.brief), contracts })]
}

/**
 * The components a brief cites that the run does not list, by root or by name.
 * @param {string} path the brief @param {string[]} cited @param {Components} components
 */
const unlisted = (path, cited, components) => {
  if (components === null) return []
  const known = new Set(components.flatMap(({ name, root }) => (name === undefined ? [root] : [name, root])))
  const roots = components.map(({ root }) => `"${root}"`).join(', ')
  return cited.filter((component) => !known.has(component)).map((component) => `${path}: it cites component ${component}, which plans/components.json does not list; cite the root of one of its components: ${roots}.`)
}

/** @param {number} issue @param {{ folder: string, briefs: string[] }} found the files of the run's folder named as the story's brief */
const briefCount = (issue, { folder, briefs }) => (briefs.length === 0
  ? `Story #${issue} has no architecture brief: write it in ${folder}/, named ${briefName(issue)}.`
  : `Story #${issue} has ${briefs.length} architecture briefs in ${folder}/ (${[...briefs].sort().join(', ')}): keep one.`)

/** @param {BriefDeps['workspace']} workspace @param {string} path the brief @param {{ cited: string[], contracts: string | null }} brief */
const citedFailures = async (workspace, path, { cited, contracts }) => {
  const failures = []
  for (const document of cited) {
    const problem = citationProblem(document, await regularFile(workspace, document), contracts)
    if (problem !== null) failures.push(`${path}: ${problem}.`)
  }
  return failures
}

/**
 * Pins, in the brief of each story a design run designed, the documents it cites, by the SHA-256
 * of their text in the working copy: the briefs that pin something. A brief that cites no
 * document has nothing to pin and stays as its architect left it, as does one that does not read.
 * @param {BriefDeps & { hasher: import('../ports/hasher.mjs').Hasher }} deps
 * @param {{ slug: string, stories: Array<{ number: number }> }} run every story the run designed
 * @returns {Promise<string[]>}
 */
export const pinBriefs = async (deps, { slug, stories }) => {
  const folder = briefFolder(slug)
  const names = ((await deps.workspace.list(folder)) ?? []).map(({ name }) => name)
  const pinned = []
  for (const path of stories.flatMap(({ number }) => names.filter((name) => isBriefOf(name, number))).map((name) => `${folder}/${name}`)) {
    if (await pinBrief(deps, path)) pinned.push(path)
  }
  return pinned
}

/** @param {Parameters<typeof pinBriefs>[0]} deps @param {string} path @returns {Promise<boolean>} whether the brief pins something */
const pinBrief = async (deps, path) => {
  const source = (await regularFile(deps.workspace, path)) ?? ''
  const read = readBrief(source)
  if ('problem' in read || read.brief.documents.length === 0) return false
  await deps.workspace.write(path, pinnedBrief(source, read.brief, await pinsOf(deps, read.brief.documents)))
  return true
}

/** @param {Parameters<typeof pinBriefs>[0]} deps @param {string[]} documents @returns {Promise<import('../../domain/architecture/brief.mjs').Pins>} */
const pinsOf = async ({ workspace, hasher }, documents) => {
  const pins = /** @type {import('../../domain/architecture/brief.mjs').Pins} */ ({})
  for (const document of documents) pins[document] = await hasher.sha256(normalBody((await regularFile(workspace, document)) ?? ''))
  return pins
}
