import { brief, markdown, repository } from './designed-repository.mjs'
import { createConductor } from '../../../../plugins/skraft-design/engine/application/architecture/conduct.mjs'

/** When a survey runs: what started on 2026-12-01, UTC, was started today. */
export const NOW = '2026-12-01T09:00:00.000Z'

export const BRIEF_42 = 'docs/architecture/runs/epic-7/42-check-out.md'
export const DESIGNED_42 = { [BRIEF_42]: markdown(brief(42)) }

/**
 * A board over a repository (see designed-repository.mjs). board: each open issue's columns, by
 * number, an issue on no board having none and a card in no column an empty one; or the cards as
 * the forge lists them; or a text, the reason it cannot be read. runs: the runs of each workflow
 * since the day before, when each started, whether it is still going and its title; or a text,
 * the reason they cannot be read. refused: the inputs whose launch GitHub refuses.
 */
export const conductor = ({ board = { 42: ['Ready'] }, runs = {}, now = NOW, refused = [], ...given } = {}) => {
  const { deps, codeHost, read } = repository(given)
  const asked = { board: 0, runs: [], launched: [] }
  const cards = async () => {
    asked.board += 1
    if (typeof board === 'string') return { ok: false, reason: board }
    return { ok: true, cards: Array.isArray(board) ? board : Object.entries(board).map(([issue, statuses]) => ({ issue: Number(issue), statuses })) }
  }
  const since = async (workflow, day) => {
    asked.runs.push([workflow, day])
    return typeof runs === 'string' ? { ok: false, reason: runs } : { ok: true, runs: (runs[workflow] ?? []).map((run) => ({ title: workflow.replace('.yml', ''), ...run })) }
  }
  const start = async (workflow, input) => {
    asked.launched.push([workflow, input])
    return refused.includes(input) ? { ok: false, reason: `GitHub did not start ${workflow} with ${input}.` } : { ok: true }
  }
  const clock = { now: () => new Date(now) }
  return { codeHost, read, asked, survey: (request) => createConductor({ ...deps, board: { cards }, workflowRuns: { since, start }, clock }).survey(request) }
}

/** A survey that could not be made: the job's summary says why. */
export const refusedFor = (code, reason) => ({ ok: false, code, reason, summary: `## skraft conductor (shadow)\n\nNothing was surveyed: ${reason}\n` })

/** What the conductor would do of one card. @param {any} surveyed @param {number} issue */
export const would = (surveyed, issue) => {
  const { state, decision, reason, launch } = surveyed.cards.find((card) => card.issue === issue)
  return { state, decision, reason, launch }
}
