import { citedPaths, identityGaps, readBrief } from '../../domain/architecture/brief.mjs'
import { APPROVED, assumedItems, assumptionsOf, corrections, DESIGN, LIGHT_DESIGN_FILE, lightDesignReasons, NO_PLAN, NOTHING_TO_READ, plannedStory, REVISE, reviewText, STOPPED_LIGHT } from '../../domain/architecture/light-design.mjs'
import { adrNumber, adrStatus, field } from '../../domain/decisions/adr.mjs'
import { STOP } from '../../domain/decisions/questions.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { issueOf } from '../../domain/pipeline/commits.mjs'
import { dayOf } from '../../domain/pipeline/outputs.mjs'
import { CI, modeOf } from '../../domain/pipeline/run-mode.mjs'
import { DEFAULT_BASE_BRANCH } from '../config/bases.mjs'
import { acceptOnMerge, proposedAdrs, ratify } from '../decisions/adr-ratification.mjs'
import { changedSinceBase } from '../pipeline/design-records.mjs'
import { commitRefusal } from '../pipeline/refused-commits.mjs'
import { regularFile } from '../shared/workspace-reading.mjs'
import { keepArchitecture } from './delivery-architecture.mjs'

/**
 * A delivery's light design: the checks of the brief its light designer leaves, and the review that
 * binds it as the story's architecture.
 *
 * @typedef {import('../../domain/architecture/light-design.mjs').LightPlan} LightPlan
 * @typedef {import('../../domain/architecture/brief.mjs').Brief} Brief
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {import('../pipeline/run-questions.mjs').Plan} Plan
 * @typedef {ReadonlyArray<{ repository: string, sha: string }>} Base
 */

/** The plan of the run's light design; null when the run wrote none. @param {Context['deps']['files']} files @param {string} slug @returns {Promise<LightPlan | null>} */
const planOf = async (files, slug) => {
  const text = await files.read(slug, LIGHT_DESIGN_FILE)
  return text === null ? null : JSON.parse(text)
}

/**
 * What the light design wrote: the files the run changed, and among them the ADRs of the working
 * copy still Proposed; a string says why the machine cannot tell.
 * @param {any} deps @param {Base} base @returns {Promise<{ changed: string[], adrs: string[] } | string>}
 */
const writtenBy = async (deps, base) => {
  const changed = await changedSinceBase(deps, base)
  if (typeof changed === 'string') return changed
  const proposed = await proposedAdrs(deps)
  return typeof proposed === 'string' ? proposed : { changed, adrs: proposed.filter((path) => changed.includes(path)) }
}

/** The ADRs the light design wrote; a string says why the machine cannot tell. @param {any} deps @param {Base} base */
const writtenAdrs = async (deps, base) => {
  const written = await writtenBy(deps, base)
  return typeof written === 'string' ? written : written.adrs
}

/**
 * Why the brief a light designer's attempt left sends it back: none at the plan's path, unreadable,
 * another story's, a component skraft-config.json does not declare, a file it may not cite, an ADR
 * it wrote and does not cite, or whose number an open design branch gives another ADR.
 * @param {any} deps @param {{ slug: string, base: Base, config: import('../../domain/config/skraft-config.mjs').SkraftConfig }} run
 * @returns {Promise<string[] | string>} a string: why the machine could not tell
 */
export const lightBriefFailures = async (deps, { slug, base, config }) => {
  const plan = await planOf(deps.files, slug)
  if (plan === null) return [`${NO_PLAN}.`]
  const read = await briefOf(deps.workspace, plan)
  if ('failure' in read) return [read.failure]
  const written = await writtenBy(deps, base)
  if (typeof written === 'string') return written
  const cited = await citedFailures(deps.workspace, plan.brief, read.brief, written.adrs)
  return [...componentFailures(plan.brief, read.brief, config.components), ...cited, ...uncited(read.brief, written.adrs),
    ...await takenNumbers(deps, config, written.adrs), ...strays(plan.brief, written.changed)]
}

/**
 * Each file under docs/architecture/ the run changed but the light brief and the `.gitkeep` the
 * engine leaves in a folder it creates: a light design writes no other.
 * @param {string} brief @param {string[]} changed
 */
const strays = (brief, changed) => changed.filter((path) => path.startsWith(ARCHITECTURE_FOLDER) && path !== brief && !path.endsWith('/.gitkeep')).sort()
  .map((path) => `${path}: a light design writes its brief at ${brief} and nothing else under ${ARCHITECTURE_FOLDER}; remove it.`)

const ARCHITECTURE_FOLDER = 'docs/architecture/'

/** @param {any} workspace @param {LightPlan} plan @returns {Promise<{ brief: Brief, text: string } | { failure: string }>} */
const briefOf = async (workspace, plan) => {
  const text = await regularFile(workspace, plan.brief)
  if (text === null) return { failure: `${plan.brief}: write the light brief at this path.` }
  const read = readBrief(text)
  if ('problem' in read) return { failure: `${plan.brief}: the brief is unreadable: ${read.problem}.` }
  const gaps = identityGaps(read.brief, plannedStory(plan))
  return gaps.length > 0 ? { failure: `${plan.brief}: the brief header does not match the engine's identity; copy exactly ${gaps.join(', ')} from ${LIGHT_DESIGN_FILE}.` } : { brief: read.brief, text }
}

/** @param {string} path the brief @param {Brief} brief @param {ReadonlyArray<{ name: string, root: string }>} components */
const componentFailures = (path, brief, components) => {
  const known = new Set(components.flatMap(({ name, root }) => [name, root]))
  const names = components.map(({ name }) => name).join(', ')
  return brief.components.filter((component) => !known.has(component)).map((component) => `${path}: it cites component ${component}, which no component of skraft-config.json names; cite one of ${names}.`)
}

/** @param {any} workspace @param {string} path the brief @param {Brief} brief @param {string[]} written */
const citedFailures = async (workspace, path, brief, written) => {
  const failures = []
  for (const cited of citedPaths(brief)) {
    const problem = citedProblem(cited, await regularFile(workspace, cited), brief.adrs.includes(cited) && !written.includes(cited))
    if (problem !== null) failures.push(`${path}: it cites ${cited}, ${problem}.`)
  }
  return failures
}

/** @param {string} cited @param {string | null} text @param {boolean} decided whether it is an ADR the light design did not write */
const citedProblem = (cited, text, decided) => {
  if (text === null) return 'which the working copy does not hold'
  return decided && adrStatus(text) !== 'Accepted' ? 'which is neither Accepted nor a Proposed ADR this light design wrote' : null
}

/** @param {Brief} brief @param {string[]} written */
const uncited = (brief, written) => written.filter((path) => !brief.adrs.includes(path))
  .map((path) => `${path}: cite it in the brief's adrs and in each criterion that relies on it, or delete it.`)

/**
 * Each ADR the light design wrote whose number an open design branch gives another ADR: both would
 * merge under one number. A Git that cannot list those branches leaves the numbers to the review.
 * @param {any} deps @param {import('../../domain/config/skraft-config.mjs').SkraftConfig} config @param {string[]} written
 */
const takenNumbers = async (deps, config, written) => {
  if (written.length === 0) return []
  const others = await deps.architectureRepository.concurrent({ own: await deps.sourceControl.branch('.'), base: config.baseBranch ?? DEFAULT_BASE_BRANCH })
  if (!others.ok) return []
  const taken = others.branches.flatMap(({ branch, paths }) => paths.map((path) => ({ branch, number: adrNumber(path) })))
  return written.flatMap((path) => taken.filter(({ number }) => number === adrNumber(path)).map(({ branch }) => takenNumber(path, branch)))
}

/** @param {string} path @param {string} branch */
const takenNumber = (path, branch) => `${path}: the open design branch ${branch} numbers another ADR ${String(adrNumber(path)).padStart(3, '0')}; number yours after the highest ADR of that branch too.`

/**
 * What a person reads of the light design: asked when it wrote an ADR, assumed something or went
 * beyond a light design; else the engine binds the brief and answers APPROVED itself.
 * @param {Context} context @returns {Promise<Plan>}
 */
export const askLightReview = async (context) => {
  const plan = await planOf(context.deps.files, context.slug)
  if (plan === null) return { environment: NO_PLAN }
  const adrs = await writtenAdrs(context.deps, deriveRun(context.journal.events).base)
  if (typeof adrs === 'string') return { environment: adrs }
  const design = await designOf(context.deps.workspace, plan, adrs)
  if (design === null) return { environment: `${plan.brief} holds no light brief to read; put the light design review after the light design` }
  const doubts = { reasons: lightDesignReasons(design), assumed: assumptionsOf(design.text), onMerge: modeOf(context.journal.events[0]) === CI }
  if (adrs.length > 0 || doubts.reasons.length > 0 || doubts.assumed !== null) return { text: reviewText(plan, design.adrs, doubts), subjects: [plan.brief, ...adrs], facts: reviewFacts(plan, design, doubts.reasons) }
  await bindLight(context, plan)
  return { answered: { answer: APPROVED, reason: NOTHING_TO_READ } }
}

/**
 * What the comment of a light design review lays out: its brief, each ADR's decision, what it
 * assumed and what goes beyond a light design.
 * @param {{ brief: string }} plan @param {{ text: string, adrs: Array<{ path: string, text: string }> }} design @param {string[]} reasons
 */
const reviewFacts = ({ brief }, { text, adrs }, reasons) => ({
  brief, adrs: adrs.map(({ path, text: adr }) => ({ path, decision: field(adr, 'decision') })), assumptions: assumedItems(text), reasons,
})

/**
 * The brief and the ADRs the light design wrote, as the working copy holds them; null without a brief that reads.
 * @param {any} workspace @param {LightPlan} plan @param {string[]} paths
 * @returns {Promise<import('../../domain/architecture/light-design.mjs').LightDesign | null>}
 */
const designOf = async (workspace, plan, paths) => {
  const text = (await regularFile(workspace, plan.brief)) ?? ''
  const read = readBrief(text)
  if ('problem' in read) return null
  const adrs = []
  for (const path of paths) adrs.push({ path, text: /** @type {string} */ (await regularFile(workspace, path)) })
  return { brief: read.brief, text, adrs }
}

/**
 * Acts on a person's answer: APPROVED ratifies the ADRs the light design wrote (in CI, accepts them on merge) and binds its brief,
 * REVISE sends it back with their corrections, DESIGN has the delivery wait for a design, STOP ends it.
 * @param {Context} context @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked @param {import('../../domain/journal/run-state.mjs').RunState} run
 * @returns {Promise<import('../pipeline/run-questions.mjs').Act>}
 */
export const actOnLightReview = async (context, asked, run) => {
  if (asked.answer === STOP) return { stop: STOPPED_LIGHT }
  if (asked.answer === REVISE) return { failures: [corrections(/** @type {string} */ (asked.reason))] }
  return asked.answer === DESIGN ? { failures: [] } : approve(context, asked, run)
}

/** @param {Context} context @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked @param {import('../../domain/journal/run-state.mjs').RunState} run */
const approve = async (context, asked, run) => {
  const [, ...adrs] = asked.subjects
  const commit = adrs.length === 0 ? { ok: true } : await accepted(context, { adrs, issue: issueOf(run.story) })
  if (!commit.ok) return commitRefusal({ ...context, step: asked.step }, /** @type {any} */ (commit))
  await bindLight(context, /** @type {LightPlan} */ (await planOf(context.deps.files, context.slug)))
  return { failures: [] }
}

/**
 * The ADRs a person approved, ratified now; in CI accepted for the merge of the pull request, which no one ratifies before.
 * @param {Context} context @param {{ adrs: string[], issue: number | null }} approved
 */
const accepted = (context, { adrs, issue }) => (modeOf(context.journal.events[0]) === CI
  ? acceptOnMerge(context.deps, { adrs, issue })
  : ratify(context.deps, { adrs, day: dayOf(context.deps.clock.now()), issue }))

/**
 * The light brief and what it cites, as the working copy holds them now, bound as the story's architecture.
 * @param {Context} context @param {LightPlan} plan
 */
const bindLight = async (context, plan) => {
  const text = (await regularFile(context.deps.workspace, plan.brief)) ?? ''
  const documents = /** @type {Array<[string, string]>} */ ([[plan.brief, text]])
  for (const cited of citedPaths(/** @type {{ brief: Brief }} */ (readBrief(text)).brief)) documents.push([cited, (await regularFile(context.deps.workspace, cited)) ?? ''])
  await keepArchitecture(context, { mode: 'light', sha: null, brief: plan.brief, documents })
}
