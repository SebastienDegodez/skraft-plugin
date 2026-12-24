import { DELIVERY_BRANCHES, NAMED, incomplete, LAUNCHED_WORKFLOWS, askedOf, daysOf, decided, examinedOf, failedLaunch, failedLaunches, goingOf, launchedCard, unblocked, oneByContext, deliveriesOn, deliveriesGoing, launchedOf, railed, readyCards, refusalSummary, summaryOf, unread, unreadAmong, waitingOn } from '../../domain/architecture/conduct.mjs'
import { epicsExamined, epicsOf, isComplete } from '../../domain/architecture/epic-gate.mjs'
import { ciForge } from './ci-forge.mjs'
import { createDesignState } from './design-state-usecase.mjs'

/**
 * Conductor (#662) — reads the cards a person moved to Ready, or the epics whose stories carry the
 * label skraft/ready (SKRAFT_CONDUCTOR_READY_BY labels), and decides, for each one, what to
 * launch. In shadow, the default, it only says so; acting (SKRAFT_CONDUCTOR_MODE act), it starts
 * each workflow with `gh workflow run`. Nothing is moved or written. A card whose issue a run still
 * going names waits; the guard rails a project sets in its variables (a pause, the launches a day,
 * the runs at once) hold the launches past them. A card whose state cannot be read, or a launch
 * GitHub refuses, fails the survey, listed with the others. Every outcome holds the summary a
 * person reads.
 * @param {any} deps
 */
export const createConductor = (deps) => Object.freeze({
  /** @param {Record<string, unknown>} [request] the mode and the guard rails, as the repository's variables give them */
  survey: (request = {}) => survey(deps, request),
})

/** What the branch of every design run starts with. */
const DESIGN_BRANCHES = 'design/'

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
  const read = await forgeRead(deps, asked.readyBy)
  if (!read.ok) return refused(read.code, read.reason, asked.mode)
  const blockers = new Map(read.asking.open.map(({ issue, blockedBy }) => [issue, blockedBy]))
  const waiting = unblocked(waitingOn(await cardsOf(deps, read.asking, read.branches), read.going), blockers)
  const cards = railed(oneByContext(waiting, await busyOf(deps, read)), asked.rails, read.launched)
  return surveyed(read.asking.examined, asked.mode === 'act' ? await launchAll({ ...deps, codeHost: read.codeHost }, cards) : cards, asked, read.launched)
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
  const started = await deps.codeHost.startWorkflow(workflow, input)
  return started.ok ? launchedCard(card) : failedLaunch(card, started.reason)
}

/**
 * What asks for a launch, from the board or the labels: the issues that ask (ready), the cards
 * already decided (waiting), what is known of each (open), and what was looked at.
 * @typedef {{ ok: true, ready: number[], waiting: import('../../domain/architecture/conduct.mjs').Card[],
 *   open: Array<{ issue: number, design?: string, blockedBy: number[] }>, examined: import('../../domain/architecture/conduct.mjs').Examined }} Asking
 */

/** @param {any} codeHost @returns {Promise<any>} */
const onTheBoard = async (codeHost) => {
  const board = await codeHost.boardCards()
  if (!board.ok) return failed('board-unreadable', board.reason)
  const ready = readyCards(board.cards)
  return { ok: true, ready, waiting: [], open: board.cards, examined: examinedOf(board.cards, ready.length) }
}

/** @param {any} codeHost @returns {Promise<any>} */
const byTheLabels = async (codeHost) => {
  const listed = await codeHost.openIssues()
  if (!listed.ok) return failed('issues-unreadable', listed.reason)
  const epics = epicsOf(listed.issues)
  const ready = epics.filter(isComplete).map(({ issue }) => issue)
  return { ok: true, ready, waiting: epics.filter((epic) => !isComplete(epic)).map(incomplete), open: epics, examined: epicsExamined(listed.issues, epics) }
}

const ASKING = Object.freeze({ board: onTheBoard, labels: byTheLabels })

/** What the forge says asks, the run branches and the runs, before any card is read. @param {any} deps @param {'board' | 'labels'} readyBy */
const forgeRead = async (deps, readyBy) => {
  const forge = await ciForge(deps)
  if (!forge.ok) return forge
  const asking = await ASKING[readyBy](forge.codeHost)
  if (!asking.ok) return asking
  const branches = await runBranchesOf(forge.codeHost)
  if (!branches.ok) return failed('branches-unreadable', branches.reason)
  const runs = await launchesOf(forge.codeHost, daysOf(deps.clock.now()))
  if (!runs.ok) return failed('runs-unreadable', runs.reason)
  return { ok: true, codeHost: forge.codeHost, asking, branches, launched: runs.launched, going: runs.going }
}

/** The designs and deliveries started today, those still going, and the issue each one going names. @param {any} codeHost @param {{ today: string, since: string }} days */
const launchesOf = async (codeHost, { today, since }) => {
  const runs = []
  for (const workflow of LAUNCHED_WORKFLOWS) {
    const read = await codeHost.workflowRunsSince(workflow, since)
    if (!read.ok) return read
    runs.push(...read.runs)
  }
  return { ok: true, launched: launchedOf(runs, today), going: goingOf(runs) }
}

/** The run branches of both plugins on the remote. @param {any} codeHost */
const runBranchesOf = async (codeHost) => {
  const design = await codeHost.remoteBranches(DESIGN_BRANCHES)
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
 * Each issue that asks, decided from where its design stands and what its Design field says, among
 * those that wait already, in the order of their numbers.
 * @param {any} deps @param {Asking} asking
 * @param {{ design: string[], delivery: string[] }} branches
 */
const cardsOf = async (deps, { ready, waiting, open }, branches) => {
  const fields = new Map(open.map(({ issue, design }) => [issue, design]))
  const cards = [...waiting]
  for (const issue of ready) {
    const design = await createDesignState(deps).of({ issue })
    cards.push(design.ok ? decided(design, branches, fields.get(issue)) : unread(issue, design.reason))
  }
  return cards.sort((one, other) => one.issue - other.issue)
}

/** @param {import('../../domain/architecture/conduct.mjs').Card[]} cards */
const issuesOf = (cards) => cards.map(({ issue }) => `#${issue}`).join(', ')

/** What fails a survey: a card not read, then a launch refused; null when nothing does. @param {import('../../domain/architecture/conduct.mjs').Card[]} cards @param {'board' | 'labels'} readyBy */
const failureOf = (cards, readyBy) => {
  const missed = unreadAmong(cards)
  if (missed.length > 0) return failed('cards-unread', `${missed.length} of the ${cards.length} ${NAMED[readyBy]} could not be read: ${issuesOf(missed)}`)
  const refusedLaunches = failedLaunches(cards)
  const tried = cards.filter(({ decision }) => decision === 'launched').length + refusedLaunches.length
  return refusedLaunches.length === 0 ? null : failed('launches-failed', `${refusedLaunches.length} of the ${tried} launches failed: ${issuesOf(refusedLaunches)}`)
}

/**
 * @param {import('../../domain/architecture/conduct.mjs').Examined} examined @param {import('../../domain/architecture/conduct.mjs').Card[]} cards
 * @param {{ mode: import('../../domain/architecture/conduct.mjs').Mode, readyBy: 'board' | 'labels', rails: import('../../domain/architecture/conduct.mjs').Rails }} asked
 * @param {import('../../domain/architecture/conduct.mjs').Launched} launched
 */
const surveyed = (examined, cards, asked, launched) => {
  const told = { mode: asked.mode, examined, rails: asked.rails, launched, cards, summary: summaryOf(examined, cards, asked, launched) }
  return { ...(failureOf(cards, asked.readyBy) ?? { ok: true }), ...told }
}
