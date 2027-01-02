import { briefFolder, citedPaths, designsStory, isBriefPath, normalBody, readBrief } from '../../domain/architecture/brief.mjs'
import { ABSENT, BOUND, BRIEF, boundFiles, CHANGED, briefOfChange, citedProblem, CONTINUE, issueChanged, KEEP, REDESIGN, REDESIGNED, refreshText, FOREIGN, INVALID, NO_BRIEF, NO_DELIVERY, NOT_READ, NOT_SEARCHED, SEVERAL, STOPPED_WAITING, UNMERGED, WAIT, WAIT_QUESTION, waitText, WITHOUT_BRIEF } from '../../domain/architecture/merged-architecture.mjs'
import { componentsToDesign } from '../../domain/pipeline/component-turns.mjs'
import { DESIGN, DESIGN_ASKED, LIGHT_DESIGN_FILE, lightPlan } from '../../domain/architecture/light-design.mjs'
import { STOP } from '../../domain/decisions/questions.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { DELIVERY, kindOf } from '../../domain/pipeline/run-kind.mjs'
import { DEFAULT_BASE_BRANCH } from '../config/bases.mjs'
import { keptScope } from './kept-scope.mjs'
import { dropLightDesign } from './light-design-files.mjs'

/**
 * The architecture a delivery run delivers its story on, read on the base branch as origin holds
 * it: the engine binds the brief merged for the story, delivers without one when there is none,
 * waits for a design when the base branch holds one the delivery cannot rely on, and asks a person
 * whether it keeps a brief designed before its issue changed.
 *
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {import('../pipeline/run-questions.mjs').Plan} Plan
 * @typedef {import('../../domain/architecture/merged-architecture.mjs').Architecture} Architecture
 * @typedef {import('../ports/architecture-repository.mjs').Snapshot} Snapshot
 * @typedef {import('./kept-scope.mjs').KeptScope['stories'][number]} Story
 * @typedef {{ unreadable: string } | { unreliable: string } | { absent: true } | { merged: Architecture } | { changed: Architecture }} Held
 *   what the base branch holds for the story; unreadable: why Git cannot tell; unreliable: why the delivery cannot rely on its brief;
 *   changed: a brief it can rely on, designed before the story's issue changed.
 */

/** A reason as a clause an environment question ends with its own period. @param {string} reason */
const clause = (reason) => reason.replace(/\.$/, '')

/**
 * Reads what the base branch holds for the story, and answers where the delivery goes: BRIEF with
 * the brief bound, ABSENT without one, WAIT with one it cannot rely on, or with none once the
 * delivery waited for one, CHANGED with one designed before its issue changed that no person kept.
 * @param {Context} context @param {{ node: { id: string } }} next the mode node
 * @returns {Promise<Plan>}
 */
export const bindArchitecture = async (context, next) => {
  const story = deliveredStory(context.journal)
  if (story === null) return { environment: NO_DELIVERY }
  const held = await heldFor(context.deps, context.config.baseBranch ?? DEFAULT_BASE_BRANCH, story, briefFolder(context.slug))
  if ('unreadable' in held) return { environment: clause(held.unreadable) }
  if ('unreliable' in held) return answered(WAIT, held.unreliable)
  const at = { ...context, step: next.node.id }
  if ('changed' in held) return changedBrief(at, held.changed)
  return 'merged' in held ? bound(at, held.merged) : withoutBrief(context)
}

/** The story a delivery run kept when it started, null for a run of another kind. @param {Context['journal']} journal @returns {Story | null} */
const deliveredStory = (journal) => (kindOf(journal.events[0]) === DELIVERY ? keptScope(journal)?.stories[0] ?? null : null)

/** @param {string} answer @param {string} reason @returns {Plan} */
const answered = (answer, reason) => ({ answered: { answer, reason } })

/** A delivery that waited for a design is not delivered without one unasked. @param {Context} context @returns {Promise<Plan>} */
const withoutBrief = async (context) => {
  if (waited(context.journal)) return answered(WAIT, NO_BRIEF)
  await withoutDesign(context)
  return answered(ABSENT, NO_BRIEF)
}

/**
 * A brief designed before its issue changed is bound once a person kept it, by the reading of the
 * base branch that follows their answer only.
 * @param {Context & { step: string }} context @param {Architecture} architecture @returns {Promise<Plan>}
 */
const changedBrief = async (context, architecture) => (keptChange(context.journal.events)
  ? bound(context, architecture)
  : answered(CHANGED, issueChanged(/** @type {string} */ (architecture.brief))))

/** Whether the last step the run recorded is a person's KEEP of a brief whose issue changed: only that question offers it. @param {Context['journal']['events']} events */
const keptChange = (events) => events.findLast((event) => event.type === 'step.recorded')?.answer === KEEP

/** @param {Context['journal']} journal */
const waited = (journal) => journal.events.some((event) => event.type === 'question.asked' && event.kind === WAIT_QUESTION)

/**
 * The brief a design run merged, bound; the light design it replaces leaves the branch first.
 * @param {Context & { step: string }} context @param {Architecture} architecture @returns {Promise<Plan>}
 */
const bound = async (context, architecture) => {
  const refused = await dropLightDesign(context, context.step)
  if (refused !== null) return refused
  await keepArchitecture(context, architecture)
  return answered(BRIEF, BOUND)
}

/**
 * Keeps the architecture in the run's tracking folder, and hands it to the run's agents, with the other files given;
 * the brief it holds is the one the delivery relies on, which leaves its branch before the pull request, and
 * says which components each get an acceptance designer.
 * @param {Pick<Context, 'deps' | 'slug' | 'journal' | 'config'>} context @param {Architecture} architecture @param {Array<[path: string, text: string]>} [also]
 */
export const keepArchitecture = async ({ deps, slug, journal, config }, architecture, also = []) => {
  const files = [...boundFiles(architecture), ...also]
  for (const [path, text] of files) await deps.files.write(slug, path, text)
  await journal.append('architecture.bound', { artifacts: files.map(([path]) => path), ...designedApart(architecture, config.components) })
  if (architecture.brief !== null) await journal.append('architecture.accepted', { path: architecture.brief, sha: architecture.sha, status: architecture.mode })
}

/** The components of the brief designed one by one, as the journal keeps them; nothing for a story designed whole. @param {Architecture} architecture @param {Context['config']['components']} components */
const designedApart = ({ brief, documents }, components) => {
  const read = brief === null ? { problem: NO_BRIEF } : readBrief(documents[0][1])
  const names = 'brief' in read ? componentsToDesign(read.brief, components) : []
  return names.length === 0 ? {} : { components: names }
}

/** A delivery without a design: no brief to hand its agents, and the plan of the light design that writes one. @param {Context} context */
const withoutDesign = async (context) => {
  const plan = lightPlan(context.slug, /** @type {Story} */ (deliveredStory(context.journal)), context.config.components)
  await keepArchitecture(context, WITHOUT_BRIEF, [[LIGHT_DESIGN_FILE, `${JSON.stringify(plan, null, 2)}\n`]])
}

/**
 * What the base branch holds for a story, as origin has it: a delivery reads it before it binds a brief, the conductor before it launches one.
 * @param {Pick<Context['deps'], 'architectureRepository' | 'sourceControl' | 'hasher'>} deps @param {string} base @param {Pick<Story, 'number' | 'forge' | 'repository' | 'bodySha256'>} story
 * @param {string | null} [own] the folder of the delivery's own light brief, which is no design waiting to merge
 * @returns {Promise<Held>}
 */
export const heldFor = async (deps, base, story, own = null) => {
  const snapshot = await deps.architectureRepository.snapshot({ base })
  if (!snapshot.ok) return { unreadable: snapshot.reason }
  const briefs = snapshot.paths.filter((path) => isBriefPath(path, story.number))
  if (briefs.length > 1) return { unreliable: SEVERAL }
  return briefs.length === 0 ? notMerged(deps, snapshot.sha, story.number, own) : briefAt(deps, snapshot, briefs[0], story)
}

/**
 * A story the base branch holds no brief of: one the working copy or a design branch holds is a
 * design no one merged yet, else the story has none.
 * @param {Context['deps']} deps @param {string} sha the commit of the base branch @param {number} issue @param {string | null} own the folder of the delivery's own light brief
 * @returns {Promise<Held>}
 */
const notMerged = async (deps, sha, issue, own) => {
  const names = (/** @type {string[]} */ paths) => paths.some((path) => isBriefPath(path, issue) && (own === null || !path.startsWith(`${own}/`)))
  const local = await deps.sourceControl.files('.')
  if (local === null) return { unreadable: NOT_SEARCHED }
  if (names(local)) return { unreliable: UNMERGED }
  const designs = await deps.architectureRepository.unmerged({ sha })
  if (!designs.ok) return { unreadable: designs.reason }
  return names(designs.paths) ? { unreliable: UNMERGED } : { absent: true }
}

/** @param {Context['deps']} deps @param {Snapshot} snapshot @param {string} path where the base branch holds the brief @param {Story} story @returns {Promise<Held>} */
const briefAt = async (deps, snapshot, path, story) => {
  const text = await snapshot.read(path) ?? ''
  const read = readBrief(text)
  if ('problem' in read) return { unreliable: INVALID }
  if (!designsStory(read.brief, story)) return { unreliable: FOREIGN }
  const held = await withCited({ deps, snapshot }, read.brief, [[path, text]])
  return 'merged' in held && read.brief.bodySha256 !== story.bodySha256 ? { changed: held.merged } : held
}

/**
 * The brief with what it cites, each as the base branch holds it.
 * @param {{ deps: Context['deps'], snapshot: Snapshot }} base @param {import('../../domain/architecture/brief.mjs').Brief} brief @param {Architecture['documents']} documents
 * @returns {Promise<Held>}
 */
const withCited = async (base, brief, documents) => {
  for (const cited of citedPaths(brief)) {
    const held = await citedAt(base, cited)
    const problem = citedProblem(brief, cited, held)
    if (problem !== null) return { unreliable: problem }
    documents.push([cited, /** @type {{ text: string }} */ (held).text])
  }
  return { merged: { mode: 'merged', sha: base.snapshot.sha, brief: documents[0][0], documents } }
}

/** A cited document as the base branch holds it, with what a brief pins it by; null when it holds none. @param {{ deps: Context['deps'], snapshot: Snapshot }} base @param {string} cited */
const citedAt = async ({ deps, snapshot }, cited) => {
  const text = await snapshot.read(cited)
  return text === null ? null : { text, sha256: await deps.hasher.sha256(normalBody(text)) }
}

/**
 * What the delivery asks while it waits for a design: why the mode node could not rely on the base branch.
 * @param {Context} context @returns {Promise<Plan>}
 */
export const askForDesign = async ({ journal, slug }) => {
  const facts = { issue: /** @type {number} */ (deriveRun(journal.events).story.issue), why: whyWaiting(journal.events) }
  return { text: waitText({ ...facts, slug }), subjects: [], facts }
}

/** Why a delivery waits for a design a person asked for. @type {Record<string, string>} */
const ASKED_BY_A_PERSON = { [REDESIGN]: REDESIGNED, [DESIGN]: DESIGN_ASKED }

/** Why the delivery waits: what the mode node last read, or a person's REDESIGN or DESIGN. @param {Context['journal']['events']} events */
const whyWaiting = (events) => {
  const last = events.findLast((event) => event.type === 'step.recorded' && [WAIT, REDESIGN, DESIGN].includes(event.answer))
  return ASKED_BY_A_PERSON[last?.answer] ?? last?.reason ?? NOT_READ
}

/**
 * What the delivery asks when its issue changed since its brief was designed: why the mode node asked.
 * @param {Context} context @returns {Promise<Plan>}
 */
export const askToKeep = async ({ journal }) => {
  const why = journal.events.findLast((event) => event.type === 'step.recorded' && event.answer === CHANGED)?.reason ?? NOT_READ
  const facts = { issue: /** @type {number} */ (deriveRun(journal.events).story.issue), brief: briefOfChange(why), why }
  return { text: refreshText(facts), subjects: [], facts }
}

/**
 * Acts on a person's answer: RESUME reads the base branch again, CONTINUE delivers without a design, STOP ends the run.
 * @param {Context} context @param {import('../../domain/journal/run-state.mjs').AskedQuestion} asked
 * @returns {Promise<import('../pipeline/run-questions.mjs').Act>}
 */
export const resumeOrDeliver = async (context, asked) => {
  if (asked.answer === STOP) return { stop: STOPPED_WAITING }
  if (asked.answer === CONTINUE) await withoutDesign(context)
  return { failures: [] }
}
