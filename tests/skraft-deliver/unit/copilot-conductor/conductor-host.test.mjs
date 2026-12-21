import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCtxConductorHost, WRITE_ANSWER } from '../../../../plugins/skraft-deliver/engine/drivers/copilot-workflow/conductor-host.mjs'
import { createUsageMeter } from '../../../../plugins/skraft-deliver/engine/drivers/copilot-workflow/usage-meter.mjs'
import { createHostConductor, createRunSteps } from '../../../../plugins/skraft-deliver/engine/application/pipeline/host-conductor.mjs'
import { fakeCtx, usageEvent } from './support.mjs'

const QUALIFIED = 'skraft-deliver:deliver-solution-researcher'
const dispatchOf = (more = {}) => ({ agent: 'deliver-solution-researcher', qualified: QUALIFIED, model: null, prompt: 'Your brief is the file /run/dispatch-1.brief.md.', brief: '/run/dispatch-1.brief.md', reply: '/run/dispatch-1.t0k.reply.md', token: 't0k', ...more })
const QUESTION = { key: 'architecture-pass-1', kind: 'architecture-pass', text: 'Is the design right?', options: ['CONTINUE', 'REVISE', 'STOP'], refusals: ['REVISE'], header: 'Design' }
const UNFORESEEN = { key: 'research-1', kind: 'unforeseen', text: 'research stopped. Read the log.', options: ['RETRY', 'RETRY_WITH_NOTE', 'STOP'], refusals: [], header: 'Incident' }
const hostOf = (ctx, usage = createUsageMeter({ settleMs: 0 })) => ({ host: createCtxConductorHost({ ctx, usage, answerTool: 'skraft_deliver_answer' }), usage })

test('the agent is started under its qualified name, with the exact prompt, and its last message is the reply unchanged', async () => {
  const text = '  Findings\n\nskraft-reply: t0k\n'
  const { ctx, calls } = fakeCtx({ agent: async () => text, agents: [{ id: 'other:deliver-solution-researcher' }, { id: QUALIFIED }] })
  const answer = await hostOf(ctx).host.run(dispatchOf({ model: 'claude-haiku-4.5' }))
  assert.deepEqual(answer, { ok: true, text })
  assert.equal(calls.agent[0].prompt, dispatchOf().prompt)
  assert.deepEqual({ ...calls.agent[0].options }, { label: 'deliver-solution-researcher t0k claude-haiku-4.5', agent: QUALIFIED, model: 'claude-haiku-4.5' })
})

test('an agent of another plugin with the same bare name is never started', async () => {
  const { ctx, calls } = fakeCtx({ agents: [{ id: 'skraft:solution-researcher' }, { id: 'other:deliver-solution-researcher' }] })
  const answer = await hostOf(ctx).host.run(dispatchOf())
  assert.equal(answer.ok, false)
  assert.equal(answer.unavailable, true)
  assert.equal(calls.agent.length, 0)
})

test('a session that cannot list its agents is given the qualified name', async () => {
  const { ctx, calls } = fakeCtx()
  await hostOf(ctx).host.run(dispatchOf())
  assert.equal(calls.agent[0].options.agent, QUALIFIED)
})

test('an agent that answers nothing, or fails, is an agent that did not finish, with a fixed reason', async () => {
  const empty = await hostOf(fakeCtx({ agent: async () => null }).ctx).host.run(dispatchOf())
  assert.equal(empty.ok, false)
  const failing = await hostOf(fakeCtx({ agent: async () => { throw new Error('boom /secret/path') } }).ctx).host.run(dispatchOf())
  assert.deepEqual(failing, { ok: false, text: '', error: 'deliver-solution-researcher failed: the Copilot agent call failed' })
})

test('an effort Copilot refuses is dropped, the planned model kept', async () => {
  const { ctx, calls } = fakeCtx({ agent: async (_, { reasoningEffort }) => { if (reasoningEffort) throw new Error('reasoning effort not available') ; return 'ok' } })
  assert.equal((await hostOf(ctx).host.run(dispatchOf({ model: 'opus', effort: 'high' }))).ok, true)
  assert.deepEqual(calls.agent.map(({ options }) => options.model), ['opus', 'opus'])
})

test('a model Copilot refuses gives way to the next planned one, each call under its own label', async () => {
  const { ctx, calls } = fakeCtx({ agent: async (_, { model }) => { if (model !== 'b') throw new Error('model not available'); return 'ok' } })
  assert.equal((await hostOf(ctx).host.run(dispatchOf({ model: 'a', models: ['a', 'b', 'c'] }))).ok, true)
  assert.deepEqual(calls.agent.map(({ options }) => options.model), ['a', 'b'])
  assert.notEqual(calls.agent[0].options.label, calls.agent[1].options.label)
})

test('a model Copilot refuses stops the agent: it never runs on the session model', async () => {
  const { ctx, calls } = fakeCtx({ agent: async () => { throw new Error('model not available') } })
  const answer = await hostOf(ctx).host.run(dispatchOf({ model: 'opus' }))
  assert.deepEqual([answer.ok, answer.error], [false, `${dispatchOf().qualified} could not be started on a model Copilot accepts; set models.<family>.copilot.model in skraft-config.json`])
  assert.equal(calls.agent.length, 1)
})

test('a cancelled run rethrows its cancellation', async () => {
  const { ctx } = fakeCtx({ agent: async () => { throw new DOMException('aborted', 'AbortError') } })
  ctx.signal = AbortSignal.abort()
  await assert.rejects(() => hostOf(ctx).host.run(dispatchOf()), { name: 'AbortError' })
})

test('the reply is written unchanged', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'skraft-reply-'))
  const path = join(folder, 'reply.md')
  const text = '\n Findings  \n\nskraft-reply: t0k'
  await hostOf(fakeCtx().ctx).host.writeReply(path, text)
  assert.equal(await readFile(path, 'utf8'), text)
})

test('a question is put in the dialog with its exact text and options, and the option chosen is the answer', async () => {
  const { ctx, calls } = fakeCtx({ answers: ['CONTINUE'] })
  const answer = await hostOf(ctx).host.ask(QUESTION, { refusal: null })
  assert.deepEqual(answer, { answer: 'CONTINUE', reason: null })
  assert.deepEqual(calls.dialogs, [{ kind: 'select', message: QUESTION.text, options: QUESTION.options }])
})

test('a refusal asks its reason in a text field, which goes back with it', async () => {
  const { ctx, calls } = fakeCtx({ answers: ['REVISE', 'the ADR misses the cache'] })
  const answer = await hostOf(ctx).host.ask(QUESTION, { refusal: null })
  assert.deepEqual(answer, { answer: 'REVISE', reason: 'the ADR misses the cache' })
  assert.equal(calls.dialogs[1].kind, 'input')
})

test('a question that takes an instruction offers a choice that opens a text field, and the text is passed as it is', async () => {
  const blocked = { ...QUESTION, key: 'blocked-1', kind: 'blocked', options: ['STOP'], refusals: [] }
  const { ctx, calls } = fakeCtx({ answers: [WRITE_ANSWER, 'Use the existing port, then retry'] })
  const answer = await hostOf(ctx).host.ask(blocked, { refusal: null })
  assert.deepEqual(answer, { answer: 'Use the existing port, then retry', reason: null })
  assert.deepEqual(calls.dialogs[0].options, ['STOP', WRITE_ANSWER])
})

test('a dismissed dialog gives no answer, and is asked again on a resume', async () => {
  const journal = new Map()
  const first = fakeCtx({ answers: [null], journal })
  assert.equal(await hostOf(first.ctx).host.ask(QUESTION, { refusal: null }), null)
  assert.equal(first.calls.pauses.length, 0)
  const resumed = fakeCtx({ answers: ['STOP'], journal })
  assert.deepEqual(await hostOf(resumed.ctx).host.ask(QUESTION, { refusal: null }), { answer: 'STOP', reason: null })
})

test('an answered dialog is journaled: a resume does not ask it twice', async () => {
  const journal = new Map()
  await hostOf(fakeCtx({ answers: ['CONTINUE'], journal }).ctx).host.ask(QUESTION, { refusal: null })
  const resumed = fakeCtx({ journal })
  assert.deepEqual(await hostOf(resumed.ctx).host.ask(QUESTION, { refusal: null }), { answer: 'CONTINUE', reason: null })
  assert.equal(resumed.calls.dialogs.length, 0)
})

test('an answer the engine refused is asked again under a key of its own', async () => {
  const { ctx, calls } = fakeCtx({ answers: ['CONTINUE', 'STOP'] })
  const { host } = hostOf(ctx)
  await host.ask(QUESTION, { refusal: null })
  assert.deepEqual(await host.ask(QUESTION, { refusal: 'the answer must be one of CONTINUE' }), { answer: 'STOP', reason: null })
  assert.equal(calls.dialogs.length, 2)
})

test('a host with no dialog logs the question and pauses the run', async () => {
  const { ctx, calls } = fakeCtx({ elicitation: false })
  assert.equal(await hostOf(ctx).host.ask(QUESTION, { refusal: null }), null)
  assert.equal(calls.dialogs.length, 0)
  assert.deepEqual(calls.pauses, ['human-architecture-pass-1'])
  assert.ok(calls.logs.some((line) => line.includes(QUESTION.text)))
  assert.ok(calls.logs.some((line) => line.includes('skraft_deliver_answer')))
})

test('a judgment with the usage the sub-agent reported is a host-llm answer, in nano-AIU', async () => {
  const usage = createUsageMeter({ settleMs: 0 })
  const { ctx } = fakeCtx({ agent: async () => { for (const event of [usageEvent('claude-sonnet-5.5', 1_500_000), usageEvent('claude-sonnet-5.5', 500_000)]) usage.onEvent(event); return { answer: 'RETRY_WITH_NOTE', reason: 'the log shows a flaky fetch' } } })
  const judged = await createCtxConductorHost({ ctx, usage, answerTool: 'x' }).judge(UNFORESEEN)
  assert.deepEqual(judged, { answer: 'RETRY_WITH_NOTE', reason: 'the log shows a flaky fetch', model: 'claude-sonnet-5.5', cost: 2_000_000, costUnit: 'nano-AIU' })
})

test('the judge is asked with a fixed prompt and a schema of the options only', async () => {
  const usage = createUsageMeter({ settleMs: 0 })
  const { ctx, calls } = fakeCtx({ agent: async () => { usage.onEvent(usageEvent('m', 1)); return { answer: 'RETRY' } } })
  await createCtxConductorHost({ ctx, usage, answerTool: 'x' }).judge(UNFORESEEN)
  const { prompt, options } = calls.agent[0]
  assert.ok(prompt.includes('not a question to a person') && prompt.includes(UNFORESEEN.text))
  assert.deepEqual(options.schema.properties.answer.enum, UNFORESEEN.options)
})

test('a judgment with no usage reported is not taken: the run pauses, nothing is invented', async () => {
  const { ctx, calls } = fakeCtx({ agent: async () => ({ answer: 'RETRY' }) })
  assert.equal(await hostOf(ctx).host.judge(UNFORESEEN), null)
  assert.deepEqual(calls.pauses, ['judgment-research-1'])
})

test('usage of the main agent, or an event with no amount, is no usage', async () => {
  const usage = createUsageMeter({ settleMs: 0 })
  const mainOnly = fakeCtx({ agent: async () => { usage.onEvent({ type: 'assistant.usage', data: usageEvent('m', 5).data }); return { answer: 'RETRY' } } })
  assert.equal(await createCtxConductorHost({ ctx: mainOnly.ctx, usage, answerTool: 'x' }).judge(UNFORESEEN), null)
  const noAmount = fakeCtx({ agent: async () => { usage.onEvent({ type: 'assistant.usage', agentId: 's', data: { model: 'm' } }); return { answer: 'RETRY' } } })
  assert.equal(await createCtxConductorHost({ ctx: noAmount.ctx, usage, answerTool: 'x' }).judge(UNFORESEEN), null)
})

test('an action outside the menu is not a judgment', async () => {
  const usage = createUsageMeter({ settleMs: 0 })
  const { ctx } = fakeCtx({ agent: async () => { usage.onEvent(usageEvent('m', 1)); return { answer: 'DELETE_EVERYTHING' } } })
  assert.equal(await createCtxConductorHost({ ctx, usage, answerTool: 'x' }).judge(UNFORESEEN), null)
})

test('progress opens each phase once and never throws on a step without one', () => {
  const { ctx, calls } = fakeCtx()
  const { host } = hostOf(ctx)
  const step = (phase) => ({ status: 'dispatch', slug: 's', phase, dispatches: [], then: 'record', code: null, reason: '' })
  for (const phase of ['RESEARCH', 'RESEARCH', 'DESIGN', null]) host.progress(step(phase))
  assert.deepEqual(calls.phases, ['RESEARCH', 'DESIGN'])
})

test('through the conductor: a person\'s answer reaches the engine as host-answer, a judgment as host-llm', async () => {
  const sent = []
  const call = async (operation, args) => {
    sent.push([operation, args])
    if (operation === 'start') return { status: 'waiting', slug: 's', phase: 'DESIGN', dispatches: [], then: 'next', code: null, reason: '' }
    if (operation === 'status') return { question: sent.filter(([op]) => op === 'status').length === 1 ? QUESTION : UNFORESEEN }
    if (operation === 'next') return sent.filter(([op]) => op === 'next').length === 1 ? { status: 'waiting', slug: 's', phase: 'DESIGN', dispatches: [], then: 'next', code: null, reason: '' } : { status: 'done', slug: 's', phase: 'DONE', dispatches: [], then: null, code: null, reason: 'ok' }
    return { ok: true, slug: 's', key: args.key, code: null, reason: 'answered' }
  }
  const usage = createUsageMeter({ settleMs: 0 })
  const { ctx } = fakeCtx({ answers: ['CONTINUE'], agent: async () => { usage.onEvent(usageEvent('claude-sonnet-5.5', 42)); return { answer: 'STOP' } } })
  const outcome = await createHostConductor({ steps: createRunSteps(call), host: createCtxConductorHost({ ctx, usage, answerTool: 'x' }) }).conduct({ start: { issue: 42 } })
  assert.equal(outcome.status, 'done')
  const answers = sent.filter(([operation]) => operation.endsWith('answer'))
  assert.deepEqual(answers[0], ['host-answer', { key: QUESTION.key, answer: 'CONTINUE', reason: null, by: 'host' }])
  assert.deepEqual(answers[1], ['answer', { key: UNFORESEEN.key, answer: 'STOP', reason: undefined, by: 'host-llm', model: 'claude-sonnet-5.5', cost: 42, costUnit: 'nano-AIU' }])
})
