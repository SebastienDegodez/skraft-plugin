// A simulated Copilot workflow context: ctx.agent, ctx.step (journaled by key; a producer that
// throws journals nothing), ctx.pause, ctx.log, ctx.phase and a joined session whose person answers
// each dialog in turn. The "model" is scripted.
export const fakeCtx = ({ agent = async () => 'reply', answers = [], elicitation = true, agents = null, journal = new Map() } = {}) => {
  const calls = { agent: [], dialogs: [], logs: [], phases: [], pauses: [] }
  const next = async (dialog) => {
    calls.dialogs.push(dialog)
    const given = answers.shift()
    return typeof given === 'function' ? given() : given ?? null
  }
  const ctx = {
    runId: 'run-1',
    agent: async (prompt, options) => { calls.agent.push({ prompt, options }); return agent(prompt, options) },
    step: async (key, producer) => {
      if (journal.has(key)) return journal.get(key)
      const value = await producer()
      journal.set(key, value)
      return value
    },
    pause: async (key) => { calls.pauses.push(key) },
    log: (message) => calls.logs.push(message),
    phase: (title) => calls.phases.push(title),
    session: {
      capabilities: { ui: { elicitation } },
      ui: { select: (message, options) => next({ kind: 'select', message, options }), input: (message) => next({ kind: 'input', message }) },
      rpc: { agent: { list: async () => { if (agents === null) throw new Error('no list'); return { agents } } } },
    },
  }
  return { ctx, calls, journal }
}

export const usageEvent = (model, nano, agentId = 'sub-1') => ({ type: 'assistant.usage', agentId, data: { model, copilotUsage: { totalNanoAiu: nano } } })
