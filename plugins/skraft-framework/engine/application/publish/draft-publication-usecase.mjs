import { CONFIG_FILE } from '../../domain/config/skraft-config.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { kindOf } from '../../domain/pipeline/run-kind.mjs'
import { CI, modeOf } from '../../domain/pipeline/run-mode.mjs'
import { draftAllowed, draftRefusal } from '../../domain/reporting/draft-publication.mjs'
import { loadConfig } from '../config/bases.mjs'
import { JournalConflict } from '../journal/run-journal.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'
import { loadWorkflow } from '../workflow/load-workflow.mjs'
import { following } from '../workflow/run-workflow.mjs'
import { publishPullRequest } from './pull-request.mjs'

/**
 * @typedef {Parameters<typeof openActiveRun>[0] & import('./pull-request.mjs').PublishDeps & import('../workflow/load-workflow.mjs').WorkflowDeps & Parameters<typeof loadConfig>[0]} DraftPublicationDeps
 * @typedef {{ ok: boolean, slug: string | null, code: string | null, reason: string }} DraftPublicationOutcome
 *   ok: the draft pull request is open with what the run has committed so far.
 */

/**
 * Draft publication — `skraft draft`: the branch of the active run pushed and its pull request
 * opened as a draft, or brought up to date, while the run waits on a person for a decision its
 * documents explain. It answers nothing: the question stays the person's. It publishes only where
 * the developer consented to publish in skraft-config.json, and always as a draft, whatever the
 * file says of drafts.
 * @param {DraftPublicationDeps} deps
 */
export const createDraftPublication = (deps) => Object.freeze({
  /** @returns {Promise<DraftPublicationOutcome>} */
  publish: () => publishDraft(deps),
})

/** @param {DraftPublicationDeps} deps @returns {Promise<DraftPublicationOutcome>} */
const publishDraft = async (deps) => {
  const opened = await openActiveRun(deps, null)
  if (!opened.ok) return refused(opened.outcome.slug, /** @type {string} */ (opened.outcome.code), opened.outcome.reason)
  const { slug, journal } = opened
  if (!draftAllowed(deriveRun(journal.events), modeOf(journal.events[0]) === CI)) return refused(slug, 'draft-not-allowed', draftRefusal(slug))
  return consented(following(deps, kindOf(journal.events[0])), { slug, journal })
}

/** @param {DraftPublicationDeps} deps @param {{ slug: string, journal: import('../journal/run-journal.mjs').OpenJournal }} run */
const consented = async (deps, { slug, journal }) => {
  const config = await loadConfig(deps)
  if (!config.ok) return refused(slug, 'config-invalid', config.reason)
  if (config.config.publish.pullRequest !== true) return refused(slug, 'publication-not-consented', NOT_CONSENTED)
  const loaded = await loadWorkflow(deps, { agents: false })
  if (!loaded.ok) return refused(slug, 'workflow-invalid', loaded.reason)
  return guarded(slug, () => publishPullRequest(deps, { slug, journal, workflow: loaded.workflow, config: asDraft(config.config) }))
}

const NOT_CONSENTED = `${CONFIG_FILE} does not set publish.pullRequest to true: skraft draft publishes nothing without that consent`

/** The configuration, its pull request a draft. @param {import('../../domain/config/skraft-config.mjs').SkraftConfig} config */
const asDraft = (config) => ({ ...config, publish: { ...config.publish, draft: true } })

/**
 * The publication, unless another writer changed the journal meanwhile.
 * @param {string} slug @param {() => ReturnType<typeof publishPullRequest>} publishing @returns {Promise<DraftPublicationOutcome>}
 */
const guarded = async (slug, publishing) => {
  try {
    const { published, reason } = await publishing()
    return published ? { ok: true, slug, code: null, reason } : refused(slug, 'not-published', retriedByDraft(reason))
  } catch (error) {
    if (!(error instanceof JournalConflict)) throw error
    return refused(slug, 'journal-changed', error.message)
  }
}

/** A publication that failed names the command that tries again: for a draft, this one. @param {string} reason */
const retriedByDraft = (reason) => reason.replaceAll('skraft publish', 'skraft draft')

/** @param {string | null} slug @param {string} code @param {string} reason @returns {DraftPublicationOutcome} */
const refused = (slug, code, reason) => ({ ok: false, slug, code, reason })
