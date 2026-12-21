/**
 * What one agent call cost, as the session's own `assistant.usage` events say it. `ctx.agent`
 * resolves the agent's text only, so the cost of a judgment is read from the events a sub-agent
 * emits (they carry an `agentId`; the main agent's carry none) while the call runs, the calls of
 * a conductor being one after the other. Copilot reports nano-AIU. A call with no event, or one
 * whose event holds no amount, has no usage: nothing is estimated.
 *
 * @typedef {{ model: string, cost: number, costUnit: 'nano-AIU' }} Usage
 * @typedef {{ type?: unknown, agentId?: unknown, data?: any }} UsageEvent
 * @typedef {{ onEvent: (event: UsageEvent) => void, measure: <T>(call: () => Promise<T>) => Promise<{ value: T, usage: Usage | null }> }} UsageMeter
 */

/** @param {{ settleMs?: number }} [options] settleMs: how long the events of a finished call may still arrive @returns {UsageMeter} */
export const createUsageMeter = ({ settleMs = 250 } = {}) => {
  const state = { seen: /** @type {any[] | null} */ (null) }
  return Object.freeze({
    onEvent: (event) => {
      if (state.seen !== null && event?.type === 'assistant.usage' && event.agentId !== undefined) state.seen.push(event.data ?? {})
    },
    measure: (call) => measured(state, settleMs, call),
  })
}

/** @param {{ seen: any[] | null }} state @param {number} settleMs @param {() => Promise<any>} call */
const measured = async (state, settleMs, call) => {
  const seen = /** @type {any[]} */ ([])
  state.seen = seen
  try {
    const value = await call()
    await new Promise((done) => setTimeout(done, settleMs))
    return { value, usage: usageOf(seen) }
  } finally {
    state.seen = null
  }
}

/** The total of the events, null when there is none or one holds no amount. @param {any[]} events @returns {Usage | null} */
const usageOf = (events) => {
  const amounts = events.map(({ copilotUsage, model }) => ({ cost: copilotUsage?.totalNanoAiu, model: model ?? copilotUsage?.model }))
  if (amounts.length === 0 || amounts.some(({ cost, model }) => !Number.isFinite(cost) || cost < 0 || typeof model !== 'string')) return null
  const dearest = amounts.reduce((best, one) => (one.cost > best.cost ? one : best))
  return { model: dearest.model, cost: amounts.reduce((sum, { cost }) => sum + cost, 0), costUnit: 'nano-AIU' }
}
