/**
 * The brief of a story: the document a design run leaves for each story of its scope, in the run's
 * folder. It begins with a header the engine reads: the story it designs, as the engine identified
 * it when the run started, the components and the acceptance criteria it covers, and the documents
 * and the ADRs it cites. An architect writes it at version 1; once every pass of the run is
 * accounted for, the engine makes it version 2: each document it cites pinned by the SHA-256 of
 * its text then, so that a delivery tells a document changed since the design.
 *
 * @typedef {{ id: string, components: string[], adrs: string[] }} Criterion
 * @typedef {Record<string, string>} Pins the SHA-256 of each document a brief cites, by its path
 * @typedef {{
 *   version: 1 | 2, issue: number, forge: string, repository: string, bodySha256: string,
 *   components: string[], criteria: Criterion[], adrs: string[], documents: string[], pins?: Pins,
 * }} Brief
 * @typedef {{ number: number, forge: string, repository: string, bodySha256: string }} Story a story as the run's scope identifies it
 */
import { adrStatus } from '../decisions/adr.mjs'
import { contractProblem, isContract } from './contracts-location.mjs'

const OPEN = '<!-- skraft-architecture-brief:v1\n'
const CLOSE = '\n-->'
const KEBAB = '[a-z0-9]+(?:-[a-z0-9]+)*'
const HASH = /^[a-f0-9]{64}$/
const ADR = /^docs\/adr\/adr-\d+[-\w]*\.md$/
const FORGES = ['github', 'azure-devops']
const ROOTS = ['docs/architecture/', 'docs/adr/', 'docs/domain/event-model/']
/** The statuses of an ADR a brief may cite: accepted by a person, or theirs to ratify before the pull request. */
const CITABLE = ['Accepted', 'Proposed']

/** An issue's body as its SHA-256 is taken: the line ends a forge or an editor changed read alike. @param {string} body */
export const normalBody = (body) => body.replaceAll('\r\n', '\n')

/** Where a design run keeps its briefs: one folder per run. @param {string} run the run's slug */
export const briefFolder = (run) => `docs/architecture/runs/${run}`

/** Whether a file of a run's folder is named as the brief of that story. @param {string} name @param {number} issue */
export const isBriefOf = (name, issue) => new RegExp(`^${issue}-${KEBAB}\\.md$`).test(name)

/**
 * Whether a file of the repository is the brief of that story: in the folder of a design run, or
 * in `docs/architecture/stories`, where a design kept its briefs before runs had a folder each.
 * @param {string} path relative to the repository @param {number} issue
 */
export const isBriefPath = (path, issue) => new RegExp(`^docs/architecture/(?:stories|runs/${KEBAB})/${issue}-${KEBAB}\\.md$`).test(path)

/** How the brief of a story is named, for the agent that writes it. @param {number | string} issue its number, or what stands for it */
export const briefName = (issue) => `${issue}-<title in kebab-case>.md`

/** @param {unknown} value */
const words = (value) => Array.isArray(value) && value.every((word) => typeof word === 'string' && word.trim() !== '')
/** @param {unknown[]} values */
const unique = (values) => new Set(values).size === values.length
/** @param {string} path */
const plain = (path) => !path.split('/').some((part) => part === '..' || part === '.' || part === '')
/** A Markdown document of the architecture, the decisions or the event model, or a contract, whose folder the project chose. @param {string} path */
const documentPath = (path) => plain(path) && (isContract(path) || (ROOTS.some((root) => path.startsWith(root)) && path.endsWith('.md')))
/** @param {unknown} value */
const paths = (value) => words(value) && unique(value) && value.every(documentPath)
/** @param {unknown} value */
const named = (value) => words(value) && value.length > 0 && unique(value)
/** @param {string[]} values @param {string[]} among */
const within = (values, among) => values.every((value) => among.includes(value))
/** @param {unknown} value */
const text = (value) => typeof value === 'string' && value.trim() !== ''

/** @param {any} brief */
const identified = (brief) => Number.isSafeInteger(brief.issue) && brief.issue > 0 && FORGES.includes(brief.forge)
  && text(brief.repository) && text(brief.bodySha256) && HASH.test(brief.bodySha256)
/** @param {any} brief */
const depends = (brief) => named(brief.components) && paths(brief.adrs) && paths(brief.documents) && brief.adrs.every((/** @type {string} */ path) => ADR.test(path))
/** @param {any} criterion @param {any} brief */
const covered = (criterion, brief) => text(criterion?.id) && named(criterion.components) && within(criterion.components, brief.components)
  && paths(criterion.adrs) && within(criterion.adrs, brief.adrs)
/** @param {any} brief */
const criteria = (brief) => Array.isArray(brief.criteria) && brief.criteria.length > 0
  && unique(brief.criteria.map((/** @type {any} */ criterion) => criterion?.id)) && brief.criteria.every((/** @type {any} */ criterion) => covered(criterion, brief))

/** Every document pinned by a SHA-256, and nothing else pinned. @param {any} brief */
const pinsAll = ({ pins, documents }) => typeof pins === 'object' && pins !== null && Array.isArray(documents) && documents.length > 0
  && Object.keys(pins).length === documents.length
  && documents.every((path) => typeof pins[path] === 'string' && HASH.test(pins[path]))
/** @param {any} brief */
const versioned = (brief) => (brief.version === 1 && brief.pins === undefined) || (brief.version === 2 && pinsAll(brief))

/** What a header must hold, in the order the engine names the first one it breaks. */
const RULES = /** @type {Array<[string, (brief: any) => boolean]>} */ ([
  ['version, which must be 1, or 2 with a SHA-256 pin of every document', versioned],
  ['issue, forge, repository or bodySha256', identified],
  ['components (at least one, each once), adrs (only docs/adr/adr-<number>-*.md files) or documents (files of docs/architecture, docs/adr or docs/domain/event-model, or contracts in .yaml, .yml or .json)', depends],
  ['criteria (at least one, unique ids, each with components listed in components and adrs listed in the brief adrs)', criteria],
])

/** @param {string} header @returns {unknown} null when it is no JSON */
const parsed = (header) => {
  try {
    return JSON.parse(header)
  } catch {
    return null
  }
}

/**
 * A brief as the working copy holds it: its header, or what makes it unreadable, for the agent that wrote it.
 * @param {string} source @returns {{ brief: Brief } | { problem: string }}
 */
export const readBrief = (source) => {
  const file = normalBody(source)
  const end = file.indexOf(CLOSE, OPEN.length)
  if (!file.startsWith(OPEN) || end < 0) return { problem: `the file must begin with the line ${OPEN.trim()}, then the JSON header, then a line -->` }
  const header = parsed(file.slice(OPEN.length, end))
  if (header === null || typeof header !== 'object' || Array.isArray(header)) return { problem: 'the header is not a JSON object' }
  const broken = RULES.find(([, holds]) => !holds(header))
  return broken === undefined ? { brief: /** @type {Brief} */ (header) } : { problem: `invalid ${broken[0]}` }
}

/** The subject of the commit that pins what the briefs of a design run cite. @param {string} slug */
export const pinSubject = (slug) => `docs(${slug}): pin the documents its briefs cite`

/**
 * A brief with the documents it cites pinned: its header at version 2 with those pins, the
 * story's design after it kept as it is.
 * @param {string} source a brief that reads @param {Brief} brief its header @param {Pins} pins
 */
export const pinnedBrief = (source, brief, pins) => {
  const file = normalBody(source)
  const design = file.slice(file.indexOf(CLOSE) + CLOSE.length).replace(/^\n+/, '')
  return `${OPEN}${JSON.stringify({ ...brief, version: 2, pins }, null, 2)}${CLOSE}\n\n${design}`
}

/** What the engine identifies a story by in the header of its brief. @param {Story} story */
const identityOf = ({ number, forge, repository, bodySha256 }) => ({ issue: number, forge, repository, bodySha256 })

/**
 * The fields of a brief's header that differ from the engine's identity of the story, each as the
 * brief must copy it; none when the brief designs that story as the run read it.
 * @param {Brief} brief @param {Story} story @returns {string[]}
 */
export const identityGaps = (brief, story) => Object.entries(identityOf(story))
  .filter(([field, expected]) => /** @type {any} */ (brief)[field] !== expected)
  .map(([field, expected]) => `${field}=${JSON.stringify(expected)}`)

/** Whether a brief designs that story: its issue, on that forge, in that repository. @param {Brief} brief @param {Pick<Story, 'number' | 'forge' | 'repository'>} story */
export const designsStory = (brief, { number, forge, repository }) => brief.issue === number && brief.forge === forge && brief.repository === repository

/** Every document and ADR a brief cites, once. @param {Brief} brief */
export const citedPaths = (brief) => [...new Set([...brief.documents, ...brief.adrs])]

/**
 * Why a brief may not cite a path, null when it may: the working copy holds it, a contract lives
 * with the others and, for an ADR, a person accepted it or is asked to ratify it before the pull request.
 * @param {string} cited @param {string | null} held its text in the working copy @param {string | null} contracts the folder of the contracts
 * @returns {string | null}
 */
export const citationProblem = (cited, held, contracts) => {
  const misplaced = contractProblem(cited, contracts)
  if (misplaced !== null) return `it cites ${cited}, ${misplaced}`
  if (held === null) return `it cites ${cited}, which the working copy does not hold`
  const status = ADR.test(cited) ? adrStatus(held) : CITABLE[0]
  if (status !== null && CITABLE.includes(status)) return null
  return `it cites ${cited}, whose status is ${status ?? 'not written'}; cite an Accepted ADR, or a Proposed one, which a person ratifies before the pull request`
}
