/**
 * RunSteps — the operations a host conductor asks of a run, one at a time. A driver implements
 * it over the engine: in process, or through `drivers/cli/step.mjs`, which prints what each
 * operation hands back as one JSON line. The conductor holds no engine of its own.
 *
 * @typedef {{
 *   agent: string, qualified: string, model: string | null, models?: string[], effort?: string | null,
 *   prompt: string, brief: string, reply: string,
 * }} ConductorDispatch
 *   qualified: the agent's name with its plugin, the only agent to start; prompt: what it is
 *   started with; brief, reply: absolute paths; model: the one planned, the first of `models`, the
 *   names of its tier a host that refuses one tries in order.
 * @typedef {{
 *   status: string, slug: string | null, phase: string | null, code: string | null, reason: string,
 *   dispatches: ConductorDispatch[], then: string | null, paused?: boolean,
 * }} ConductorStep
 *   what `start`, `next` and `record` hand back (the engine's LoopStep). paused: set by the
 *   conductor on a step it returns with its question or dispatch unanswered.
 * @typedef {{ key: string, kind: string, text: string, options: string[], refusals: string[], header: string }} ConductorQuestion
 * @typedef {{
 *   key: string, answer: unknown, reason?: string | null, by: 'host' | 'host-llm',
 *   model?: string, cost?: number, costUnit?: string,
 * }} ConductorAnswer
 *   by `host`: a person's answer, given in a dialog the conductor opened; by `host-llm`: the
 *   judgment of the host's model on an unforeseen incident, with the usage it observed.
 * @typedef {{ ok: boolean, slug: string | null, key: string | null, code: string | null, reason: string }} AnswerOutcome
 *   the engine's refusal codes the conductor reads: `invalid-answer`, `human-required`,
 *   `invalid-judgment`.
 * @typedef {{
 *   start: (args: Record<string, unknown>) => Promise<ConductorStep>,
 *   next: () => Promise<ConductorStep>,
 *   record: () => Promise<ConductorStep>,
 *   status: () => Promise<{ question: ConductorQuestion | null } & Record<string, unknown>>,
 *   answer: (decision: ConductorAnswer) => Promise<AnswerOutcome>,
 *   setup: (args: Record<string, unknown>) => Promise<{ ok?: boolean, questions?: Array<{ key: string, text: string, options: string[] }> } & Record<string, unknown>>,
 * }} RunSteps
 */
export {}
