import { consentsAsked, unsettledConsents } from '../../domain/decisions/consents.mjs'
import { isFrontend } from '../../domain/reporting/visuals.mjs'
import { forgeMissing } from '../config/forge.mjs'
import { CONFIG_FILE, LOCAL_CONFIG_FILE } from '../../domain/config/skraft-config.mjs'
import { DESIGN, kindOf } from '../../domain/pipeline/run-kind.mjs'

/**
 * What stops a run before its first agent: a configuration nobody settled, or a forge out of this
 * machine's reach that the run would publish on. `/skraft-init` settles the consents once, before
 * any run, so that no run stops to ask; a machine a developer has still to fix is a refusal, not a
 * question, for the same reason.
 *
 * @typedef {import('./run-pipeline-usecase.mjs').Context} Context
 * @typedef {import('./active-run.mjs').RunOutcome} RunOutcome
 * @typedef {import('../../domain/decisions/consents.mjs').ConsentKey} ConsentKey
 * @typedef {import('../../domain/decisions/consents.mjs').ConsentState} ConsentState
 */

/** What the developer runs to settle the configuration. */
const SETTLE = 'run /skraft-init'

/** @param {Context} context @returns {Promise<RunOutcome | null>} null: the run may start */
export const cannotStart = async (context) => configurationIncomplete(context)
  ?? await forgeOutOfReach(context)

/** @param {Context} context @returns {RunOutcome | null} null: the configuration is settled */
const configurationIncomplete = (context) => {
  const unsettled = unsettledConsents(context.config.publish, consentsAsked(publicationsOf(context))).map(stateLine)
  if (unsettled.length === 0) return null
  return { status: 'refused', slug: context.slug, phase: null, code: 'configuration-incomplete', reason: `${settleIn(context)} (${unsettled.join(', ')})` }
}

/**
 * What the developer does to settle the consents: a design asks no team file, so its working copy
 * may keep them in the developer's own.
 * @param {Context} context
 */
const settleIn = ({ journal, teamFile }) => (kindOf(journal.events[0]) === DESIGN && !teamFile
  ? `a design needs no ${CONFIG_FILE}, only the publication consent: ${SETTLE} to keep it in ${LOCAL_CONFIG_FILE}`
  : `skraft is not initialised: ${SETTLE}`)

/** Why one consent is not settled. @param {{ key: ConsentKey, state: ConsentState }} unsettled */
const stateLine = ({ key, state }) => `publish.${key} ${state === 'outdated' ? 'answers an earlier question' : 'is unanswered'}`

/**
 * What the run's workflow publishes: a node whose `when` the configuration does not meet asks for
 * no consent, since the run never reaches it.
 * @param {Context} context @returns {Array<string | null>}
 */
const publicationsOf = ({ loaded, config }) => Object.values(loaded.workflow.nodes)
  .filter((node) => isPublication(node) && (node.when !== 'frontend' || config.components.some(isFrontend)))
  .map((node) => node.publish)

/** @param {import('../../domain/workflow/workflow.mjs').WorkflowNode} node */
// Stryker disable next-line ConditionalExpression: a node that is no publication publishes nothing, so it asks for no consent either way
const isPublication = (node) => node.kind === 'publish'

/**
 * The forge a publication of the run would open its pull request on, out of this machine's reach:
 * the run spends no agent on work it cannot publish. A consent nobody accepted asks for no forge.
 * @param {Context} context @returns {Promise<RunOutcome | null>}
 */
const forgeOutOfReach = async (context) => {
  if (!publishesPullRequest(context) || context.config.publish.pullRequest !== true) return null
  const missing = await forgeMissing(context.deps, context.config.forge)
  if (missing === null) return null
  return { status: 'refused', slug: context.slug, phase: null, code: 'forge-unreachable', reason: `${missing}. Fix it, then start the run again.` }
}

/** @param {Context} context */
const publishesPullRequest = (context) => publicationsOf(context).includes('pull-request')
