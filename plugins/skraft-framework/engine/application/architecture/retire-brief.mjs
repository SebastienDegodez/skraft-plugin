import { deriveRun } from '../../domain/journal/run-state.mjs'
import { engineMessage, issueOf } from '../../domain/pipeline/commits.mjs'
import { commitRefusal } from '../pipeline/refused-commits.mjs'
import { regularFile } from '../shared/workspace-reading.mjs'

/**
 * The brief a delivery relied on, retired from its working branch before its pull request: once the
 * story is delivered no run reads it again, Git keeps it, and the briefs of the base branch stay
 * those of the work still to deliver. The documents it cites stay. Once; a branch that no longer
 * holds it publishes as it is.
 *
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 */

/** What the commit of the removal says. @param {string} slug */
const retireSubject = (slug) => `docs(${slug}): retire the architecture brief this story delivers`

/**
 * Retires the brief the run accepted; why Git refused the removal, null once there is nothing left to retire.
 * @param {Pick<Context, 'deps' | 'slug' | 'journal'>} context @param {string} step the node that publishes
 * @returns {Promise<Awaited<ReturnType<typeof commitRefusal>> | null>}
 */
export const retireBrief = async ({ deps, slug, journal }, step) => {
  const path = toRetire(journal.events)
  if (path === null || (await regularFile(deps.workspace, path)) === null) return null
  const retired = await deps.sourceControl.retireFiles('.', [path], engineMessage(retireSubject(slug), issueOf(deriveRun(journal.events).story)))
  if (!retired.ok) return commitRefusal({ deps, journal, slug, step }, retired)
  await journal.append('architecture.retired', { path })
  return null
}

/** The brief the run accepted, a delivery accepting one at most, while it is not retired; null otherwise. @param {Context['journal']['events']} events */
const toRetire = (events) => {
  const accepted = events.find((event) => event.type === 'architecture.accepted')
  return accepted === undefined || events.some((event) => event.type === 'architecture.retired') ? null : accepted.path
}
