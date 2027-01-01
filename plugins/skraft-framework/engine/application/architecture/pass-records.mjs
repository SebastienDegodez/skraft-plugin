import { BLOCKED_FILE, BLOCKED_PROBLEM, blockedStories } from '../../domain/architecture/blocked-stories.mjs'
import { contractProblem, isContract, uncitedContract } from '../../domain/architecture/contracts-location.mjs'
import { isShared, laidOut, layoutProblem, sharedProblems } from '../../domain/architecture/layout.mjs'
import { OPEN_QUESTIONS_FILE, questionsProblems } from '../../domain/architecture/open-questions.mjs'
import { regularFile, textsOf } from '../shared/workspace-reading.mjs'
import { COMPONENTS_FILE } from './design-components.mjs'
import { briefFailures, citedByRun } from './story-briefs.mjs'

/**
 * @typedef {{
 *   files: import('../ports/tracking-files.mjs').TrackingFiles,
 *   workspace: import('../ports/workspace.mjs').ConfigSource,
 *   sourceControl: import('../ports/source-control.mjs').SourceControl,
 * }} PassDeps
 * @typedef {ReadonlyArray<{ repository: string, sha: string }>} Bases
 */

/**
 * Why what a pass of a design run leaves sends its architect back: an architecture document the
 * run created out of its bounded context, a list of the stories it cannot design that does not
 * read, a story of the pass it lists nowhere without its brief, a contract no brief cites, open questions that do not read, a
 * shared document that names a story or a context map without its glossary.
 * @param {PassDeps} deps
 * @param {{ slug: string, base: Bases, changed: string[], pass: import('../../domain/architecture/passes.mjs').DesignPass }} left
 *   changed: the working-copy paths the run changed since its base
 * @returns {Promise<string[]>}
 */
export const passFailures = async (deps, { slug, base, changed, pass }) => [
  ...await layoutFailures(deps, base, changed.filter((path) => !laidOut(path))),
  ...await storyFailures(deps, slug, pass),
  ...await contractFailures(deps, slug, changed.filter((path) => isContract(path) && contractProblem(path, pass.contracts) === null)),
  ...questionsProblems(await deps.files.read(slug, OPEN_QUESTIONS_FILE), pass.stories.map(({ number }) => number)),
  ...await sharedFailures(deps, changed.filter(isShared)),
]

/** What each story of the pass is owed: its brief, unless the architect lists it as one it cannot design. @param {PassDeps} deps @param {string} slug @param {import('../../domain/architecture/passes.mjs').DesignPass} pass */
const storyFailures = async (deps, slug, { stories, contracts }) => {
  const blocked = blockedStories(await deps.files.read(slug, BLOCKED_FILE), stories.map(({ number }) => number))
  const components = await componentsOf(deps.files, slug)
  if (blocked === null) return [BLOCKED_PROBLEM, ...await briefFailures(deps, { slug, stories, components, contracts })]
  return briefFailures(deps, { slug, stories: stories.filter(({ number }) => !blocked.some(({ issue }) => issue === number)), components, contracts })
}

/** The contracts the run wrote or changed that none of its briefs cites. @param {PassDeps} deps @param {string} slug @param {string[]} contracts */
const contractFailures = async (deps, slug, contracts) => {
  const cited = contracts.length === 0 ? new Set() : await citedByRun(deps, slug)
  const held = await textsOf(contracts.filter((path) => !cited.has(path)), (path) => regularFile(deps.workspace, path))
  return held.filter(({ text }) => text !== null).map(({ path }) => uncitedContract(path))
}

/** The components the run lists, which a brief may cite; null when it lists none it can read. @param {PassDeps['files']} files @param {string} slug */
const componentsOf = async (files, slug) => {
  const text = await files.read(slug, COMPONENTS_FILE)
  try { return text === null ? null : /** @type {Array<{ name?: string, root: string }>} */ (JSON.parse(text)) } catch { return null }
}

/** The documents out of the layout that the run created: one its own repository held at its base keeps its path. @param {PassDeps} deps @param {Bases} base @param {string[]} paths */
const layoutFailures = async ({ sourceControl }, base, paths) => {
  const own = base.find(({ repository }) => repository === '.')
  const failures = []
  for (const path of paths) {
    const kept = own !== undefined && await sourceControl.existsAt('.', own.sha, path)
    if (!kept) failures.push(layoutProblem(path))
  }
  return failures
}

/** @param {PassDeps} deps @param {string[]} paths the shared documents the run changed */
const sharedFailures = async ({ workspace }, paths) => (await textsOf(paths, (path) => regularFile(workspace, path)))
  .flatMap(({ path, text }) => sharedProblems(path, text ?? ''))
