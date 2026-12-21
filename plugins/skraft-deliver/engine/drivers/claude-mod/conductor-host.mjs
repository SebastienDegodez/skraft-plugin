import { askPerson } from './person-dialog.mjs'
import { JUDGE_AGENT, JUDGE_MODEL, judgePrompt, parseJudgment } from './judge.mjs'

/**
 * The ConductorHost of the Claude Code mod, on `$` functions handed in by the module: a subagent
 * per dispatch (its answer is its own `turn.complete`), the reply written unchanged, a person asked
 * in `$.ui.ask`, an unforeseen incident judged by a small general agent. Free of Node and of `import()`.
 *
 * @typedef {import('../../application/ports/conductor-host.mjs').ConductorHost} ConductorHost
 * @typedef {import('./answer-book.mjs').AnswerBook} AnswerBook
 * @typedef {import('./person-dialog.mjs').AskDialog} AskDialog
 * @typedef {{ prompt: string, subagentType: string, description: string, model?: string }} SpawnArgs
 * @typedef {{ agentId?: string, deny?: string, model?: string }} SpawnResult
 * @typedef {{
 *   spawn: (args: SpawnArgs) => Promise<SpawnResult>,
 *   answers: AnswerBook,
 *   efforts: import('./agent-efforts.mjs').AgentEfforts,
 *   ask: AskDialog,
 *   write: (path: string, text: string) => Promise<unknown>,
 *   sessionCostUsd: () => Promise<number | null>,
 *   show: (line: string) => void,
 * }} ModHost
 */

/** @param {ModHost} host @returns {ConductorHost} */
export const createModConductorHost = (host) => Object.freeze({
  run: (dispatch) => runAgent(host, dispatch),
  writeReply: async (path, text) => void (await host.write(path, text)),
  ask: (question, context) => askPerson(host.ask, question, context),
  judge: (question) => judged(host, question),
  progress: (step) => host.show(progressLine(step)),
})

/**
 * One subagent of a spawn: its started id, its turn and the session cost it added; null when the
 * host did not start it (refused, or rejected twice), with the host's words.
 * @typedef {{ turn: import('./answer-book.mjs').TurnComplete, spawned: SpawnResult, costUsd: number | undefined } | { refused: string }} Ran
 * @param {ModHost} host @param {SpawnArgs} args @param {string | null} [effort] @returns {Promise<Ran>}
 */
const spawnAndWait = async (host, args, effort) => {
  const before = await host.sessionCostUsd()
  const spawned = await spawnTwice(host.spawn, args)
  if (spawned === null || typeof spawned.deny === 'string' || typeof spawned.agentId !== 'string') return { refused: spawned?.deny ?? `${args.subagentType} was not started` }
  const turn = await answerOn(host, spawned.agentId, effort)
  return { turn, spawned, costUsd: costSpent(before, await host.sessionCostUsd()).costUsd }
}

/** The agent's turn; its model requests go out on the effort of its dispatch meanwhile. @param {ModHost} host @param {string} agentId @param {string | null | undefined} effort */
const answerOn = async ({ answers, efforts }, agentId, effort) => {
  efforts.assign(agentId, effort)
  const turn = await answers.wait(agentId)
  efforts.forget(agentId)
  return turn
}

/** @param {{ reason?: string }} turn */
const reasonOf = (turn) => turn.reason

/**
 * @param {ModHost} host @param {import('../../application/ports/run-steps.mjs').ConductorDispatch} dispatch
 * @returns {Promise<import('../../application/ports/agent-runner.mjs').AgentAnswer>}
 */
const runAgent = async (host, { qualified, agent, prompt, model, effort }) => {
  const ran = await spawnAndWait(host, { prompt, subagentType: qualified, description: agent, ...(model ? { model } : {}) }, effort)
  if ('refused' in ran) return { ok: false, text: '', unavailable: true, error: ran.refused }
  const { turn, spawned, costUsd } = ran
  const ok = reasonOf(turn) === 'answer'
  return { ok, text: turn.answer ?? '', model: spawned.model ?? model ?? null, ...(costUsd === undefined ? {} : { costUsd }), ...failure(qualified, turn) }
}

/** What an answer that did not end on its answer says; a turn a person stopped is interrupted. @param {string} qualified @param {{ reason?: string }} turn */
const failure = (qualified, turn) => (reasonOf(turn) === 'answer'
  ? {}
  : { error: `${qualified} ended: ${reasonOf(turn)}`, ...(reasonOf(turn) === 'aborted' ? { interrupted: true } : {}) })

/** Asked once more when the spawn rejects (one spawn of many rejected while the others started, Claude Code 2.1.316). @param {ModHost['spawn']} spawn @param {SpawnArgs} args @returns {Promise<SpawnResult | null>} */
const spawnTwice = async (spawn, args) => (await spawnOnce(spawn, args)) ?? spawnOnce(spawn, args)

/** @param {ModHost['spawn']} spawn @param {SpawnArgs} args @returns {Promise<SpawnResult | null>} */
const spawnOnce = async (spawn, args) => {
  try {
    return await spawn(args)
  } catch {
    return null
  }
}

/** The session cost the agent added, when both readings are known and it did not fall. @param {number | null} before @param {number | null} after */
const costSpent = (before, after) => (before !== null && after !== null && after >= before ? { costUsd: after - before } : {})

/**
 * What the judge observed of itself: its model from the spawn, its cost from the session cost
 * before and after. Either unknown gives no judgment, so the incident stays paused.
 * @param {ModHost} host @param {import('../../application/ports/run-steps.mjs').ConductorQuestion} question
 * @returns {Promise<import('../../application/ports/conductor-host.mjs').Judgment | null>}
 */
const judged = async (host, question) => {
  const ran = await spawnAndWait(host, { prompt: judgePrompt(question), subagentType: JUDGE_AGENT, description: 'skraft incident judge', model: JUDGE_MODEL })
  if ('refused' in ran || reasonOf(ran.turn) !== 'answer') return null
  const read = parseJudgment(ran.turn.answer ?? '', question.options)
  const { model } = ran.spawned
  if (read === null || typeof model !== 'string' || ran.costUsd === undefined) return null
  return { ...read, model, cost: ran.costUsd, costUnit: 'USD' }
}

/** @param {import('../../application/ports/run-steps.mjs').ConductorStep} step */
const progressLine = ({ status, phase, dispatches }) => {
  if (status === 'dispatch') return `${phase ?? 'run'}: ${dispatches.map(({ agent }) => agent).join(', ')}`
  return `${phase ?? 'run'}: ${status}`
}
