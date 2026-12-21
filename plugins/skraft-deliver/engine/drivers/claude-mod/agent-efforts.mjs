/**
 * The effort Claude Code is to send with the model requests of each subagent at work, by agentId:
 * a spawn takes a model and no effort (Claude Code 2.1.353), so the module's `turn.step` hook sets it.
 *
 * @typedef {{
 *   assign: (agentId: string, effort: string | null | undefined) => void,
 *   forget: (agentId: string) => void,
 *   apply: <T extends { agentId?: string }>(step: T) => T | (T & { effort: string }),
 * }} AgentEfforts
 */

/** @returns {AgentEfforts} */
export const createAgentEfforts = () => {
  /** @type {Map<string, string>} */
  const byAgent = new Map()
  return Object.freeze({
    assign: (agentId, effort) => {
      if (effort) byAgent.set(agentId, effort)
    },
    forget: (agentId) => void byAgent.delete(agentId),
    apply: (step) => withEffort(step, byAgent.get(step.agentId ?? '')),
  })
}

/** @template {{ agentId?: string }} T @param {T} step @param {string | undefined} effort @returns {T | (T & { effort: string })} */
const withEffort = (step, effort) => (effort === undefined ? step : { ...step, effort })
