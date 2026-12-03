import { normalBody } from '../../domain/architecture/brief.mjs'
import { designBranch } from '../../domain/architecture/concurrent-designs.mjs'
import { PASS_FILE, PASS_SIZE, passFile } from '../../domain/architecture/passes.mjs'
import { DESIGN } from '../../domain/pipeline/run-kind.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'
import { createInit } from '../pipeline/init-usecase.mjs'
import { COMPONENTS_FILE, designComponents } from './design-components.mjs'
import { designReach } from './design-reach.mjs'
import { checkScope } from './readiness.mjs'
import { runIdentity } from './run-identity.mjs'

/**
 * @typedef {import('./readiness.mjs').Scope} Scope
 * @typedef {import('../journal/run-journal.mjs').OpenJournal} OpenJournal
 * @typedef {{ status: 'ready' | 'blocked' | 'refused', slug: string | null, phase: null, code: string | null, reason: string }} DesignOutcome
 *   ready: the run is the working copy's active one, on its branch, and RunPipeline takes it from there.
 * @typedef {import('../pipeline/init-usecase.mjs').InitDeps & {
 *   architectureRepository: import('../ports/architecture-repository.mjs').ArchitectureRepository,
 *   hasher: Pick<import('../ports/hasher.mjs').Hasher, 'sha256'>,
 *   files: Pick<import('../ports/tracking-files.mjs').TrackingFiles, 'list' | 'write'>,
 * }} DesignDeps
 * @typedef {DesignDeps & { architectureForge: import('../ports/architecture-forge.mjs').ArchitectureForge }} OnForge
 *   architectureForge: the forge the run reads its stories on, chosen when it starts.
 */

/** What the run hands its agents beside the stories of the pass, relative to its tracking folder: its scope, the research an earlier run left. */
const SCOPE_FILE = 'plans/architecture-scope.json'
const PRIOR_RESEARCH_FILE = 'plans/prior-research.md'

/**
 * DesignRun — starts the design of one story, or of the open stories of an epic: a run of the
 * design kind named after the issue (`issue-42`, `epic-40`, then `-run-2`… once one is finished),
 * on its own branch `design/<run>`. Started again, it goes on with the run it left.
 * @param {DesignDeps} deps
 */
export const createDesignRun = (deps) => Object.freeze({
  /** @param {import('./readiness.mjs').ScopeRequest} request @returns {Promise<DesignOutcome>} */
  start: (request) => start(deps, request),
})

/** @param {DesignDeps} deps @param {import('./readiness.mjs').ScopeRequest} request @returns {Promise<DesignOutcome>} */
const start = async (deps, request) => {
  const reach = await designReach(deps)
  return reach.ok ? startFrom({ ...deps, architectureForge: reach.architectureForge }, request, reach.base) : refused(reach)
}

/** @param {OnForge} deps @param {import('./readiness.mjs').ScopeRequest} request @param {string} base the branch the design leaves from @returns {Promise<DesignOutcome>} */
const startFrom = async (deps, request, base) => {
  const scope = await checkScope(deps, request)
  if (!scope.ok) return refused(scope)
  const identity = await runIdentity(deps, `${request.epic ? 'epic' : 'issue'}-${scope.root.number}`, DESIGN)
  if (!identity.ok) return refused(identity)
  const branched = await deps.architectureRepository.branch({ name: designBranch(identity.slug), existing: identity.existing, base })
  if (!branched.ok) return refused(branched)
  return startScope(deps, identity.slug, scope)
}

/** @param {{ code: string | null, reason: string }} refusal @returns {DesignOutcome} */
const refused = ({ code, reason }) => ({ status: 'refused', slug: null, phase: null, code, reason })

/** @param {OnForge} deps @param {string} slug @param {Scope} scope @returns {Promise<DesignOutcome>} */
const startScope = async (deps, slug, scope) => {
  const { number, title } = scope.root
  const initialised = await createInit(deps).init({ slug, story: { issue: number, title }, kind: DESIGN, issue: scope.root })
  if (!initialised.ok) return refused(initialised)
  const opened = await openActiveRun(deps, slug)
  if (!opened.ok) return /** @type {DesignOutcome} */ (opened.outcome)
  return bindScope(deps, opened, keptScope(opened.journal) ?? await keepScope(deps, opened.journal, scope))
}

/**
 * @typedef {Pick<Scope, 'root' | 'excluded'> & { stories: Array<Scope['stories'][number] & { bodySha256: string }> }} KeptScope
 *   bodySha256: the story's body as it was when the run started, by which a document names what it designed.
 */

/** The scope the run journaled when it started. @param {OpenJournal} journal @returns {KeptScope | null} */
const keptScope = (journal) => {
  const kept = journal.events.find((event) => event.type === 'architecture.scope')
  return kept === undefined ? null : { root: kept.root, stories: kept.stories, excluded: kept.excluded }
}

/** @param {DesignDeps} deps @param {OpenJournal} journal @param {Scope} scope @returns {Promise<KeptScope>} */
const keepScope = async (deps, journal, { root, stories, excluded }) => {
  const hashed = []
  for (const story of stories) hashed.push({ ...story, bodySha256: await deps.hasher.sha256(normalBody(story.body)) })
  const kept = { root, stories: hashed, excluded }
  await journal.append('architecture.scope', kept)
  return kept
}

/**
 * Hands the run's agents its scope, once: the research an earlier run left on the issue is read
 * then, and a forge that does not give it leaves the run to be started again.
 * @param {OnForge} deps @param {{ slug: string, journal: OpenJournal }} run @param {KeptScope} scope @returns {Promise<DesignOutcome>}
 */
const bindScope = async (deps, { slug, journal }, scope) => {
  if (journal.events.some((event) => event.type === 'architecture.bound')) return ready(slug)
  const previous = await deps.architectureForge.research(scope.root.number)
  if (!previous.ok) return { status: 'blocked', slug, phase: null, code: 'research-unreadable', reason: 'The previous research comment could not be read; restore forge access and start the design again.' }
  const handed = await handedFiles(deps, scope, previous.body)
  for (const [path, text] of handed) await deps.files.write(slug, path, text)
  await journal.append('architecture.bound', { artifacts: handed.map(([path]) => path) })
  return ready(slug)
}

/** @param {DesignDeps} deps @param {KeptScope} scope @param {string | null} research @returns {Promise<Array<[string, string]>>} */
const handedFiles = async (deps, scope, research) => [
  [SCOPE_FILE, JSON.stringify(scope, null, 2)],
  [PASS_FILE, passFile(scope.stories.slice(0, PASS_SIZE))],
  [PRIOR_RESEARCH_FILE, research ?? 'No previous research comment.'],
  [COMPONENTS_FILE, JSON.stringify(await designComponents(deps), null, 2)],
]

/** @param {string} slug @returns {DesignOutcome} */
const ready = (slug) => ({ status: 'ready', slug, phase: null, code: null, reason: `${slug} is the active design run` })
