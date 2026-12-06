import { readAnswerComment, readWords } from '../../domain/decisions/answer-comment.mjs'
import { writerAccess } from '../../domain/decisions/writer-access.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'
import { createDecide } from './decide-usecase.mjs'

/**
 * @typedef {import('./decide-usecase.mjs').DecideDeps & Parameters<typeof loadConfig>[0] & import('../config/forge.mjs').ForgeDeps} CommentAnswerDeps
 * @typedef {import('./decide-usecase.mjs').DecideOutcome} CommentAnswerOutcome
 */

/**
 * Comment answer — records a `/skraft-answer` reply a CI workflow read in a comment, without a
 * model: the comment is a reply, it answers the question the run waits on (or the one its key
 * names) as `decide` reads an answer, and its author has write access to the repository as the
 * forge answers when the reply is read. Anything else records nothing.
 * @param {CommentAnswerDeps} deps
 */
export const createCommentAnswer = (deps) => Object.freeze({
  /** @param {{ body: unknown, author: string }} request @returns {Promise<CommentAnswerOutcome>} */
  answer: (request) => answerComment(deps, request),
})

/** @param {CommentAnswerDeps} deps @param {{ body: unknown, author: string }} request @returns {Promise<CommentAnswerOutcome>} */
const answerComment = async (deps, { body, author }) => {
  const reply = readAnswerComment(body)
  if (!reply.ok) return { ok: false, slug: null, key: null, code: 'not-an-answer', reason: reply.reason }
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return { ok: false, slug: null, key: reply.key, code: 'config-invalid', reason: loaded.reason }
  const { codeHost } = await forgeAdapters(deps, loaded.config.forge)
  const confirmation = { by: 'pr-comment', author, confirm: async () => writerAccess(author, await codeHost.permissionOf(author)) }
  const decided = await createDecide({ ...deps, confirmation }).decide(await withReason(deps, reply))
  // Only a person's words go to the interpreter: answers that name their questions are read as written.
  return decided.code === 'invalid-answer' && reply.byIds !== true ? keptForInterpretation(deps, confirmation, { decided, author, body }) : decided
}

/** The most of a reply kept for its interpreter. */
const REPLY_LIMIT = 4000

/**
 * A reply to the architect's open questions that no line maps: kept, once its author is confirmed
 * a writer, for the interpreter the run dispatches when it resumes. A reply to any other question
 * is refused as decide read it.
 * @param {CommentAnswerDeps} deps @param {{ confirm: () => Promise<any> }} confirmation
 * @param {{ decided: CommentAnswerOutcome, author: string, body: unknown }} received @returns {Promise<CommentAnswerOutcome>}
 */
const keptForInterpretation = async (deps, confirmation, { decided, author, body }) => {
  const opened = await openActiveRun(deps, null)
  const question = opened.ok ? deriveRun(opened.journal.events).questions[/** @type {string} */ (decided.key)] : undefined
  if (!opened.ok || question?.kind !== 'architecture-questions' || question.answer !== null) return decided
  const confirmed = await confirmation.confirm()
  if (!confirmed.ok) return { ok: false, slug: opened.slug, key: question.key, code: confirmed.code, reason: confirmed.reason }
  await opened.journal.append('reply.received', { key: question.key, author, text: String(body).replace(/^\s*\/skraft-answer\s*/, '').slice(0, REPLY_LIMIT) })
  return { ok: true, slug: opened.slug, key: question.key, code: 'reply-to-interpret', reason: `${question.key}: the reply interpreter reads the reply when the run resumes` }
}

/**
 * A reply as the question it answers reads it: a refusal apart from its corrections; the JSON form as written.
 * @param {CommentAnswerDeps} deps @param {{ key: string | null, answer: string, reason?: string }} reply
 */
const withReason = async (deps, { key, answer, reason }) => {
  if (reason !== undefined) return { key, answer, reason }
  const opened = await openActiveRun(deps, null)
  if (!opened.ok) return { key, answer }
  const run = deriveRun(opened.journal.events)
  const question = key === null ? run.question : run.questions[key] ?? null
  return question === null ? { key, answer } : { key, ...readWords(question, answer) }
}
