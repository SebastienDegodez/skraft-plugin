import { keptMessages, summaryOf, verdictOf } from '../../domain/review/kept-messages.mjs'
import { loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'

/**
 * The messages a merge keeps (#662): the stage of a pull request's review that calls no model
 * reads the pull request, its commits and its repository's merge settings from the forge, and
 * judges each message the merge would keep. Nothing is written on the forge; what a person reads
 * is the outcome's summary. The forge is the one skraft-config.json names, else the remote's: a
 * project with no configuration is checked too.
 * @typedef {import('../config/forge.mjs').ForgeDeps & Parameters<typeof loadConfig>[0]} KeptMessagesDeps
 * @param {KeptMessagesDeps} deps
 */
export const createKeptMessages = (deps) => Object.freeze({
  /** @param {{ pullRequest?: unknown }} request pullRequest: its number */
  check: (request) => check(deps, request),
})

const ASKED = 'a check takes the number of the pull request'
const NOT_KEPT_RIGHT = 'a message the merge keeps does not follow the convention: see the summary'

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/** @param {unknown} request */
const asked = (request) => request !== null && typeof request === 'object' && Object.keys(request).every((key) => key === 'pullRequest') && Number.isInteger(/** @type {any} */ (request).pullRequest) && /** @type {any} */ (request).pullRequest > 0

/** @param {KeptMessagesDeps} deps @param {any} request */
const check = async (deps, request) => {
  if (!asked(request)) return failed('invalid-request', ASKED)
  const loaded = await loadConfig(deps)
  const { codeHost } = await forgeAdapters(deps, loaded.ok ? loaded.config.forge : null)
  const pull = await codeHost.mergeMessages(request.pullRequest)
  if (!pull.ok) return failed('pull-request-unreadable', pull.reason)
  const messages = keptMessages(pull).map((message) => ({ ...message, verdict: verdictOf(message) }))
  const told = { messages, summary: summaryOf(pull.settings, messages) }
  return messages.every(({ verdict }) => verdict === 'ok') ? { ok: true, ...told } : { ...failed('messages-not-kept-right', NOT_KEPT_RIGHT), ...told }
}
