/**
 * The architecture a delivery run delivers its story on: the brief a design run merged on the
 * base branch for that story and what it cites, as the base branch holds them, never as the
 * working copy does. A brief the working copy or a design branch holds and the base branch does
 * not is a design no one merged yet: the delivery waits for it. The run keeps a snapshot of each in its tracking folder, and a context file
 * that tells its agents what it bound: a merged brief, or none.
 *
 * @typedef {import('./brief.mjs').Brief} Brief
 * @typedef {Array<[path: string, text: string]>} Documents the brief first, then what it cites
 * @typedef {{ mode: 'merged', sha: string, brief: string, documents: Documents } | { mode: 'light', sha: null, brief: string, documents: Documents } | { mode: 'absent', sha: null, brief: null, documents: Documents }} Architecture
 *   sha: the commit of the base branch the documents were read at; brief: where it holds the brief;
 *   light: a brief a light design of the delivery wrote, read in the working copy.
 */
import { adrStatus } from '../decisions/adr.mjs'

/** The question that opens a delivery run, which the engine answers itself, and its answers. */
export const MODE_QUESTION = 'architecture-mode'
export const BRIEF = 'BRIEF'
export const ABSENT = 'ABSENT'
export const WAIT = 'WAIT'
export const CHANGED = 'CHANGED'

/** The answers of the question a delivery asks when its issue changed since its brief was designed (architecture-refresh). */
export const KEEP = 'KEEP'
export const REDESIGN = 'REDESIGN'

/** The question a delivery asks while it waits for a design, and its answers that go on. */
export const WAIT_QUESTION = 'architecture-wait'
export const RESUME = 'RESUME'
export const CONTINUE = 'CONTINUE'

/** Why the engine answered. */
export const BOUND = 'The engine bound the architecture brief merged for this story.'
export const NO_BRIEF = 'No architecture brief is merged for this story.'

/** Why a delivery cannot rely on what the base branch holds for its story. */
export const SEVERAL = 'Several merged architecture briefs name this story.'
export const INVALID = 'The merged architecture brief has an invalid v1 header.'
export const FOREIGN = 'The architecture brief belongs to another issue, repository or forge.'
export const UNMERGED = 'An architecture brief of this story is not merged in the base branch yet.'
const MISSING = 'An architecture document cited by the brief is missing from the merged base.'

/** What a delivery that waits says of a base branch no node of its workflow read. */
export const NOT_READ = 'The delivery read nothing of the base branch yet.'
/** Why the working copy cannot tell whether it holds a brief no one merged. */
export const NOT_SEARCHED = 'The working copy could not be searched for an architecture brief no one merged'

/** Why a run of another kind reads no merged architecture, whatever its workflow asks. */
export const NO_DELIVERY = 'this run delivers no story; only a delivery run reads the architecture merged for its story'
export const REDESIGNED = 'A person asked to design the story again: its issue changed since its brief.'
export const STOPPED_WAITING = 'A person stopped the delivery while it waited for a design.'

/** The branch a delivery run works on. @param {string} slug the run's slug */
export const deliveryBranch = (slug) => `deliver/${slug}`

/**
 * Why a delivery cannot rely on a document its brief cites, null when it can: the base branch
 * holds it, a person accepted it when it is an ADR, and it is as the design pinned it when the
 * brief pins it.
 * @param {Brief} brief @param {string} cited
 * @param {{ text: string, sha256: string } | null} held its text on the base branch, and the SHA-256 of that text with the line ends of a brief
 * @returns {string | null}
 */
export const citedProblem = (brief, cited, held) => {
  if (held === null) return MISSING
  if (brief.adrs.includes(cited) && adrStatus(held.text) !== 'Accepted') return `ADR ${cited} is not Accepted on the merged base; refresh and merge the architecture before delivery.`
  const pin = brief.pins?.[cited]
  return pin === undefined || pin === held.sha256 ? null : `${cited} changed on the merged base since the design; design the story again before delivery.`
}

/** The words around the brief in why the engine asks whether a delivery keeps it. */
const CHANGED_SINCE = Object.freeze(['The issue changed since its brief ', ' was designed.'])

/** Why the engine asks whether a delivery keeps its brief. @param {string} brief where the base branch holds it */
export const issueChanged = (brief) => `${CHANGED_SINCE[0]}${brief}${CHANGED_SINCE[1]}`

/**
 * The brief a delivery's issue changed since, as `issueChanged` named it; null for any other reason,
 * such as a question asked before the delivery read the base branch.
 * @param {string} why @returns {string | null}
 */
export const briefOfChange = (why) => (why.startsWith(CHANGED_SINCE[0]) && why.endsWith(CHANGED_SINCE[1]) ? why.slice(CHANGED_SINCE[0].length, -CHANGED_SINCE[1].length) : null)

/**
 * What a delivery asks when its issue changed since its brief was designed.
 * @param {{ issue: number, why: string }} changed why: what the delivery read of the base branch
 */
export const refreshText = ({ issue, why }) => `Delivery of #${issue}: ${why} ${KEEP} delivers on the merged brief as it is; ${REDESIGN} waits for a new design of the story.`

/** What a delivery without a brief tells its agents. @type {Architecture} */
export const WITHOUT_BRIEF = Object.freeze({ mode: 'absent', sha: null, brief: null, documents: [] })

/** Where the run tells its agents what it bound, relative to its tracking folder. */
const CONTEXT_FILE = 'architecture/context.json'

/** Where the run keeps a document of the base branch. @param {string} source its path in the repository */
const snapshotOf = (source) => `architecture/${source}`

/**
 * The files the run keeps of its architecture, relative to its tracking folder: a snapshot of each
 * document, then the context that names them.
 * @param {Architecture} architecture @returns {Array<[path: string, text: string]>}
 */
export const boundFiles = ({ mode, sha, brief, documents }) => {
  const context = { version: 1, mode, sha, brief, documents: documents.map(([source]) => ({ source, snapshot: snapshotOf(source) })) }
  return [...documents.map(([source, text]) => /** @type {[string, string]} */ ([snapshotOf(source), text])), [CONTEXT_FILE, `${JSON.stringify(context, null, 2)}\n`]]
}

/**
 * What a delivery asks while it waits for a design.
 * @param {{ issue: number, slug: string, why: string }} waiting why: what the base branch holds that the delivery cannot rely on
 */
export const waitText = ({ issue, slug, why }) =>
  `Delivery of #${issue} waits for a design: ${why} Design the story and merge its pull request, start the delivery again on its branch ${deliveryBranch(slug)}, then answer ${RESUME}: ` +
  `the delivery reads the base branch again. ${CONTINUE} delivers without a design; STOP ends the delivery.`
