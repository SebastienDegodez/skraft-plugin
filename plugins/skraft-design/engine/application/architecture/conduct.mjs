import { CONDUCTOR, DELIVERY_BRANCHES, LAUNCHED_WORKFLOWS, askedOf, daysOf, decided, examinedOf, failedLaunch, failedLaunches, goingOf, launchedCard, unblocked, oneByContext, deliveriesOn, deliveriesGoing, launchedOf, railed, readyCards, refusalSummary, summaryOf, unread, unreadAmong, waitingOn } from '../../domain/architecture/conduct.mjs'
import { RUN_BRANCHES } from '../../domain/architecture/reply-route.mjs'
import { ciForge } from './ci-forge.mjs'
import { installWorkflow } from './ci-install.mjs'
import { createDesignState } from './design-state.mjs'

/**
 * Conductor (#662) — reads the cards a person moved to Ready and decides, for each one, what to
 * launch. In shadow, the default, it only says so; acting (SKRAFT_CONDUCTOR_MODE act), it starts
 * each workflow with `gh workflow run`. Nothing is moved or written. A card whose issue a run still
 * going names waits; the guard rails a project sets in its variables (a pause, the launches a day,
 * the runs at once) hold the launches past them. A card whose state cannot be read, or a launch
 * GitHub refuses, fails the survey, listed with the others. Every outcome holds the summary a
 * person reads.
 * Its workflow is put in a project as the design's is (ci-install.mjs), in a file of its own.
 * @param {any} deps
 */
export const createConductor = (deps) => Object.freeze({
  /** @param {Record<string, unknown>} [request] the mode and the guard rails, as the repository's variables give them */
  survey: (request = {}) => survey(deps, request),
  /** @param {{ check?: boolean, force?: boolean }} [request] */
  install: (request = {}) => installWorkflow(deps, CONDUCTOR, request),
})

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/**
 * A survey that could not be made: the summary says why.
 * @param {string} code @param {string} reason @param {import('../../domain/architecture/conduct.mjs').Mode} [mode]
 */
const refused = (code, reason, mode) => ({ ...failed(code, reason), summary: refusalSummary(reason, mode) })

/** @param {any} deps @param {Record<string, unknown>} request */
const survey = async (deps, request) => {
  const asked = askedOf(request)
  if (!asked.ok) return refused('invalid-request', asked.reason)
  const read = await forgeRead(deps)
  if (!read.ok) return refused(read.code, read.reason, asked.mode)
  const blockers = new Map(read.cards.map(({ issue, blockedBy }) => [issue, blockedBy]))
  const waiting = unblocked(waitingOn(await cardsOf(deps, read.cards, read.branches), read.going), blockers)
  const cards = railed(oneByContext(waiting, await busyOf(deps, read)), asked.rails, read.launched)
  return surveyed(read.cards, asked.mode === 'act' ? await launchAll(deps, cards) : cards, asked, read.launched)
}

/**
 * Each launch a card asks, started in the order of the cards; a launch GitHub refuses stops none
 * of the others.
 * @param {any} deps @param {import('../../domain/architecture/conduct.mjs').Card[]} cards
 */
const launchAll = async (deps, cards) => {
  const done = []
  for (const card of cards) done.push(card.launch === null ? card : await launch(deps, card))
  return done
}

/** @param {any} deps @param {import('../../domain/architecture/conduct.mjs').Card} card */
const launch = async (deps, card) => {
  const { workflow, input } = /** @type {import('../../domain/architecture/conduct.mjs').Launch} */ (card.launch)
  const started = await deps.workflowRuns.start(workflow, input)
  return started.ok ? launchedCard(card) : failedLaunch(card, started.reason)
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
  return { ok: true, cards: board.cards, branches, launched: runs.launched, going: runs.going }
}

/** The designs and deliveries started today, those still going, and the issue each one going names. @param {any} deps @param {{ today: string, since: string }} days */
const launchesOf = async (deps, { today, since }) => {
  const runs = []
  for (const workflow of LAUNCHED_WORKFLOWS) {
    const read = await deps.workflowRuns.since(workflow, since)
    if (!read.ok) return read
    runs.push(...read.runs)
  }
  return { ok: true, launched: launchedOf(runs, today), going: goingOf(runs) }
}

/** The run branches of both plugins on the remote. @param {any} codeHost */
const runBranchesOf = async (codeHost) => {
  const design = await codeHost.remoteBranches(RUN_BRANCHES)
  if (!design.ok) return design
  const delivery = await codeHost.remoteBranches(DELIVERY_BRANCHES)
  return delivery.ok ? { ok: true, design: design.branches, delivery: delivery.branches } : delivery
}

/**
 * The bounded contexts the deliveries on the way hold, on their branches or as runs still going,
 * each by the lowest issue: those of its merged brief. A delivery whose design cannot be read
 * holds none.
 * @param {any} deps @param {{ branches: { delivery: string[] }, going: Map<number, string> }} read
 */
const busyOf = async (deps, { branches, going }) => {
  const issues = [...new Set([...deliveriesOn(branches.delivery), ...deliveriesGoing(going)])].sort((one, other) => one - other)
  const busy = new Map()
  for (const issue of issues) {
    const design = await createDesignState(deps).of({ issue })
    for (const context of design.ok ? design.contexts : []) if (!busy.has(context)) busy.set(context, issue)
  }
  return busy
}

/**
 * Each card in Ready, decided from where its design stands and what its Design field says.
 * @param {any} deps @param {Array<{ issue: number, statuses: string[], design?: string }>} open the open issues on the boards
 * @param {{ design: string[], delivery: string[] }} branches
 */
const cardsOf = async (deps, open, branches) => {
  const fields = new Map(open.map(({ issue, design }) => [issue, design]))
  const cards = []
  for (const issue of readyCards(open)) {
    const design = await createDesignState(deps).of({ issue })
    cards.push(design.ok ? decided(design, branches, fields.get(issue)) : unread(issue, design.reason))
  }
  return cards
}

/** @param {import('../../domain/architecture/conduct.mjs').Card[]} cards */
const issuesOf = (cards) => cards.map(({ issue }) => `#${issue}`).join(', ')

/** What fails a survey: a card not read, then a launch refused; null when nothing does. @param {import('../../domain/architecture/conduct.mjs').Card[]} cards */
const failureOf = (cards) => {
  const missed = unreadAmong(cards)
  if (missed.length > 0) return failed('cards-unread', `${missed.length} of the ${cards.length} cards in Ready could not be read: ${issuesOf(missed)}`)
  const refusedLaunches = failedLaunches(cards)
  const tried = cards.filter(({ decision }) => decision === 'launched').length + refusedLaunches.length
  return refusedLaunches.length === 0 ? null : failed('launches-failed', `${refusedLaunches.length} of the ${tried} launches failed: ${issuesOf(refusedLaunches)}`)
}

/**
 * @param {Array<{ issue: number, statuses: string[] }>} open the open issues examined @param {import('../../domain/architecture/conduct.mjs').Card[]} cards
 * @param {{ mode: import('../../domain/architecture/conduct.mjs').Mode, rails: import('../../domain/architecture/conduct.mjs').Rails }} asked
 * @param {import('../../domain/architecture/conduct.mjs').Launched} launched
 */
const surveyed = (open, cards, asked, launched) => {
  const examined = examinedOf(open, cards.length)
  const told = { mode: asked.mode, examined, rails: asked.rails, launched, cards, summary: summaryOf(examined, cards, asked, launched) }
  return { ...(failureOf(cards) ?? { ok: true }), ...told }
}
