/**
 * The host conductor: code, not a model, conducts the standalone run's protocol. It starts the
 * agents the run hands over, one after the other, saves each last message unchanged as the
 * reply, records them, answers an unforeseen incident with the host's model and puts any other
 * question to a person, until the run ends or has to wait. It holds no engine and no host: the
 * run's operations (`RunSteps`) and what the host session does (`ConductorHost`) are handed to it,
 * so the Claude Code mod and the Copilot extension import this same module.
 *
 * Nothing throws on this path but a cancellation: every failure is an outcome with a status, a
 * code and a fixed reason.
 *
 * @typedef {import('../ports/run-steps.mjs').RunSteps} RunSteps
 * @typedef {import('../ports/run-steps.mjs').ConductorStep} ConductorStep
 * @typedef {import('../ports/run-steps.mjs').ConductorQuestion} ConductorQuestion
 * @typedef {import('../ports/run-steps.mjs').AnswerOutcome} AnswerOutcome
 * @typedef {import('../ports/conductor-host.mjs').ConductorHost} ConductorHost
 * @typedef {{ steps: RunSteps, host: ConductorHost }} ConductorDeps
 * @typedef {{ accepted: true } | { accepted: false, code?: string, reason?: string }} Settled
 *   accepted: the engine took the answer, the run goes on; else the run stays where it waits.
 */

/** Steps one conduct goes through at most: a run that never settles ends with an outcome. */
const MAX_STEPS = 500
/** How many times a person is asked a question the engine keeps refusing the answer to. */
const MAX_ASKS = 3

const PAUSED = Object.freeze({ accepted: false })

/**
 * The operations of a run over one call: `call(operation, args)` resolves what the engine prints
 * for that operation. A person's answer (`by: 'host'`) goes through `host-answer`, an operation
 * only a conductor is offered and no MCP tool reaches; every other answer through `answer`.
 * @param {(operation: string, args: object) => Promise<any>} call @returns {RunSteps}
 */
export const createRunSteps = (call) => Object.freeze({
  start: (args) => call('start', args),
  next: () => call('next', {}),
  record: () => call('record', {}),
  status: () => call('status', {}),
  answer: (decision) => call(decision.by === 'host' ? 'host-answer' : 'answer', decision),
  setup: (args) => call('setup', args),
})

/**
 * @param {ConductorDeps} deps
 */
export const createHostConductor = ({ steps, host }) => Object.freeze({
  /**
   * Conducts the run until it ends, is blocked, or waits on something the host cannot give now;
   * `start` begins (or resumes) a run with these arguments, else the active run resumes.
   * @param {{ start?: Record<string, unknown> }} [request] @returns {Promise<ConductorStep>}
   */
  conduct: (request = {}) => conduct({ steps, host }, request),
})

/** @param {ConductorDeps} deps @param {{ start?: Record<string, unknown> }} request @returns {Promise<ConductorStep>} */
const conduct = async (deps, { start }) => {
  try {
    return await drive(deps, await configured(deps, () => (start === undefined ? deps.steps.next() : deps.steps.start(start))))
  } catch (error) {
    rethrowCancellation(error)
    return outcome(null, 'blocked', 'conductor-failed', 'The host conductor failed; nothing was approved. The run stays where it stands: run it again.')
  }
}

/** @param {unknown} error */
const rethrowCancellation = (error) => {
  if (/** @type {any} */ (error)?.name === 'AbortError') throw error
}

/** @param {ConductorDeps} deps @param {ConductorStep} first @returns {Promise<ConductorStep>} */
const drive = async (deps, first) => {
  let step = first
  for (let turns = 0; turns < MAX_STEPS; turns += 1) {
    await show(deps.host, step)
    const turn = await takeTurn(deps, step)
    if ('final' in turn) return turn.final
    step = turn.next
  }
  return outcome(step, 'blocked', 'too-many-steps', 'The run went through too many steps without settling; the conductor stopped. Run it again to go on.')
}

/** Display only: a host that fails to show a step never stops the run. @param {ConductorHost} host @param {ConductorStep} step */
const show = async (host, step) => {
  try {
    await host.progress(step)
  } catch (error) {
    rethrowCancellation(error)
  }
}

/**
 * What a step asks: agents to start, a question to answer, or nothing more.
 * @param {ConductorDeps} deps @param {ConductorStep} step
 * @returns {Promise<{ final: ConductorStep } | { next: ConductorStep }>}
 */
const takeTurn = async (deps, step) => {
  if (step.status === 'dispatch' || cutShort(step)) return dispatched(deps, step)
  if (step.status === 'waiting') return waited(deps, step)
  return { final: step }
}

/** The session that conducted the run ended while its agents worked: they are listed again, to start again. @param {ConductorStep} step */
const cutShort = (step) => step.status === 'refused' && step.code === 'not-recorded'

/** @param {ConductorDeps} deps @param {ConductorStep} step */
const dispatched = async ({ steps, host }, step) => {
  if (!(await startAll(host, step.dispatches))) return { final: outcome(step, 'blocked', 'agent-interrupted', 'A person stopped an agent; the run is paused and nothing was recorded.') }
  return { next: await steps.record() }
}

/**
 * Each agent, one after the other: its last message, unchanged, is its reply. An agent that did
 * not finish leaves none, which the engine turns into its own incident. False when a person
 * stopped an agent.
 * @param {ConductorHost} host @param {import('../ports/run-steps.mjs').ConductorDispatch[]} dispatches
 */
const startAll = async (host, dispatches) => {
  for (const dispatch of dispatches) {
    const answer = await started(host, dispatch)
    if (answer.interrupted) return false
    if (answer.ok) await host.writeReply(dispatch.reply, answer.text)
  }
  return true
}

/** An agent the host fails to start is an agent that did not finish. @param {ConductorHost} host @param {import('../ports/run-steps.mjs').ConductorDispatch} dispatch */
const started = async (host, dispatch) => {
  try {
    return await host.run(dispatch)
  } catch (error) {
    rethrowCancellation(error)
    return { ok: false, text: '', error: 'the host could not run the agent' }
  }
}

/** @param {ConductorDeps} deps @param {ConductorStep} step */
const waited = async (deps, step) => {
  const { question } = await deps.steps.status()
  if (question === null || question === undefined) return { final: paused(step, PAUSED) }
  const settled = question.kind === 'unforeseen' ? await judged(deps, question) : await asked(deps, question)
  return settled.accepted ? { next: await configured(deps, () => deps.steps.next()) } : { final: paused(step, settled) }
}

/** The one code of a run that stops on a configuration nobody settled. */
const CONFIGURATION_INCOMPLETE = 'configuration-incomplete'
/** A short label of the publication consent dialog (at most 12 characters). */
const CONSENT_HEADER = 'Publication'

/**
 * A run refused for an unsettled publication consent is not a dead end: the person is asked each
 * consent the engine lists (YES or NO), the answers are kept through `setup`, and the same call is
 * made once more. Whatever else the refusal waits on, or a consent left unsettled, leaves the
 * first outcome as it was; nothing loops.
 * @param {ConductorDeps} deps @param {() => Promise<ConductorStep>} call @returns {Promise<ConductorStep>}
 */
const configured = async ({ steps, host }, call) => {
  const first = await call()
  if (first.status !== 'refused' || first.code !== CONFIGURATION_INCOMPLETE) return first
  const open = (await steps.setup({}))?.questions
  if (!Array.isArray(open) || open.length === 0) return first
  const consents = await consentsOf(host, open)
  if (consents === null) return { ...first, paused: true }
  return settledBy(await steps.setup(consents)) ? call() : first
}

/** Whether setup kept the consents and left none unsettled. @param {{ ok?: boolean, questions?: unknown[] } | undefined} kept */
const settledBy = (kept) => kept?.ok !== false && Array.isArray(kept?.questions) && kept.questions.length === 0

/** @param {ConductorHost} host @param {Array<{ key: string, text: string, options: string[] }>} open @returns {Promise<Record<string, boolean> | null>} null: a person did not answer */
const consentsOf = async (host, open) => {
  /** @type {Record<string, boolean>} */
  const consents = {}
  for (const { key, text, options } of open) {
    const reply = await host.ask({ key, kind: 'configuration', text, options, refusals: [], header: CONSENT_HEADER }, { refusal: null })
    if (!['YES', 'NO'].includes(String(reply?.answer))) return null
    consents[key] = reply?.answer === 'YES'
  }
  return consents
}

/**
 * The host's model chooses an action of an unforeseen incident; a person only when the engine
 * will not take that judgment.
 * @param {ConductorDeps} deps @param {ConductorQuestion} question @returns {Promise<Settled>}
 */
const judged = async (deps, question) => {
  const judgment = await deps.host.judge(question)
  if (judgment === null) return PAUSED
  const { answer, reason, model, cost, costUnit } = judgment
  const result = await deps.steps.answer({ key: question.key, answer, reason, by: 'host-llm', model, cost, costUnit })
  return result.code === 'human-required' ? asked(deps, question) : settle(result, ['invalid-judgment'])
}

/**
 * A person answers; an answer the engine finds invalid is asked again, at most three times.
 * @param {ConductorDeps} deps @param {ConductorQuestion} question @returns {Promise<Settled>}
 */
const asked = async (deps, question) => {
  let refusal = null
  for (let round = 0; round < MAX_ASKS; round += 1) {
    const result = await askOnce(deps, question, refusal)
    if (!('refused' in result)) return result
    refusal = result.refused
  }
  return { accepted: false, code: 'invalid-answer', reason: 'The answer was refused three times; the run waits for a decision.' }
}

/**
 * One round: the settled outcome, or what the engine said of an invalid answer.
 * @param {ConductorDeps} deps @param {ConductorQuestion} question @param {string | null} refusal
 * @returns {Promise<Settled | { refused: string }>}
 */
const askOnce = async ({ steps, host }, question, refusal) => {
  const reply = await host.ask(question, { refusal })
  if (reply === null) return PAUSED
  const result = await steps.answer({ key: question.key, answer: reply.answer, reason: reply.reason, by: 'host' })
  return result.code === 'invalid-answer' ? { refused: result.reason } : settle(result, [])
}

/**
 * The engine took the answer, or refused a judgment after stopping the run on it: either way the
 * run goes on. Any other refusal leaves the run where it waits, with a fixed reason.
 * @param {AnswerOutcome} result @param {string[]} goesOn @returns {Settled}
 */
const settle = (result, goesOn) => (result.ok || goesOn.includes(/** @type {string} */ (result.code))
  ? { accepted: true }
  : { accepted: false, code: result.code ?? 'answer-refused', reason: 'The engine refused the answer; the run waits for a decision.' })

/** The step the run waits on, returned unanswered. @param {ConductorStep} step @param {Settled} why @returns {ConductorStep} */
const paused = (step, why) => ({ ...step, ...('code' in why && why.code ? { code: why.code } : {}), ...('reason' in why && why.reason ? { reason: why.reason } : {}), paused: true })

/** @param {ConductorStep | null} step @param {string} status @param {string} code @param {string} reason @returns {ConductorStep} */
const outcome = (step, status, code, reason) => ({
  slug: step?.slug ?? null, phase: step?.phase ?? null, dispatches: [], then: null, status, code, reason,
})
