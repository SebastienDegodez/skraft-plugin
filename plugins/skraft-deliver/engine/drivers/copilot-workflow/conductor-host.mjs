import { writeFile } from 'node:fs/promises'
import { takesInstruction } from '../../domain/decisions/questions.mjs'
import { UNFORESEEN_GUIDANCE } from '../../domain/decisions/unforeseen.mjs'

/**
 * ConductorHost on a Copilot dynamic workflow (`ctx`): the agents are `ctx.agent` calls, a
 * question is put in Copilot's own dialog (`session.ui`), an unforeseen incident is judged by an
 * agent of the session. Nothing here throws on the run path: a failure is an answer the
 * conductor reads (`ok: false`, `null`); only a cancellation is rethrown.
 *
 * @typedef {import('../../application/ports/conductor-host.mjs').ConductorHost} ConductorHost
 * @typedef {import('../../application/ports/run-steps.mjs').ConductorQuestion} ConductorQuestion
 * @typedef {import('../../application/ports/run-steps.mjs').ConductorDispatch} ConductorDispatch
 * @typedef {import('./usage-meter.mjs').UsageMeter} UsageMeter
 * @typedef {{
 *   runId: string, signal?: AbortSignal,
 *   agent: (prompt: string, options: object) => Promise<unknown>,
 *   step: (key: string, producer: () => Promise<any> | any) => Promise<any>,
 *   pause: (key: string) => Promise<void>, phase: (title: string) => void, log: (message: string) => void,
 *   session: any,
 * }} HostContext the part of the Copilot WorkflowContext the conductor's host uses
 */

/** The choice that opens a text field, for a question that takes an instruction. */
export const WRITE_ANSWER = 'Write my own answer'
const REFUSED = /not available|not found|not supported|unsupported|unknown|invalid|does not exist|does not support|not allowed|must be one of/i

/**
 * @param {{ ctx: HostContext, usage: UsageMeter, answerTool: string }} options
 *   answerTool: the MCP tool that answers a question when no dialog can (named in the log)
 * @returns {ConductorHost}
 */
export const createCtxConductorHost = ({ ctx, usage, answerTool }) => {
  const state = { phase: null, rounds: new Map() }
  return Object.freeze({
    run: (dispatch) => runAgent(ctx, dispatch),
    writeReply: (path, text) => writeFile(path, text, 'utf8'),
    ask: (question, context) => askPerson({ ctx, state, answerTool }, question, context?.refusal ?? null),
    judge: (question) => judgeIncident({ ctx, usage }, question),
    progress: (step) => showProgress(ctx, state, step),
  })
}

/**
 * Display only: the phase the run is in, once, and the step's own reason.
 * @param {HostContext} ctx @param {{ phase: string | null }} state @param {import('../../application/ports/run-steps.mjs').ConductorStep} step
 */
const showProgress = (ctx, state, step) => {
  if (typeof step.phase === 'string' && step.phase !== state.phase) {
    state.phase = step.phase
    ctx.phase(step.phase)
  }
  if (step.status !== 'dispatch' && step.reason) ctx.log(`${step.status}: ${step.reason}`)
}

// ---- agents ----

/** @param {HostContext} ctx @param {ConductorDispatch} dispatch */
const runAgent = async (ctx, dispatch) => {
  const name = await agentNamed(ctx, dispatch)
  if (name === null) return { ok: false, text: '', unavailable: true, error: `agent "${dispatch.qualified}" is not available in this Copilot session; install or enable the plugin` }
  for (const options of optionsFor(dispatch)) {
    const asked = await askAgent(ctx, name, dispatch, options)
    if (asked.refused === undefined) return asked.answer
  }
  return { ok: false, text: '', error: `${dispatch.qualified} could not be started on a model Copilot accepts; set models.<family>.copilot.model in skraft-config.json` }
}

/**
 * The session's name for the plugin's agent: its qualified name, as the session lists it; the
 * qualified name itself when the session cannot list. An agent of another plugin is never taken.
 * @param {HostContext} ctx @param {ConductorDispatch} dispatch @returns {Promise<string | null>}
 */
const agentNamed = async (ctx, { qualified }) => {
  const listed = await listAgents(ctx)
  if (listed === null) return qualified
  const found = listed.find((entry) => entry.id === qualified || entry.name === qualified)
  return found ? (found.id ?? found.name ?? null) : null
}

/** @param {HostContext} ctx @returns {Promise<Array<{ id?: string, name?: string }> | null>} */
const listAgents = async (ctx) => {
  try {
    const answer = await ctx.session?.rpc?.agent?.list?.({})
    return Array.isArray(answer?.agents) ? answer.agents : null
  } catch {
    return null
  }
}

/**
 * What each try asks, in order: every model planned, with the effort, then without it when Copilot
 * refuses the effort. Never the session's model in place of a planned one: when all are refused the
 * agent does not run. Only a dispatch that plans no model leaves it to the session.
 * @param {ConductorDispatch} dispatch
 */
const optionsFor = ({ model, models, effort }) => {
  const planned = models?.length ? models : [model]
  return planned.flatMap((name) => {
    const chosen = name ? { model: name } : {}
    return effort ? [{ ...chosen, reasoningEffort: effort }, chosen] : [chosen]
  })
}

/**
 * One call: its last message unchanged. A label of its own (the reply token) lets a resume replay it.
 * @param {HostContext} ctx @param {string} name @param {ConductorDispatch & { token?: string }} dispatch @param {object} options
 * @returns {Promise<{ answer: import('../../application/ports/agent-runner.mjs').AgentAnswer, refused?: true }>}
 */
const askAgent = async (ctx, name, dispatch, options) => {
  const label = labelOf(dispatch, options)
  try {
    return { answer: answerOf(dispatch, await ctx.agent(dispatch.prompt, { label, agent: name, ...options })) }
  } catch (error) {
    if (ctx.signal?.aborted === true) throw error
    return { answer: failed(dispatch), ...(refusedModel(error, options) ? { refused: true } : {}) }
  }
}

/** One label per try: a resume replays a call by its label. @param {ConductorDispatch & { token?: string }} dispatch @param {{ model?: string, reasoningEffort?: string }} options */
const labelOf = ({ agent, token }, { model, reasoningEffort }) => [agent, token, model ?? '(session model)', reasoningEffort].filter(Boolean).join(' ')

/** Only a non-blank text is an answer, and it is kept as it is. @param {ConductorDispatch} dispatch @param {unknown} text */
const answerOf = ({ agent }, text) => (typeof text === 'string' && text.trim() !== '' ? { ok: true, text } : { ok: false, text: '', error: `${agent} answered nothing` })

/** Whether Copilot refused the model or the effort asked, so that the next, plainer, options are tried. @param {unknown} error @param {object} options */
const refusedModel = (error, options) => Object.keys(options).length > 0 && REFUSED.test(String(error))

/** A fixed text: what Copilot said may hold paths or repository text. @param {ConductorDispatch} dispatch */
const failed = ({ agent }) => ({ ok: false, text: '', error: `${agent} failed: the Copilot agent call failed` })

// ---- a person's answer ----

/**
 * @typedef {{ ctx: HostContext, state: { rounds: Map<string, number> }, answerTool: string }} Asking
 * @param {Asking} asking @param {ConductorQuestion} question @param {string | null} refusal
 */
const askPerson = async (asking, question, refusal) => {
  const { ctx } = asking
  if (ctx.signal?.aborted === true) throw ctx.signal.reason ?? new DOMException('Workflow run was aborted', 'AbortError')
  if (refusal !== null) ctx.log(`The previous answer was refused: ${refusal}`)
  if (!canAsk(ctx)) return waitInChat(asking, question)
  const given = await inDialog(asking, question)
  if (given === null) ctx.log(`Not answered — ${question.text}`)
  return given
}

/** Whether the host declares a dialog (`capabilities.ui.elicitation`). @param {HostContext} ctx */
const canAsk = (ctx) => ctx.session?.capabilities?.ui?.elicitation === true

/** No dialog on this host: the question and how to answer it are logged, the run pauses. @param {Asking} asking @param {ConductorQuestion} question */
const waitInChat = async ({ ctx, answerTool }, question) => {
  ctx.log(`Waiting for you — ${question.text}`)
  ctx.log(`Options: ${question.options.join(' | ')}. Ask it with the native ask_user tool, answer it with ${answerTool} {key: ${question.key}, answer, reason?}, then resume this run (${ctx.runId}).`)
  await ctx.pause(`human-${question.key}`)
  return null
}

/**
 * The dialog, journaled once answered so that a resume never asks it twice; one dismissed is not
 * journaled and is asked again on a resume.
 * @param {Asking} asking @param {ConductorQuestion} question @returns {Promise<{ answer: unknown, reason: string | null } | null>}
 */
const inDialog = async ({ ctx, state }, question) => {
  const round = state.rounds.get(question.key) ?? 0
  state.rounds.set(question.key, round + 1)
  try {
    return await ctx.step(`human-answer-v1-${question.key}-${round}`, () => dismissable(putQuestion(ctx.session.ui, question)))
  } catch (error) {
    if (!(error instanceof Dismissed) && ctx.signal?.aborted === true) throw error
    return null
  }
}

/** A step's producer journals what it returns: a dismissed dialog throws instead, so it is asked again. @param {Promise<unknown>} asked */
const dismissable = async (asked) => {
  const given = await asked
  if (given === null) throw new Dismissed()
  return given
}

class Dismissed extends Error {}

/**
 * The exact text with the exact options; a question that takes an instruction adds a choice that
 * opens a text field; a refusal asks its reason in a text field. Nothing is reworded.
 * @param {{ select: (message: string, options: string[]) => Promise<unknown>, input: (message: string) => Promise<unknown> }} ui
 * @param {ConductorQuestion} question
 */
const putQuestion = async (ui, question) => {
  const writes = takesInstruction(/** @type {any} */ (question.kind))
  const chosen = await ui.select(question.text, writes ? [...question.options, WRITE_ANSWER] : [...question.options])
  if (writes && chosen === WRITE_ANSWER) return written(ui, question.text, null)
  return optionOf(ui, question, chosen)
}

/** @param {{ input: (message: string) => Promise<unknown> }} ui @param {ConductorQuestion} question @param {unknown} chosen */
const optionOf = async (ui, question, chosen) => {
  if (typeof chosen !== 'string' || !question.options.includes(chosen)) return null
  return question.refusals.includes(chosen) ? withReason(ui, question, chosen) : { answer: chosen, reason: null }
}

/** @param {{ input: (message: string) => Promise<unknown> }} ui @param {string} message @param {string | null} reason */
const written = async (ui, message, reason) => {
  const text = await ui.input(message)
  return typeof text === 'string' && text.trim() !== '' ? { answer: text, reason } : null
}

/** @param {{ input: (message: string) => Promise<unknown> }} ui @param {ConductorQuestion} question @param {string} refusal */
const withReason = async (ui, question, refusal) => {
  const reason = await ui.input(`${question.header}: why ${refusal}? Your reason goes back to the agent.`)
  return typeof reason === 'string' && reason.trim() !== '' ? { answer: refusal, reason } : null
}

// ---- an unforeseen incident ----

/** Fixed: the judgment is a model's, never a person's. */
const JUDGING = 'You judge one unforeseen incident of a skraft run, as the host session. This is a judgment, not a question to a person. ' +
  'Read the evidence the incident names, then choose exactly one action of the menu. ' +
  'Answer with JSON: {"answer": one option, "reason": a note of 1 to 500 characters on one line, needed only for RETRY_WITH_NOTE}.'

/** @param {ConductorQuestion} question */
const schemaOf = (question) => ({
  type: 'object', required: ['answer'],
  properties: { answer: { type: 'string', enum: [...question.options] }, reason: { type: 'string' } },
})

/**
 * The judgment of an agent of the session, with the usage its own calls reported; none when it
 * gives no valid action or the session reports no usage for it: the run pauses.
 * @param {{ ctx: HostContext, usage: UsageMeter }} host @param {ConductorQuestion} question
 */
const judgeIncident = async ({ ctx, usage }, question) => {
  const judged = await judgedOnce(ctx, usage, question)
  if (judged !== null) return judged
  ctx.log(`Waiting for host judgment — ${question.text}`)
  ctx.log(`${UNFORESEEN_GUIDANCE} Question ${question.key}; resume this run (${ctx.runId}) once it is answered.`)
  await ctx.pause(`judgment-${question.key}`)
  return null
}

/** @param {HostContext} ctx @param {UsageMeter} usage @param {ConductorQuestion} question */
const judgedOnce = async (ctx, usage, question) => {
  const prompt = `${JUDGING}\n\n${question.text}\nOptions: ${question.options.join(', ')}`
  try {
    const { value, usage: observed } = await usage.measure(() => ctx.agent(prompt, { label: `judge ${question.key}`, schema: schemaOf(question) }))
    return judgmentOf(question, value, observed)
  } catch (error) {
    if (ctx.signal?.aborted === true) throw error
    return null
  }
}

/** @param {ConductorQuestion} question @param {any} value @param {import('./usage-meter.mjs').Usage | null} observed */
const judgmentOf = (question, value, observed) => {
  if (observed === null || !question.options.includes(value?.answer)) return null
  return { answer: value.answer, ...(typeof value.reason === 'string' ? { reason: value.reason } : {}), ...observed }
}
