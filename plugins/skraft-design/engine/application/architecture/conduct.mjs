import { CONDUCTOR, DELIVERY_BRANCHES, decided, examinedOf, readyCards, refusalSummary, summaryOf, unread, unreadAmong } from '../../domain/architecture/conduct.mjs'
import { RUN_BRANCHES } from '../../domain/architecture/reply-route.mjs'
import { ciForge } from './ci-forge.mjs'
import { installWorkflow } from './ci-install.mjs'
import { createDesignState } from './design-state.mjs'

/**
 * Conductor, in shadow (#662) — reads the cards a person moved to Ready and says, for each one,
 * what it would launch: nothing is launched, moved or written. A card whose state cannot be read
 * fails the survey and is listed with the others. Every outcome holds the summary a person reads.
 * Its workflow is put in a project as the design's is (ci-install.mjs), in a file of its own.
 * @param {any} deps
 */
export const createConductor = (deps) => Object.freeze({
  survey: () => survey(deps),
  /** @param {{ check?: boolean, force?: boolean }} [request] */
  install: (request = {}) => installWorkflow(deps, CONDUCTOR, request),
})

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/** A survey that could not be made: the summary says why. @param {string} code @param {string} reason */
const refused = (code, reason) => ({ ...failed(code, reason), summary: refusalSummary(reason) })

/** @param {any} deps */
const survey = async (deps) => {
  const forge = await ciForge(deps)
  if (!forge.ok) return refused(forge.code, forge.reason)
  const board = await deps.board.cards()
  if (!board.ok) return refused('board-unreadable', board.reason)
  const branches = await runBranchesOf(forge.codeHost)
  if (!branches.ok) return refused('branches-unreadable', branches.reason)
  return surveyed(board.cards, await cardsOf(deps, readyCards(board.cards), branches))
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

/** @param {Array<{ issue: number, statuses: string[] }>} open the open issues examined @param {import('../../domain/architecture/conduct.mjs').Card[]} cards */
const surveyed = (open, cards) => {
  const examined = examinedOf(open, cards.length)
  const told = { examined, cards, summary: summaryOf(examined, cards) }
  const missed = unreadAmong(cards)
  return missed.length === 0 ? { ok: true, ...told } : { ...failed('cards-unread', `${missed.length} of the ${cards.length} cards in Ready could not be read: ${missed.map(({ issue }) => `#${issue}`).join(', ')}`), ...told }
}
