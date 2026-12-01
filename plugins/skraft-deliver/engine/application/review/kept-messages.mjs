import { PR_MESSAGES, keptMessages, summaryOf, verdictOf } from '../../domain/review/kept-messages.mjs'
import { installWorkflow } from '../architecture/ci-install.mjs'

/**
 * The messages a merge keeps (#662): the review's stage that calls no model reads the pull
 * request, its commits and its repository's merge settings from the forge, and judges each
 * message the merge would keep. Nothing is written on the forge; what a person reads is the
 * outcome's summary. Its workflow is put in a project as the delivery's is (ci-install.mjs), in a
 * file of its own.
 * @param {any} deps the forge's reading of a pull request (mergeMessages)
 */
export const createKeptMessages = (deps) => Object.freeze({
  /** @param {{ pullRequest?: unknown }} request pullRequest: its number */
  check: (request) => check(deps, request),
  /** @param {{ check?: boolean, force?: boolean }} [request] */
  install: (request = {}) => installWorkflow(deps, PR_MESSAGES, request),
})

const ASKED = 'a check takes the number of the pull request'
const NOT_KEPT_RIGHT = 'a message the merge keeps does not follow the convention: see the summary'

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/** @param {unknown} request */
const asked = (request) => request !== null && typeof request === 'object' && Object.keys(request).every((key) => key === 'pullRequest') && Number.isInteger(/** @type {any} */ (request).pullRequest) && /** @type {any} */ (request).pullRequest > 0

/** @param {any} deps @param {any} request */
const check = async (deps, request) => {
  if (!asked(request)) return failed('invalid-request', ASKED)
  const pull = await deps.mergeMessages.of(request.pullRequest)
  if (!pull.ok) return failed('pull-request-unreadable', pull.reason)
  const messages = keptMessages(pull).map((message) => ({ ...message, verdict: verdictOf(message) }))
  const told = { messages, summary: summaryOf(pull.settings, messages) }
  return messages.every(({ verdict }) => verdict === 'ok') ? { ok: true, ...told } : { ...failed('messages-not-kept-right', NOT_KEPT_RIGHT), ...told }
}
