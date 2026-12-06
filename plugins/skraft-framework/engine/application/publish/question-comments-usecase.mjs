import { CONFIG_FILE } from '../../domain/config/skraft-config.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { runBranch } from '../../domain/pipeline/ci-routes.mjs'
import { kindOf } from '../../domain/pipeline/run-kind.mjs'
import { CI, modeOf } from '../../domain/pipeline/run-mode.mjs'
import { answeredComment, catchAllOwners, questionComment, questionMarker } from '../../domain/reporting/question-comment.mjs'
import { waitingOn } from '../../domain/reporting/run-status.mjs'
import { keptScope } from '../architecture/kept-scope.mjs'
import { loadConfig } from '../config/bases.mjs'
import { forgeAdapters } from '../config/forge.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'
import { createDraftPublication } from './draft-publication-usecase.mjs'
import { pushedBranch } from './forge-writes.mjs'
import { storyLanguage } from './story-language.mjs'

/**
 * @typedef {import('./draft-publication-usecase.mjs').DraftPublicationDeps} QuestionDeps
 * @typedef {import('../journal/run-journal.mjs').OpenJournal} OpenJournal
 * @typedef {import('../../domain/reporting/question-comment.mjs').PostedQuestion} PostedQuestion
 * @typedef {import('../../domain/reporting/question-comment.mjs').Place} Place
 * @typedef {{ ok: boolean, slug: string | null, on: Place | null, url: string | null, code: string | null, reason: string }} QuestionOutcome
 *   on, url: where the question the run waits on is asked; null when it asks none in a comment.
 * @typedef {{ slug: string, journal: OpenJournal, codeHost: import('../ports/code-host.mjs').CodeHost }} OnForge
 */

/**
 * Question comments — in CI nobody answers in a chat. After each step of a CI run, each question a
 * person answered since gets its comment rewritten to say so, and the question the run waits on,
 * if any, is asked in a comment of its own: on the run's issue while its branch holds no commit
 * past its base (a forge opens no pull request without one), its branch pushed so that the job of
 * the reply resumes on it; else on its draft pull request, opened or brought up to date. A
 * question asked once is not asked again. A developer's run is left to its host.
 * @param {QuestionDeps} deps
 */
export const createQuestionComments = (deps) => Object.freeze({
  /** @returns {Promise<QuestionOutcome>} */
  follow: () => follow(deps),
})

/** @param {QuestionDeps} deps @returns {Promise<QuestionOutcome>} */
const follow = async (deps) => {
  const opened = await openActiveRun(deps, null)
  if (!opened.ok) return outcome(true, opened.outcome.slug, { reason: `no run to ask for: ${opened.outcome.reason}` })
  const { slug, journal } = opened
  if (modeOf(journal.events[0]) !== CI) return outcome(true, slug, { reason: `${slug} was not started in CI: its questions are asked in the developer's host` })
  const forge = await consentedForge(deps, slug)
  if ('code' in forge) return outcome(false, slug, forge)
  const run = { slug, journal, codeHost: forge.codeHost }
  await markAnswered(deps, run)
  return askPending(deps, run)
}

/** @param {boolean} ok @param {string | null} slug @param {{ code?: string | null, reason: string, on?: Place | null, url?: string | null }} said @returns {QuestionOutcome} */
const outcome = (ok, slug, { code = null, reason, on = null, url = null }) => ({ ok, slug, on, url, code, reason })

const NOT_CONSENTED = `${CONFIG_FILE} does not set publish.pullRequest to true: a CI run asks nothing in a comment without that consent`

/** The code host of the run's forge, where the repository consented to publish. @param {QuestionDeps} deps @param {string} slug */
const consentedForge = async (deps, slug) => {
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return { code: 'config-invalid', reason: loaded.reason }
  if (loaded.config.publish.pullRequest !== true) return { code: 'publication-not-consented', reason: NOT_CONSENTED }
  return { codeHost: (await forgeAdapters(deps, loaded.config.forge)).codeHost }
}

/** @param {QuestionDeps} deps @param {OnForge} run @returns {Promise<QuestionOutcome>} */
const askPending = async (deps, run) => {
  const state = deriveRun(run.journal.events)
  const waiting = waitingOn(state)
  if (waiting === null) return outcome(true, run.slug, { reason: `${run.slug} waits on no person` })
  const question = { ...waiting, ...laidOut(/** @type {any} */ (state.question)) }
  const posted = run.journal.events.find((event) => event.type === 'question.posted' && event.key === question.key)
  if (posted) return outcome(true, run.slug, { on: posted.on, url: posted.url, reason: `already asked: ${posted.url}` })
  return (await committed(deps, run.journal)) ? askOnDraft(deps, run, question) : askOnIssue(deps, run, question)
}

/** What the question is about, which its comment lays out: its facts, the block of its step. @param {{ facts?: object, block?: object }} asked */
const laidOut = ({ facts, block }) => ({ ...(facts ? { facts } : {}), ...(block ? { block } : {}) })

/** Whether the run's branch holds a commit past its base. @param {QuestionDeps} deps @param {OpenJournal} journal */
const committed = async (deps, journal) => {
  const { base } = deriveRun(journal.events)
  const root = base.find(({ repository }) => repository === '.') ?? base[0]
  return root === undefined || (await deps.sourceControl.head('.')) !== root.sha
}

/** @param {QuestionDeps} deps @param {OnForge} run @param {PostedQuestion} question */
const askOnIssue = async (deps, run, question) => {
  const branch = await run.codeHost.currentBranch()
  const pushed = branch === null ? { ok: false, reason: 'the working copy is on no branch' } : await pushedBranch(run.journal, run.codeHost, branch)
  if (!pushed.ok) return outcome(false, run.slug, { code: 'not-pushed', reason: pushed.reason })
  return post(deps, run, { question, on: 'issue', number: /** @type {any} */ (keptScope(run.journal)).root.number })
}

/** The draft opened or brought up to date, which writes to the journal; the question then asked there. @param {QuestionDeps} deps @param {OnForge} run @param {PostedQuestion} question */
const askOnDraft = async (deps, run, question) => {
  const drafted = await createDraftPublication(deps).publish()
  if (!drafted.ok) return outcome(false, run.slug, { code: drafted.code, reason: drafted.reason })
  const reopened = await openActiveRun(deps, run.slug)
  if (!reopened.ok) return outcome(false, run.slug, { code: reopened.outcome.code, reason: reopened.outcome.reason })
  const number = reopened.journal.events.findLast((event) => ['pull-request.opened', 'pull-request.updated'].includes(event.type))?.number
  return post(deps, { ...run, journal: reopened.journal }, { question, on: 'pull-request', number })
}

/** @param {QuestionDeps} deps @param {OnForge} run @param {{ question: PostedQuestion, on: Place, number: number }} place */
const post = async (deps, run, { question, on, number }) => {
  const told = { mentions: await mentionsFor(deps, run.codeHost, number), language: await languageOf(deps, run) }
  const kept = await keep(deps, run, { on, number, key: question.key, url: null, body: questionComment({ ...question, branch: branchOf(run) }, on, told) })
  if (!kept.ok) return outcome(false, run.slug, { code: 'not-asked', reason: kept.reason })
  await run.journal.append('question.posted', { key: question.key, on, number, url: kept.url })
  return outcome(true, run.slug, { on, url: kept.url, reason: `asked on #${number}: ${kept.url}` })
}

/**
 * Who a new question mentions so that a notification reaches them: the assignees of the issue or
 * pull request it is asked on, else the owners of the catch-all of the file the forge names them in.
 * @param {QuestionDeps} deps @param {import('../ports/code-host.mjs').CodeHost} codeHost @param {number} number
 */
const mentionsFor = async (deps, codeHost, number) => {
  const assigned = await codeHost.assignees(number)
  if (assigned.length > 0) return assigned.map((login) => `@${login}`)
  return codeHost.ownersFile === null ? [] : catchAllOwners(await deps.workspace.read(codeHost.ownersFile))
}

/** Rewrites the comment of each question posted and answered since, once. @param {QuestionDeps} deps @param {OnForge} run */
const markAnswered = async (deps, run) => {
  const questions = deriveRun(run.journal.events).questions
  const marked = new Set(run.journal.events.filter(({ type }) => type === 'question.marked').map(({ key }) => key))
  const posted = run.journal.events.filter(({ type, key }) => type === 'question.posted' && questions[key]?.answer && !marked.has(key))
  for (const { key, on, number, url } of posted) {
    const asked = questions[key]
    const kept = await keep(deps, run, { on, number, key, url, body: answeredComment({ ...asked, branch: branchOf(run) }, String(asked.answer), asked.author ?? null, await languageOf(deps, run)) })
    if (kept.ok) await run.journal.append('question.marked', { key, url: kept.url })
  }
}

/** The story's language, which its question comments are written in. @param {QuestionDeps} deps @param {OnForge} run */
const languageOf = (deps, run) => storyLanguage(deps, run.slug, deriveRun(run.journal.events))

/** The branch of the run, which its question comments name. @param {{ slug: string, journal: OpenJournal }} run */
const branchOf = ({ slug, journal }) => runBranch(kindOf(journal.events[0]), slug)

/**
 * Posts or rewrites the comment of one question, on the issue or the pull request.
 * @param {QuestionDeps} deps @param {OnForge} run @param {{ on: Place, number: number, key: string, url: string | null, body: string }} comment
 */
const keep = async (deps, { slug, journal, codeHost }, { on, number, key, url, body }) => {
  await deps.files.write(slug, 'publish/question.md', body)
  await deps.files.write(slug, 'publish/question.json', JSON.stringify({ text: body }))
  const request = { number, marker: questionMarker(branchOf({ slug, journal }), key), url, body, bodyFile: deps.files.location(slug, 'publish/question.md'), requestFile: deps.files.location(slug, 'publish/question.json') }
  return on === 'pull-request' ? codeHost.keepPullRequestComment(request) : codeHost.keepIssueComment(request)
}
