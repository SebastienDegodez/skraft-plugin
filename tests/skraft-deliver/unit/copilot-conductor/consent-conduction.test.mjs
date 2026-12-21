import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHostConductor } from '../../../../plugins/skraft-deliver/engine/application/pipeline/host-conductor.mjs'

const stepOf = (status, more = {}) => ({ status, slug: 'issue-42', phase: 'DELIVER', code: null, reason: '', dispatches: [], then: null, ...more })
const done = () => stepOf('done')
/** Scripted RunSteps and ConductorHost: each call is listed in `calls`, in order. */
const world = ({ steps = {}, host = {} } = {}) => {
  const calls = []
  const queue = (name, items) => async (...args) => { calls.push([name, ...args]); return typeof items === 'function' ? items(...args) : items.shift() }
  const fakeSteps = Object.fromEntries(['start', 'next', 'record', 'status', 'answer', 'setup'].map((name) => [name, queue(name, steps[name] ?? [])]))
  const fakeHost = {
    run: queue('run', host.run ?? (async () => ({ ok: true, text: 'reply' }))),
    writeReply: queue('writeReply', host.writeReply ?? (async () => undefined)),
    ask: queue('ask', host.ask ?? []),
    judge: queue('judge', host.judge ?? []),
    progress: queue('progress', host.progress ?? (async () => undefined)),
  }
  return { calls, conductor: createHostConductor({ steps: fakeSteps, host: fakeHost }) }
}
const names = (calls) => calls.filter(([name]) => name !== 'progress').map(([name]) => name)

const CONSENT = { key: 'pullRequest', text: 'Allow skraft to publish?', options: ['YES', 'NO'] }
const INCOMPLETE = () => stepOf('refused', { slug: null, code: 'configuration-incomplete', reason: 'not set up: call skraft_deliver_setup (pullRequest is unanswered)' })

test('a run refused for an unsettled publication consent asks the person, keeps the answer with setup and starts again once', async () => {
  const { calls, conductor } = world({ steps: { start: [INCOMPLETE(), done()], setup: [{ ok: true, questions: [CONSENT] }, { ok: true, questions: [] }] }, host: { ask: [{ answer: 'YES', reason: null }] } })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.equal(outcome.status, 'done')
  assert.deepEqual(names(calls), ['start', 'setup', 'ask', 'setup', 'start'])
  const made = calls.filter(([name]) => name !== 'progress')
  assert.deepEqual(made[1], ['setup', {}])
  assert.deepEqual(made[2][1], { key: 'pullRequest', kind: 'configuration', text: 'Allow skraft to publish?', options: ['YES', 'NO'], refusals: [], header: 'Publication' })
  assert.ok(made[2][1].header.length <= 12)
  assert.deepEqual(made[3], ['setup', { pullRequest: true }])
  assert.deepEqual(made[4], ['start', { issue: 42 }])
})

test('NO is kept as a refused consent, and a resume with no argument is retried with next', async () => {
  const { calls, conductor } = world({ steps: { next: [INCOMPLETE(), done()], setup: [{ ok: true, questions: [CONSENT] }, { ok: true, questions: [] }] }, host: { ask: [{ answer: 'NO', reason: null }] } })
  assert.equal((await conductor.conduct()).status, 'done')
  assert.deepEqual(calls.find(([name, args]) => name === 'setup' && args.pullRequest !== undefined), ['setup', { pullRequest: false }])
})

test('a consent question nobody answers pauses the run on the refused step', async () => {
  const { calls, conductor } = world({ steps: { start: [INCOMPLETE()], setup: [{ ok: true, questions: [CONSENT] }] }, host: { ask: [null] } })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.deepEqual([outcome.status, outcome.code, outcome.paused], ['refused', 'configuration-incomplete', true])
  assert.deepEqual(names(calls), ['start', 'setup', 'ask'])
})

test('a refusal that waits on no consent is returned as it is, with no question and no loop', async () => {
  const { calls, conductor } = world({ steps: { start: [INCOMPLETE()], setup: [{ ok: true, questions: [] }] } })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.deepEqual([outcome.status, outcome.code], ['refused', 'configuration-incomplete'])
  assert.match(outcome.reason, /pullRequest is unanswered/)
  assert.deepEqual(names(calls), ['start', 'setup'])
})

test('a consent still unsettled after setup, or a setup refused, returns the first refusal without a second start', async () => {
  for (const kept of [{ ok: true, questions: [CONSENT] }, { ok: false, code: 'invalid-config', reason: 'x' }]) {
    const { calls, conductor } = world({ steps: { start: [INCOMPLETE()], setup: [{ ok: true, questions: [CONSENT] }, kept] }, host: { ask: [{ answer: 'YES', reason: null }] } })
    const outcome = await conductor.conduct({ start: { issue: 42 } })
    assert.equal(outcome.code, 'configuration-incomplete')
    assert.deepEqual(names(calls), ['start', 'setup', 'ask', 'setup'])
  }
})
