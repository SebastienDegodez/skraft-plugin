import { readAnswerComment } from '../../domain/decisions/answer-comment.mjs'
import { writerAccess } from '../../domain/decisions/writer-access.mjs'
import { CI_WORKFLOWS, kindOfWorkflow, runBranch, workflowOf } from '../../domain/pipeline/ci-routes.mjs'
import { lastAskedBranch } from '../../domain/reporting/question-comment.mjs'
import { loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'

/**
 * @typedef {Parameters<typeof loadConfig>[0] & import('../config/forge.mjs').ForgeDeps} CiScopeDeps
 * @typedef {import('../../domain/pipeline/ci-routes.mjs').CiWorkflow} CiWorkflow
 * @typedef {{ workflow: unknown, event: unknown, issue?: unknown, epic?: unknown, body?: unknown, author?: unknown, number?: unknown, pullRequest?: boolean }} CiEvent
 *   issue, epic: as a launch by hand gives them, text; number: the issue or pull request a comment is on
 * @typedef {{ ok: boolean, run: boolean, kind: 'start' | 'resume' | null, branch: string | null, lane: string | null, code: string | null, reason: string }} CiScopeOutcome
 *   ok: false fails the job; run: the workflow goes on; branch: the run's branch to check out, null for a start;
 *   lane: the branch of the run, in which the workflow lets one job work at a time.
 */

/**
 * CI scope — what a skraft CI workflow does with the event that woke it, before anything is
 * installed: a launch by hand starts a run; a `/skraft-answer` reply from someone who may write
 * to the repository resumes the run it answers, when that run is the workflow's kind; anything
 * else runs nothing. A reply on a pull request answers the run whose branch it brings; on an
 * issue, the run that asked the last question there.
 * @param {CiScopeDeps} deps
 */
export const createCiScope = (deps) => Object.freeze({
  /** @param {CiEvent} event @returns {Promise<CiScopeOutcome>} */
  scope: (event) => scopeOf(deps, event),
})

/** @param {CiScopeDeps} deps @param {CiEvent} event @returns {Promise<CiScopeOutcome>} */
const scopeOf = async (deps, event) => {
  if (!CI_WORKFLOWS.includes(/** @type {CiWorkflow} */ (event.workflow))) return undecided('unknown-workflow', 'the workflow is design or delivery')
  const workflow = /** @type {CiWorkflow} */ (event.workflow)
  if (event.event === 'workflow_dispatch') return byHand(workflow, event)
  return event.event === 'issue_comment' ? commented(deps, workflow, event) : undecided('unknown-event', 'a skraft workflow starts a run by hand and resumes one on a comment: it knows no other event')
}

/** Nothing for this workflow to do, which fails no job. @param {string} code @param {string} reason @returns {CiScopeOutcome} */
const nothing = (code, reason) => ({ ok: true, run: false, kind: null, branch: null, lane: null, code, reason })

/** What the workflow cannot decide, which fails the job. @param {string} code @param {string} reason @returns {CiScopeOutcome} */
const undecided = (code, reason) => ({ ok: false, run: false, kind: null, branch: null, lane: null, code, reason })

/** @param {string} branch @returns {CiScopeOutcome} */
const resumed = (branch) => ({ ok: true, run: true, kind: 'resume', branch, lane: branch, code: null, reason: `the reply resumes the run on ${branch}` })

const LAUNCH = 'a launch by hand names one issue, or for a design one epic, by its number'

/** @param {unknown} value */
const count = (value) => (typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : null)

/** A launch by hand opens the run of what it names, whose branch is its lane. @param {CiWorkflow} workflow @param {CiEvent} event @returns {CiScopeOutcome} */
const byHand = (workflow, { issue, epic }) => {
  const named = [['issue', issue], ['epic', epic]].filter(([, value]) => value !== undefined && value !== '')
  const number = named.length === 1 ? count(named[0][1]) : null
  const isEpic = named[0]?.[0] === 'epic'
  if (number === null || (isEpic && workflow === 'delivery')) return undecided('invalid-request', LAUNCH)
  const lane = runBranch(kindOfWorkflow(workflow), `${isEpic ? 'epic' : 'issue'}-${number}`)
  return { ok: true, run: true, kind: 'start', branch: null, lane, code: null, reason: `a launch by hand starts the ${workflow} of ${isEpic ? 'epic ' : ''}#${number}` }
}

/** @param {CiScopeDeps} deps @param {CiWorkflow} workflow @param {CiEvent} event @returns {Promise<CiScopeOutcome>} */
const commented = async (deps, workflow, event) => {
  const reply = readAnswerComment(event.body)
  if (!reply.ok) return nothing('not-an-answer', reply.reason)
  if (typeof event.author !== 'string' || event.author === '' || !Number.isSafeInteger(event.number) || Number(event.number) <= 0) return undecided('invalid-request', 'a reply is scoped with its author and the number of the issue or pull request it is on')
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return undecided('config-invalid', loaded.reason)
  const { codeHost } = await forgeAdapters(deps, loaded.config.forge)
  return (await unauthorized(codeHost, event.author)) ?? repliedOn(codeHost, workflow, /** @type {{ number: number, pullRequest?: boolean }} */ (event))
}

/** Why the reply's author may not answer, null when they may. @param {any} codeHost @param {string} author */
const unauthorized = async (codeHost, author) => {
  const access = writerAccess(author, await codeHost.permissionOf(author))
  if (access.ok) return null
  return access.code === 'not-a-writer' ? nothing(access.code, access.reason) : undecided(access.code, access.reason)
}

/** @param {any} codeHost @param {CiWorkflow} workflow @param {{ number: number, pullRequest?: boolean }} on */
const repliedOn = (codeHost, workflow, { number, pullRequest }) => (pullRequest ? onPullRequest(codeHost, workflow, number) : onIssue(codeHost, workflow, number))

/** @param {any} codeHost @param {CiWorkflow} workflow @param {number} number @returns {Promise<CiScopeOutcome>} */
const onPullRequest = async (codeHost, workflow, number) => {
  const read = await codeHost.readPullRequest(number)
  if (!read.ok) return undecided('pull-request-unreadable', read.reason)
  if (read.found === null) return undecided('pull-request-unreadable', `pull request #${number} is not found on the forge`)
  if (read.found.fromFork) return nothing('from-fork', `pull request #${number} comes from a fork, where no run of this repository is`)
  return routed(workflow, read.found.head, `pull request #${number}`)
}

/** @param {any} codeHost @param {CiWorkflow} workflow @param {number} number @returns {Promise<CiScopeOutcome>} */
const onIssue = async (codeHost, workflow, number) => {
  const listed = await codeHost.ownIssueComments(number)
  if (!listed.ok) return undecided('comments-unreadable', listed.reason)
  const branch = lastAskedBranch(listed.bodies)
  if (branch === null) return nothing('no-question', `no run of skraft asked a question on issue #${number}`)
  return routed(workflow, branch, `the last question on issue #${number}`, true)
}

/**
 * The run a branch is the work of, resumed when it is this workflow's.
 * @param {CiWorkflow} workflow @param {string} branch @param {string} where @param {boolean} [asked] whether the branch is the run that asked
 * @returns {CiScopeOutcome}
 */
const routed = (workflow, branch, where, asked = false) => {
  const owner = workflowOf(branch)
  if (owner === workflow) return resumed(branch)
  if (owner === null) return nothing('other-workflow', `${where} is no run of skraft: the reply is for no skraft workflow`)
  return nothing('other-workflow', `${where} is ${asked ? `a ${owner} run's` : `a ${owner} run`}: the reply is for the ${owner} workflow`)
}
