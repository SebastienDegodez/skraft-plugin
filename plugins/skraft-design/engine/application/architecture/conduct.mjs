import { CONDUCTOR, DELIVERY_BRANCHES, LAUNCHED_WORKFLOWS, daysOf, decided, examinedOf, launchedOf, railed, railsOf, readyCards, refusalSummary, summaryOf, unread, unreadAmong } from '../../domain/architecture/conduct.mjs'
import { RUN_BRANCHES } from '../../domain/architecture/reply-route.mjs'
import { ciForge } from './ci-forge.mjs'
import { installWorkflow } from './ci-install.mjs'
import { createDesignState } from './design-state.mjs'

/**
 * Conductor, in shadow (#662) — reads the cards a person moved to Ready and says, for each one,
 * what it would launch: nothing is launched, moved or written. The guard rails a project sets in
 * its variables (a pause, the launches a day, the runs at once) hold the launches past them. A
 * card whose state cannot be read fails the survey and is listed with the others. Every outcome
 * holds the summary a person reads.
 * Its workflow is put in a project as the design's is (ci-install.mjs), in a file of its own.
 * @param {any} deps
 */
export const createConductor = (deps) => Object.freeze({
  /** @param {Record<string, unknown>} [request] the guard rails, as the repository's variables give them */
  survey: (request = {}) => survey(deps, request),
  /** @param {{ check?: boolean, force?: boolean }} [request] */
  install: (request = {}) => installWorkflow(deps, CONDUCTOR, request),
})

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/** A survey that could not be made: the summary says why. @param {string} code @param {string} reason */
const refused = (code, reason) => ({ ...failed(code, reason), summary: refusalSummary(reason) })

/** @param {any} deps @param {Record<string, unknown>} request */
const survey = async (deps, request) => {
  const asked = railsOf(request)
  if (!asked.ok) return refused('invalid-request', asked.reason)
  const read = await forgeRead(deps)
  if (!read.ok) return refused(read.code, read.reason)
  const cards = railed(await cardsOf(deps, readyCards(read.cards), read.branches), asked.rails, read.launched)
  return surveyed(read.cards, cards, asked.rails, read.launched)
}

/** What the forge says of the board, the run branches and the runs, before any card is read. @param {any} deps */
const forgeRead = async (deps) => {
  const forge = await ciForge(deps)
  if (!forge.ok) return forge
  const board = await deps.board.cards()
  if (!board.ok) return failed('board-unreadable', board.reason)
  const branches = await runBranchesOf(forge.codeHost)
  if (!branches.ok) return failed('branches-unreadable', branches.reason)
  const runs = await launchesOf(deps, daysOf(deps.clock.now()))
  if (!runs.ok) return failed('runs-unreadable', runs.reason)
  return { ok: true, cards: board.cards, branches, launched: runs.launched }
}

/** The designs and deliveries started today, and those still going. @param {any} deps @param {{ today: string, since: string }} days */
const launchesOf = async (deps, { today, since }) => {
  const runs = []
  for (const workflow of LAUNCHED_WORKFLOWS) {
    const read = await deps.workflowRuns.since(workflow, since)
    if (!read.ok) return read
    runs.push(...read.runs)
  }
  return { ok: true, launched: launchedOf(runs, today) }
}

/** The run branches of both plugins on the remote. @param {any} codeHost */
const runBranchesOf = async (codeHost) => {
  const design = await codeHost.remoteBranches(RUN_BRANCHES)
  if (!design.ok) return design
  const delivery = await codeHost.remoteBranches(DELIVERY_BRANCHES)
  return delivery.ok ? { ok: true, design: design.branches, delivery: delivery.branches } : delivery
}

/** @param {any} deps @param {number[]} issues @param {{ design: string[], delivery: string[] }} branches */
const cardsOf = async (deps, issues, branches) => {
  const cards = []
  for (const issue of issues) {
    const design = await createDesignState(deps).of({ issue })
    cards.push(design.ok ? decided(design, branches) : unread(issue, design.reason))
  }
  return cards
}

/**
 * @param {Array<{ issue: number, statuses: string[] }>} open the open issues examined @param {import('../../domain/architecture/conduct.mjs').Card[]} cards
 * @param {import('../../domain/architecture/conduct.mjs').Rails} rails @param {import('../../domain/architecture/conduct.mjs').Launched} launched
 */
const surveyed = (open, cards, rails, launched) => {
  const examined = examinedOf(open, cards.length)
  const told = { examined, rails, launched, cards, summary: summaryOf(examined, cards, rails, launched) }
  const missed = unreadAmong(cards)
  return missed.length === 0 ? { ok: true, ...told } : { ...failed('cards-unread', `${missed.length} of the ${cards.length} cards in Ready could not be read: ${missed.map(({ issue }) => `#${issue}`).join(', ')}`), ...told }
}
