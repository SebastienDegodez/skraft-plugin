/**
 * Which model family each agent runs on, and the model and the reasoning effort each host gets
 * for it. A family is a tier (economy < standard < frontier, the only rank), a role whose tier
 * is built in (reviewer, researcher, implementer, planner; `tier` changes it), or a free family
 * that declares its `tier`. `inherit` leaves the choice to the host.
 *
 * @typedef {'claude-code' | 'copilot'} Host
 * @typedef {'economy' | 'standard' | 'frontier' | 'premium'} Tier
 * @typedef {'phase' | 'lens' | 'refuter' | 'worker' | 'rework'} AgentType
 *   rework: a phase agent's pass that fixes what a review or the engine sent back, or applies a
 *   person's answers; it runs on this type's family when that ranks below the agent's own (#669).
 * @typedef {'low' | 'medium' | 'high' | 'xhigh' | 'max'} Effort
 * @typedef {{ model?: string[], effort?: Effort }} HostSetting model: tried in order, the same effort for each
 * @typedef {{ tier?: Tier } & Partial<Record<Host, HostSetting>>} FamilySettings
 * @typedef {Readonly<Record<string, FamilySettings>>} Models
 * @typedef {{ family: string | null, effort: Partial<Record<Host, Effort>> }} Rule
 *   family: a family or `inherit`, null when the rule only sets an effort.
 * @typedef {{ default: string | null, types: Partial<Record<AgentType, Rule>>, agents: Record<string, Rule> }} Assign
 * @typedef {{ models: Models, assign: Assign }} ModelSettings
 * @typedef {'agent' | 'workflow' | 'type' | 'default' | 'escalation' | 'host' | 'rework'} FamilySource
 * @typedef {{ family: string | null, source: FamilySource }} Assignment family null: the host decides
 * @typedef {{ agent: string, type: AgentType, workflowFamily?: string | null }} AgentRef
 *   workflowFamily: what an ejected workflow names for it (`model=`, `@<family>`, `refuter=`).
 * @typedef {{ model?: string, models?: Partial<Record<Host, string[]>>, effort?: Partial<Record<Host, Effort>> }} DispatchModel
 */

export const HOSTS = Object.freeze(/** @type {Host[]} */ (['claude-code', 'copilot']))
export const TIERS = Object.freeze(/** @type {Tier[]} */ (['economy', 'standard', 'frontier', 'premium']))
/** The strongest tier an escalation reaches: premium only by an explicit assignment. */
const ESCALATION_CEILING = TIERS.indexOf('frontier')
export const AGENT_TYPES = Object.freeze(/** @type {AgentType[]} */ (['phase', 'lens', 'refuter', 'worker', 'rework']))
export const EFFORTS = Object.freeze(/** @type {Effort[]} */ (['low', 'medium', 'high', 'xhigh', 'max']))
/** The roles and the tier each one runs on unless `models.<role>.tier` says otherwise. */
export const ROLES = Object.freeze(/** @type {Readonly<Record<string, Tier>>} */ ({ reviewer: 'economy', researcher: 'economy', implementer: 'standard', planner: 'frontier' }))
/** The host decides: no model and no effort. */
export const INHERIT = 'inherit'
/** A family: a kebab-case word whose every part starts with a letter, so never a versioned model (`gpt-5.5`). */
export const FAMILY = /^[a-z][a-z0-9]*(?:-[a-z][a-z0-9]*)*$/
/** A model as a host is told its name: one word of letters, digits, ".", "_" and "-", the first a letter or a digit. */
export const MODEL_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/**
 * Layer 1, the plugin's defaults: each tier's models on each host, and who runs on what. Claude Code
 * takes aliases. Copilot takes versioned names (`client.listModels()`, Copilot CLI 1.0.130-1), tried
 * in order, Claude then GPT, ranked by Copilot's own price and category: a plan that lacks one gets
 * the next of the same tier.
 */
export const PLUGIN_DEFAULTS = Object.freeze({
  models: {
    economy: { 'claude-code': { model: 'haiku' }, copilot: { model: ['claude-haiku-5.5', 'gpt-6-luna', 'gpt-5.6-luna'] } },
    standard: { 'claude-code': { model: 'sonnet' }, copilot: { model: ['claude-sonnet-5.6', 'claude-sonnet-5.5', 'gpt-6.1-terra', 'gpt-6.1-sol'] } },
    frontier: { 'claude-code': { model: 'opus' }, copilot: { model: ['claude-opus-5.5', 'gpt-6.1-sol', 'gpt-6-sol'] } },
    premium: { 'claude-code': { model: 'fable' }, copilot: { model: ['claude-fable-5.2', 'claude-fable-5.1', 'gpt-6-astra'] } },
  },
  assign: {
    default: 'implementer',
    types: { lens: 'reviewer', worker: 'implementer', rework: 'standard' },
    agents: { 'deliver-solution-researcher': 'researcher', 'deliver-solution-architect': 'planner', 'deliver-pr-writer': 'economy', 'deliver-reply-interpreter': 'economy' },
  },
})

/** @param {string} family @returns {family is Tier} */
export const isTier = (family) => TIERS.includes(/** @type {Tier} */ (family))

/**
 * A family's tier: its own for a tier, its `tier` in models, a role's built-in one; null for a
 * family nothing ranks.
 * @param {string} family @param {Models} models @returns {Tier | null}
 */
export const tierOf = (family, models) => {
  if (isTier(family)) return family
  return ownOf(models, family)?.tier ?? ownOf(ROLES, family) ?? null
}

/**
 * The first family that applies: the agent's rule, the ejected workflow's, the type's, the
 * default; `inherit` or none leaves it to the host.
 * @param {AgentRef} ref @param {ModelSettings} settings @returns {Assignment}
 */
export const assignFamily = (ref, settings) => assignmentOf(firstNamed([...namedFamilies(ref, settings), ['default', settings.assign.default]]))

/**
 * The refuter's family: the agent's rule, the workflow's `refuter=`, the type's; else the tier it
 * escalates to.
 * @param {AgentRef} ref @param {Tier} escalated one tier above the strongest tier of the lenses it checks (escalatedTier)
 * @param {ModelSettings} settings @returns {Assignment}
 */
export const assignRefuter = (ref, escalated, settings) => {
  const named = firstNamed(namedFamilies(ref, settings))
  return named === undefined ? { family: escalated, source: 'escalation' } : assignmentOf(named)
}

/**
 * A rework's family: the rework type's when it ranks below the agent's own, which a rework never
 * goes above; the agent's own otherwise, and when either is the host's choice or unranked.
 * @param {Assignment} own @param {ModelSettings} settings @returns {Assignment}
 */
export const assignRework = (own, settings) => {
  const family = ownOf(settings.assign.types, 'rework')?.family
  if (family == null || family === INHERIT || own.family === null) return own
  const [lower, higher] = [tierOf(family, settings.models), tierOf(own.family, settings.models)]
  return lower !== null && higher !== null && TIERS.indexOf(lower) < TIERS.indexOf(higher) ? { family, source: 'rework' } : own
}

/** @typedef {[FamilySource, string | null | undefined]} Named */

/** @param {AgentRef} ref @param {ModelSettings} settings @returns {Named[]} */
const namedFamilies = ({ agent, type, workflowFamily = null }, { assign }) => [
  ['agent', ownOf(assign.agents, agent)?.family],
  ['workflow', workflowFamily],
  ['type', ownOf(assign.types, type)?.family],
]

/** @param {Named[]} candidates */
const firstNamed = (candidates) => candidates.find(([, family]) => family != null)

/** @param {Named | undefined} named @returns {Assignment} */
const assignmentOf = (named) => {
  if (named === undefined || named[1] === INHERIT) return { family: null, source: 'host' }
  return { family: /** @type {string} */ (named[1]), source: named[0] }
}

/**
 * A record's own entry, never one its prototype lends (`constructor`), and none for a key that
 * is no string.
 * @template T @param {Readonly<Record<string, T>>} record @param {string | null} key @returns {T | undefined}
 */
export const ownOf = (record, key) => new Map(Object.entries(record)).get(/** @type {string} */ (key))

/**
 * One tier above the strongest of these, frontier at most, premium included; a family no tier
 * ranks counts as economy.
 * @param {Array<Tier | null>} tiers @returns {Tier}
 */
export const escalatedTier = (tiers) => {
  const strongest = Math.max(0, ...tiers.map((tier) => TIERS.indexOf(/** @type {Tier} */ (tier))))
  return TIERS[Math.min(ESCALATION_CEILING, strongest + 1)]
}

/**
 * A family's model and effort for a host: its own, else its tier's, else none (the host decides).
 * @param {string} family @param {Host} host @param {Models} models
 * @returns {{ model: string[] | null, effort: Effort | null, source: { model: 'family' | 'tier' | 'host', effort: 'family' | 'tier' | 'host' } }}
 */
export const hostSettingOf = (family, host, models) => {
  const levels = settingLevels(family, host, models)
  const model = firstSetting(levels, 'model')
  const effort = firstSetting(levels, 'effort')
  return { model: /** @type {string[] | null} */ (model.value), effort: /** @type {Effort | null} */ (effort.value), source: { model: model.source, effort: effort.source } }
}

/** @param {string} family @param {Host} host @param {Models} models @returns {Array<['family' | 'tier', HostSetting | undefined]>} */
const settingLevels = (family, host, models) => {
  const tier = tierOf(family, models)
  return [['family', ownOf(models, family)?.[host]], ['tier', ownOf(models, tier)?.[host]]]
}

/**
 * @template {string} S @param {Array<[S, HostSetting | undefined]>} levels @param {'model' | 'effort'} key
 * @returns {{ value: unknown, source: S | 'host' }}
 */
const firstSetting = (levels, key) => {
  const found = levels.find(([, setting]) => setting?.[key] !== undefined)
  return found === undefined ? { value: null, source: 'host' } : { value: /** @type {HostSetting} */ (found[1])[key], source: found[0] }
}

/**
 * The effort a host gets: the agent's rule for that host, the type's, the family's, its tier's;
 * none without a family.
 * @param {AgentRef & { family: string }} ref @param {Host} host @param {ModelSettings} settings
 * @returns {{ effort: Effort | null, source: 'agent' | 'type' | 'family' | 'tier' | 'host' }}
 */
export const effortOf = ({ agent, type, family }, host, { models, assign }) => {
  const ruled = [['agent', ownOf(assign.agents, agent)?.effort[host]], ['type', ownOf(assign.types, type)?.effort[host]]].find(([, effort]) => effort !== undefined)
  if (ruled !== undefined) return { effort: /** @type {Effort} */ (ruled[1]), source: /** @type {'agent' | 'type'} */ (ruled[0]) }
  const { effort, source } = hostSettingOf(family, host, models)
  return { effort, source: source.effort }
}

/**
 * @typedef {{ model: string[] | null, effort: Effort | null, source: { model: 'family' | 'tier' | 'host', effort: 'agent' | 'type' | 'family' | 'tier' | 'host' } }} HostAssignment
 *   model null, effort null: the host decides.
 * @typedef {{ family: string | null, tier: Tier | null, source: FamilySource, hosts: Record<Host, HostAssignment> }} ResolvedAssignment
 *   what one agent runs on, each value with where it comes from: what the journal keeps, so
 *   that a resume replays it, and what doctor shows.
 */

/** @type {HostAssignment} */
const HOST_DECIDES = Object.freeze({ model: null, effort: null, source: Object.freeze({ model: 'host', effort: 'host' }) })

/**
 * The family's tier, and each host's models and effort, with their sources.
 * @param {AgentRef} ref @param {Assignment} assignment @param {ModelSettings} settings @returns {ResolvedAssignment}
 */
export const resolveAssignment = (ref, { family, source }, settings) => ({
  family,
  tier: tierOf(/** @type {string} */ (family), settings.models),
  source,
  hosts: /** @type {Record<Host, HostAssignment>} */ (Object.fromEntries(HOSTS.map((host) => [host, hostAssignmentOf(ref, family, host, settings)]))),
})

/** @param {AgentRef} ref @param {string | null} family @param {Host} host @param {ModelSettings} settings @returns {HostAssignment} */
const hostAssignmentOf = (ref, family, host, settings) => {
  if (family === null) return HOST_DECIDES
  const { model, source } = hostSettingOf(family, host, settings.models)
  const effort = effortOf({ ...ref, family }, host, settings)
  return { model, effort: effort.effort, source: { model: source.model, effort: effort.source } }
}

/**
 * What a dispatch says about its model: the family, each host's models and each host's effort,
 * each only when resolved; nothing when the host decides.
 * @param {ResolvedAssignment} assignment @returns {DispatchModel}
 */
export const dispatchOf = ({ family, hosts }) => {
  if (family === null) return {}
  const models = byHost(hosts, 'model')
  const effort = byHost(hosts, 'effort')
  return { model: family, ...(models === null ? {} : { models }), ...(effort === null ? {} : { effort }) }
}

/**
 * @param {Record<Host, HostAssignment>} hosts @param {'model' | 'effort'} key
 * @returns {Record<string, any> | null} each host's value, null when no host has one
 */
const byHost = (hosts, key) => {
  const entries = HOSTS.map((host) => [host, hosts[host][key]]).filter(([, value]) => value !== null)
  return entries.length === 0 ? null : Object.fromEntries(entries)
}
