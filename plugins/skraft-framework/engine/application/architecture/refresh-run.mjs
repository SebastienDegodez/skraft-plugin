import { designBranch } from '../../domain/architecture/concurrent-designs.mjs'
import { baseMove, REFRESHED, takeSubject } from '../../domain/architecture/refresh.mjs'
import { engineMessage, issueOf } from '../../domain/pipeline/commits.mjs'
import { DEFAULT_BASE_BRANCH, loadConfig } from '../config/bases.mjs'
import { COMPONENTS_FILE, designComponents } from './design-components.mjs'

/**
 * @typedef {import('../pipeline/run-questions.mjs').Context} Context
 * @typedef {import('../../domain/journal/run-state.mjs').RunState} RunState
 * @typedef {import('../../domain/journal/run-state.mjs').AskedQuestion} AskedQuestion
 * @typedef {{ ok: true } | { ok: false, conflict: true } | { ok: false, conflict?: false, code: string, reason: string }} Refreshed
 */

/**
 * A design run takes its base branch again, as a person answered REFRESH: the base branch origin
 * holds now is merged into the run's branch, the configuration it brings is read, the components
 * the documents may name are listed again, and the journal says where the run's bases are. A
 * base branch origin does not give, a merge Git refuses and a configuration that cannot be read
 * journal nothing: the next call takes the base branch again.
 * @param {Context} context its configuration becomes the one the base branch brings
 * @param {RunState} run @param {AskedQuestion} asked the question answered REFRESH
 * @returns {Promise<Refreshed>}
 */
export const refreshRun = async (context, run, asked) => {
  const taken = await takeBase(context, run)
  if (!taken.ok) return taken
  const config = await loadConfig(context.deps)
  if (!config.ok) return { ok: false, code: 'config-invalid', reason: config.reason }
  await context.deps.files.write(context.slug, COMPONENTS_FILE, JSON.stringify(await designComponents(context.deps), null, 2))
  await context.journal.append(REFRESHED, { key: asked.key, ...baseMove(run.base, taken.sha) })
  context.config = config.config
  return { ok: true }
}

/** @param {Context} context @param {RunState} run */
const takeBase = ({ deps, slug, config }, run) => deps.architectureRepository.take({
  own: designBranch(slug),
  base: config.baseBranch ?? DEFAULT_BASE_BRANCH,
  message: engineMessage(takeSubject(slug), issueOf(run.story)),
})
