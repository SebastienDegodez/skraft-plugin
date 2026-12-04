import { deliveryBranch } from '../../domain/architecture/merged-architecture.mjs'
import { DELIVERY } from '../../domain/pipeline/run-kind.mjs'
import { INTERACTIVE, isMode, MODE_REFUSAL } from '../../domain/pipeline/run-mode.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'
import { createInit } from '../pipeline/init-usecase.mjs'
import { designReach } from './design-reach.mjs'
import { keepScope, keptScope } from './kept-scope.mjs'
import { runIdentity } from './run-identity.mjs'

/**
 * @typedef {import('../ports/architecture-forge.mjs').ScopeIssue} ScopeIssue
 * @typedef {{ status: 'ready' | 'blocked' | 'refused', slug: string | null, phase: null, code: string | null, reason: string }} DeliveryOutcome
 *   ready: the run is the working copy's active one, on its branch, and RunPipeline takes it from there.
 * @typedef {import('../pipeline/init-usecase.mjs').InitDeps & {
 *   architectureRepository: Pick<import('../ports/architecture-repository.mjs').ArchitectureRepository, 'branch'>,
 *   hasher: Pick<import('../ports/hasher.mjs').Hasher, 'sha256'>,
 * }} DeliveryDeps
 * @typedef {DeliveryDeps & { architectureForge: import('../ports/architecture-forge.mjs').ArchitectureForge }} OnForge
 *   architectureForge: the forge the run reads its story on, chosen when it starts.
 */

/**
 * DeliveryRun — starts the delivery of one story: a run of the delivery kind named after the
 * issue (`issue-42`, then `-run-2`… once one is finished, or when a design run holds the name), on
 * its own branch `deliver/<run>`, which keeps the story as the forge gave it then. Started again, it
 * goes on with the run it left.
 * @param {DeliveryDeps} deps
 */
export const createDeliveryRun = (deps) => Object.freeze({
  /** @param {{ issue?: unknown, mode?: unknown }} request mode: interactive (a developer, the default) or ci (a CI workflow) @returns {Promise<DeliveryOutcome>} */
  start: (request) => start(deps, request),
})

/** @param {DeliveryDeps} deps @param {{ issue?: unknown, mode?: unknown }} request @returns {Promise<DeliveryOutcome>} */
const start = async (deps, { issue, mode = INTERACTIVE }) => {
  if (!Number.isSafeInteger(issue) || /** @type {number} */ (issue) <= 0) return refused({ code: 'invalid-issue', reason: 'Choose a positive story issue number.' })
  if (!isMode(mode)) return refused(MODE_REFUSAL)
  const reach = await designReach(deps, DELIVERY)
  return reach.ok ? startFrom({ ...deps, architectureForge: reach.architectureForge, mode }, /** @type {number} */ (issue), reach.base) : refused(reach)
}

/** @param {OnForge & { mode: any }} deps @param {number} number @param {string} base the branch the delivery leaves from @returns {Promise<DeliveryOutcome>} */
const startFrom = async (deps, number, base) => {
  const read = await deps.architectureForge.read(number)
  if (!read.ok) return refused(read)
  if (!read.issue.story) return refused({ code: 'issue-not-a-story', reason: 'Delivery accepts a story, not an epic or feature.' })
  const identity = await runIdentity(deps, `issue-${number}`, DELIVERY)
  if (!identity.ok) return refused(identity)
  const branched = await deps.architectureRepository.branch({ name: deliveryBranch(identity.slug), existing: identity.existing, base })
  return branched.ok ? startStory(deps, identity.slug, read.issue) : refused(branched)
}

/** @param {{ code: string | null, reason: string }} refusal @returns {DeliveryOutcome} */
const refused = ({ code, reason }) => ({ status: 'refused', slug: null, phase: null, code, reason })

/** @param {OnForge & { mode: any }} deps @param {string} slug @param {ScopeIssue} issue @returns {Promise<DeliveryOutcome>} */
const startStory = async (deps, slug, issue) => {
  const initialised = await createInit(deps).init({ slug, story: { issue: issue.number, title: issue.title }, kind: DELIVERY, mode: deps.mode, issue })
  return initialised.ok ? keepStory(deps, slug, issue) : refused(initialised)
}

/** The story the run delivers, kept once in its journal as the forge gave it. @param {OnForge} deps @param {string} slug @param {ScopeIssue} issue @returns {Promise<DeliveryOutcome>} */
const keepStory = async (deps, slug, issue) => {
  const opened = await openActiveRun(deps, slug)
  if (!opened.ok) return /** @type {DeliveryOutcome} */ (opened.outcome)
  if (keptScope(opened.journal) === null) await keepScope(deps, opened.journal, { root: issue, stories: [issue], excluded: [] })
  return ready(slug)
}

/** @param {string} slug @returns {DeliveryOutcome} */
const ready = (slug) => ({ status: 'ready', slug, phase: null, code: null, reason: `${slug} is the active delivery run` })
