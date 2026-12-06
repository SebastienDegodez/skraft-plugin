import { LIGHT_DESIGN_FILE } from '../../domain/architecture/light-design.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { engineMessage, issueOf } from '../../domain/pipeline/commits.mjs'
import { proposedAdrs } from '../decisions/adr-ratification.mjs'
import { changedSinceBase } from '../pipeline/design-records.mjs'
import { commitRefusal } from '../pipeline/refused-commits.mjs'
import { regularFile } from '../shared/workspace-reading.mjs'

/**
 * What a delivery's light design left in the working copy: its plan, the files it changed and the
 * ADRs it wrote, and their removal once a brief a design run merged replaces them.
 *
 * @typedef {import('../../domain/architecture/light-design.mjs').LightPlan} LightPlan
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {ReadonlyArray<{ repository: string, sha: string }>} Base
 */

/** The plan of the run's light design; null when the run wrote none. @param {Context['deps']['files']} files @param {string} slug @returns {Promise<LightPlan | null>} */
export const planOf = async (files, slug) => {
  const text = await files.read(slug, LIGHT_DESIGN_FILE)
  return text === null ? null : JSON.parse(text)
}

/**
 * What the light design wrote: the files the run changed, and among them the ADRs of the working
 * copy still Proposed; a string says why the machine cannot tell.
 * @param {any} deps @param {Base} base @returns {Promise<{ changed: string[], adrs: string[] } | string>}
 */
export const writtenBy = async (deps, base) => {
  const changed = await changedSinceBase(deps, base)
  if (typeof changed === 'string') return changed
  const proposed = await proposedAdrs(deps)
  return typeof proposed === 'string' ? proposed : { changed, adrs: proposed.filter((path) => changed.includes(path)) }
}

/** The ADRs the light design wrote; a string says why the machine cannot tell. @param {any} deps @param {Base} base */
export const writtenAdrs = async (deps, base) => {
  const written = await writtenBy(deps, base)
  return typeof written === 'string' ? written : written.adrs
}

/** What the commit of the removal says. @param {string} slug */
const dropSubject = (slug) => `docs(${slug}): drop the light design the merged brief replaces`

/**
 * The light brief and the ADRs no person ratified, removed from the branch in one engine commit
 * once the delivery binds a brief a design run merged: that brief replaces them. A run with no
 * light design, or a branch that holds none of them, is left as it is.
 * @param {Pick<Context, 'deps' | 'slug' | 'journal'>} context @param {string} step the node that binds the merged brief
 * @returns {Promise<Awaited<ReturnType<typeof commitRefusal>> | null>} why Git refused the removal, null otherwise
 */
export const dropLightDesign = async ({ deps, slug, journal }, step) => {
  const plan = await planOf(deps.files, slug)
  const run = deriveRun(journal.events)
  const paths = plan === null ? [] : await lightFiles(deps, plan, run.base)
  if (paths.length === 0) return null
  const dropped = await deps.sourceControl.retireFiles('.', paths, engineMessage(dropSubject(slug), issueOf(run.story)))
  return dropped.ok ? null : commitRefusal({ deps, journal, slug, step }, dropped)
}

/** The light brief the branch still holds, then the ADRs the light design wrote. @param {any} deps @param {LightPlan} plan @param {Base} base */
const lightFiles = async (deps, plan, base) => {
  const brief = (await regularFile(deps.workspace, plan.brief)) === null ? [] : [plan.brief]
  const adrs = await writtenAdrs(deps, base)
  return [...brief, ...(typeof adrs === 'string' ? [] : adrs)]
}
