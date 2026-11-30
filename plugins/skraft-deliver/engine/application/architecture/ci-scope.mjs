import { readAnswerComment } from '../../domain/decisions/answer-comment.mjs'
import { SCOPE, started } from '../../domain/architecture/ci-task.mjs'
import { isRunBranch, lastAsker, latestRunBranch, PLUGIN, RUN_BRANCHES, runBranch } from '../../domain/architecture/reply-route.mjs'
import { writerAccess } from '../../domain/decisions/writer-access.mjs'
import { ciForge } from './ci-forge.mjs'

/**
 * CI scope — what a CI workflow does with the event that woke it, before anything is installed:
 * start a run, resume the one a reply answers, or nothing (#662). A scope that runs names its
 * `lane`, the branch of the run: the workflow lets one job at a time work in a lane, so a reply
 * waits for the job that asked its question to have kept the run.
 * @param {any} deps
 */
export const createCiScope = (deps) => Object.freeze({
  /** @param {{ event: string, issue?: number, epic?: number, body?: unknown, author?: string, number?: number, pullRequest?: boolean }} request */
  scope: (request) => scopeOf(deps, request),
})

/** Nothing for this workflow to do, which fails no job. @param {string} code @param {string} reason */
const nothing = (code, reason) => ({ ok: true, run: false, kind: null, branch: null, lane: null, code, reason })

/** What the workflow cannot decide, which fails the job. @param {string} code @param {string} reason */
const undecided = (code, reason) => ({ ok: false, run: false, kind: null, branch: null, lane: null, code, reason })

/** A launch by hand starts a run, a comment may resume one. @param {any} deps @param {any} request */
const scopeOf = async (deps, request) => {
  if (request.event === 'workflow_dispatch') return byHand(request)
  return request.event === 'issue_comment' ? commented(deps, request) : undecided('unknown-event', 'this workflow starts a run by hand and resumes one on a comment: it knows no other event')
}

/** A launch by hand opens the run of what it names: the default branch is checked out, and the run's branch is its lane. @param {any} request */
const byHand = (request) => {
  const scope = started(request)
  if (scope === null) return undecided('invalid-request', SCOPE)
  return { ok: true, run: true, kind: 'start', branch: null, lane: runBranch(scope.slug), code: null, reason: `a launch by hand starts a ${PLUGIN} run of ${scope.label}` }
}

/** Whether the comment names who wrote it and what it is on. @param {{ author?: unknown, number?: unknown }} request */
const located = ({ author, number }) => typeof author === 'string' && author !== '' && Number.isInteger(number) && Number(number) > 0

/** @param {any} deps @param {any} request */
const commented = async (deps, request) => {
  const reply = readAnswerComment(request.body)
  if (!reply.ok) return nothing('not-an-answer', reply.reason)
  if (!located(request)) return undecided('invalid-request', 'a reply is scoped with its author and the number of the issue or pull request it is on')
  const forge = await ciForge(deps)
  if (!forge.ok) return undecided(forge.code, forge.reason)
  return (await unauthorized(forge.codeHost, request.author)) ?? repliedOn(forge.codeHost, request)
}

/** @param {any} codeHost @param {{ number: number, pullRequest?: boolean }} request */
const repliedOn = (codeHost, { number, pullRequest }) => (pullRequest ? onPullRequest(codeHost, number) : onIssue(codeHost, number))

/** The run a reply resumes, on its branch. @param {string} branch */
const resumed = (branch) => ({ ok: true, run: true, kind: 'resume', branch, lane: branch, code: null, reason: `the reply resumes the run on ${branch}` })

/** A reply on a pull request answers the run whose branch it carries. @param {any} codeHost @param {number} number */
const onPullRequest = async (codeHost, number) => {
  const read = await codeHost.readPullRequest(number)
  if (!read.ok) return undecided('pull-request-unreadable', read.reason)
  if (read.found === null) return undecided('pull-request-unreadable', `pull request #${number} is not found on the forge`)
  if (read.found.fromFork) return nothing('from-fork', `pull request #${number} comes from a fork, where no ${PLUGIN} run is`)
  return isRunBranch(read.found.head) ? resumed(read.found.head) : nothing('other-workflow', `pull request #${number} is no ${PLUGIN} run: this reply is not for ${PLUGIN}`)
}

/** Why the reply's author may not answer, null when they may: asked of the forge before anything else is read. @param {any} codeHost @param {string} author */
const unauthorized = async (codeHost, author) => {
  const access = writerAccess(author, await codeHost.permissionOf(author))
  if (access.ok) return null
  return access.code === 'not-a-writer' ? nothing(access.code, access.reason) : undecided(access.code, access.reason)
}

/** A reply on an issue answers the last question asked there, by the plugin that asked it. @param {any} codeHost @param {number} number */
const onIssue = async (codeHost, number) => {
  const listed = await codeHost.issueComments(number)
  if (!listed.ok) return undecided('comments-unreadable', listed.reason)
  const asker = lastAsker(listed.bodies)
  if (asker === null) return nothing('no-question', `no skraft run asked a question on issue #${number}`)
  return asker === PLUGIN ? latestRun(codeHost, number) : nothing('other-workflow', `the last question on issue #${number} is another plugin's: this reply is not for ${PLUGIN}`)
}

/** The latest run of the issue, by the branches the remote holds. @param {any} codeHost @param {number} number */
const latestRun = async (codeHost, number) => {
  const listed = await codeHost.remoteBranches(RUN_BRANCHES)
  if (!listed.ok) return undecided('branches-unreadable', listed.reason)
  const branch = latestRunBranch(listed.branches, number)
  return branch === null ? undecided('run-branch-missing', `issue #${number} holds a ${PLUGIN} question, but the remote has no branch of a ${PLUGIN} run of #${number}`) : resumed(branch)
}
