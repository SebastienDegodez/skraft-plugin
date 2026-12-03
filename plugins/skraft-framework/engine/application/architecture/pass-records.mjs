import { isShared, laidOut, layoutProblem, sharedProblems } from '../../domain/architecture/layout.mjs'
import { regularFile, textsOf } from '../shared/workspace-reading.mjs'
import { briefFailures } from './story-briefs.mjs'

/**
 * @typedef {{
 *   workspace: import('../ports/workspace.mjs').ConfigSource,
 *   sourceControl: import('../ports/source-control.mjs').SourceControl,
 * }} PassDeps
 * @typedef {ReadonlyArray<{ repository: string, sha: string }>} Bases
 */

/**
 * Why what a pass of a design run leaves sends its architect back: an architecture document the
 * run created out of its bounded context, a story of the pass without its brief, a shared document
 * that names a story or a context map without its glossary.
 * @param {PassDeps} deps
 * @param {{ slug: string, base: Bases, changed: string[], pass: import('../../domain/architecture/passes.mjs').DesignPass }} left
 *   changed: the working-copy paths the run changed since its base
 * @returns {Promise<string[]>}
 */
export const passFailures = async (deps, { slug, base, changed, pass }) => [
  ...await layoutFailures(deps, base, changed.filter((path) => !laidOut(path))),
  ...await briefFailures(deps, { slug, stories: pass.stories }),
  ...await sharedFailures(deps, changed.filter(isShared)),
]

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
