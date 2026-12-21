/**
 * ConductorHost — what the host session does for a host conductor: starts an agent, saves its
 * reply, asks a person, judges an incident, shows progress. A driver implements it (the Claude
 * Code mod, the Copilot extension); the conductor never starts a program nor opens a dialog of
 * its own.
 *
 * @typedef {import('./agent-runner.mjs').AgentAnswer} AgentAnswer
 * @typedef {import('./run-steps.mjs').ConductorDispatch} ConductorDispatch
 * @typedef {import('./run-steps.mjs').ConductorQuestion} ConductorQuestion
 * @typedef {import('./run-steps.mjs').ConductorStep} ConductorStep
 * @typedef {{ answer: unknown, reason: string | null }} PersonAnswer
 * @typedef {{ answer: string, reason?: string, model: string, cost: number, costUnit: string }} Judgment
 *   what the host's model observed of its own judgment, never a session total.
 * @typedef {{
 *   run: (dispatch: ConductorDispatch) => Promise<AgentAnswer>,
 *   writeReply: (path: string, text: string) => Promise<void>,
 *   ask: (question: ConductorQuestion, context?: { refusal: string | null }) => Promise<PersonAnswer | null>,
 *   judge: (question: ConductorQuestion) => Promise<Judgment | null>,
 *   progress: (step: ConductorStep) => Promise<void> | void,
 * }} ConductorHost
 *   run: starts the agent `dispatch.qualified` with `dispatch.prompt` and waits for its last
 *   message (one agent at a time). writeReply: saves that text, unchanged, to the reply path.
 *   ask: null when the dialog was dismissed or the host has none; refusal: what the engine said
 *   of the previous answer to this question, null on the first round. judge: the host's model
 *   chooses one action of an unforeseen incident; null when it gives none. progress: display only.
 */
export {}
