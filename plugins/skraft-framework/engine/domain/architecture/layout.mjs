/**
 * Where a design run keeps the architecture: what lasts, by bounded context; what a run leaves for
 * the delivery of its stories, by run.
 * - `docs/architecture/context-map.md`: the map and its glossary;
 * - `docs/architecture/contexts/<context>/tactical-design.md` and
 *   `docs/architecture/contexts/<context>/event-model/<slice>.md`: rewritten in place;
 * - `docs/architecture/runs/<run>/<issue>-<title>.md`: the briefs.
 * A document an earlier run left elsewhere keeps its path.
 */
import { storyReferences } from '../decisions/adr-citations.mjs'

const KEBAB = '[a-z0-9]+(?:-[a-z0-9]+)*'
export const CONTEXT_MAP = 'docs/architecture/context-map.md'
const RUNS = 'docs/architecture/runs/'
const LAID_OUT = new RegExp(`^docs/architecture/(?:context-map\\.md|contexts/${KEBAB}/(?:tactical-design\\.md|event-model/${KEBAB}\\.md)|runs/${KEBAB}/\\d+-${KEBAB}\\.md)$`)
const DOCUMENT = /^docs\/(?:architecture|domain\/event-model)\/.+\.md$/
const GLOSSARY = /^##\s+Glossary\s*$(?:\r?\n)+\|[^\n]*\|\s*\r?\n\|\s*-/im

const CONTEXT_FOLDER = new RegExp(`^docs/architecture/contexts/(${KEBAB})/`)

/** The bounded contexts whose folder holds one of the paths, each once, in their order. @param {string[]} paths @returns {string[]} */
export const contextsOf = (paths) => [...new Set(paths.flatMap((path) => CONTEXT_FOLDER.exec(path)?.slice(1) ?? []))]

/** Whether a path is no document of the architecture, or one where a design run keeps it. @param {string} path */
export const laidOut = (path) => !DOCUMENT.test(path) || LAID_OUT.test(path)

/** Why a document a design run created out of the layout is refused. @param {string} path */
export const layoutProblem = (path) => `${path}: a design run keeps an architecture document under docs/architecture/contexts/<context>/, as tactical-design.md or event-model/<slice>.md, each name in kebab-case; write it there.`

/** A document of the architecture every story shares: any but a run's briefs. @param {string} path */
export const isShared = (path) => DOCUMENT.test(path) && !path.startsWith(RUNS)

/**
 * Why a shared document a design run changed is refused: it names a story or an acceptance
 * criterion, which only a brief does, or it is the context map and holds no glossary table, the one
 * place the documents name what they share.
 * @param {string} path @param {string} text @returns {string[]}
 */
export const sharedProblems = (path, text) => [
  ...storyReferences(text).map((token) => `${path}: keep the story and criterion references (${token}) in the story's brief; a shared document states the architecture as it is.`),
  ...(path !== CONTEXT_MAP || GLOSSARY.test(text) ? [] : [`${CONTEXT_MAP}: name every term the documents share once, in a ## Glossary table (term, context, meaning), and use it verbatim everywhere.`]),
]

/** The size a shared document keeps, in KB: past it, the run's pull request asks for it to be split. */
export const SPLIT_AT_KB = 15

/** The shared documents past SPLIT_AT_KB, each with its size in whole KB, rounded up. @param {Array<{ path: string, text: string | null }>} documents */
export const oversized = (documents) => documents
  .map(({ path, text }) => ({ path, kb: Math.ceil(new TextEncoder().encode(text ?? '').length / 1024) }))
  .filter(({ kb }) => kb > SPLIT_AT_KB)
