import { deriveRun } from '../../domain/journal/run-state.mjs'
import { waitingOn } from '../../domain/reporting/run-status.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'

/**
 * @typedef {Parameters<typeof openActiveRun>[0]} CiCheckDeps
 * @typedef {{ ok: boolean, slug: string | null, code: string | null, reason: string }} CiCheckOutcome
 *   ok: the job may pass: its run finished, or waits on a question a comment asks.
 */

/**
 * CI check — what a CI job ends on: a run that waits on a question no comment asks fails the
 * job, so that the question is not lost while the job reads as passed; so does a run that neither
 * finished nor waits on a person, and a working copy that holds no run.
 * @param {CiCheckDeps} deps
 */
export const createCiCheck = (deps) => Object.freeze({
  /** @returns {Promise<CiCheckOutcome>} */
  check: () => check(deps),
})

/** @param {CiCheckDeps} deps @returns {Promise<CiCheckOutcome>} */
const check = async (deps) => {
  const opened = await openActiveRun(deps, null)
  if (!opened.ok) return { ok: false, slug: opened.outcome.slug, code: opened.outcome.code, reason: opened.outcome.reason }
  const { slug, journal } = opened
  const run = deriveRun(journal.events)
  if (run.finished) return passed(slug, `${slug} is finished`)
  const question = waitingOn(run)
  if (question === null) return failed(slug, 'run-incomplete', `${slug} neither finished nor waits on a person: what stopped it is in its journal (skraft status)`)
  const posted = journal.events.find((event) => event.type === 'question.posted' && event.key === question.key)
  return posted ? passed(slug, `${slug} waits on ${question.key}, asked in ${posted.url}`) : failed(slug, 'question-unasked', `${slug} waits on ${question.key}, which no comment asks: run skraft next again once the forge takes comments`)
}

/** @param {string} slug @param {string} reason @returns {CiCheckOutcome} */
const passed = (slug, reason) => ({ ok: true, slug, code: null, reason })

/** @param {string} slug @param {string} code @param {string} reason @returns {CiCheckOutcome} */
const failed = (slug, code, reason) => ({ ok: false, slug, code, reason })
