import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { loopSession, operationsOf } from '../support/loop-session.mjs'
import { createHostConductor, createRunSteps } from '../../../../plugins/skraft-design/engine/application/pipeline/host-conductor.mjs'

/** The part of an absolute path of the run's tracking folder the in-memory files are read by. */
const inRun = (path) => path.slice(path.indexOf('results/'))

/**
 * The host session: each agent it starts does what its behaviour says, then replies with the
 * token line its brief asks for; a behaviour of 'fail' is an agent that stops with nothing.
 */
const hostOf = (world, { agents, ask = [], judge = [] }) => {
  const started = []
  const asked = []
  const host = {
    started, asked,
    run: async (dispatch) => {
      started.push(dispatch.qualified)
      const behaviour = agents.shift()
      if (behaviour === 'fail') return { ok: false, text: '', error: 'the agent stopped' }
      await behaviour()
      const brief = await world.host.tracking.read(world.host.slug, inRun(dispatch.brief))
      return { ok: true, text: `Done.\n${brief.match(/skraft-reply: \S+/)[0]}\n` }
    },
    writeReply: (path, text) => world.host.tracking.write(world.host.slug, inRun(path), text),
    ask: async (question) => { asked.push(question.key); return ask.shift() ?? null },
    judge: async () => judge.shift() ?? null,
    progress: () => {},
  }
  return { host, conductor: createHostConductor({ steps: createRunSteps(operationsOf(world)), host }) }
}

const blocked = (world) => agent({ work: async ({ tracking }) => {
  await tracking.write('issue-42', 'details/blocked-stories.json', JSON.stringify([{ issue: 42, reason: 'Missing business decision.' }]))
} })(world.host)

const answers = (world) => world.host.events().filter(({ type }) => type === 'question.answered')

test('code conducts the run: the agents are started by their qualified name and a person decides the human question as the host', async () => {
  const world = loopSession()
  const { host, conductor } = hostOf(world, { agents: [agent()(world.host), blocked(world)], ask: [{ answer: 'CONTINUE', reason: null }] })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.deepEqual(host.started, ['skraft-design:design-solution-researcher', 'skraft-design:design-solution-architect'])
  assert.equal(host.asked.length, 1)
  assert.equal(outcome.code, 'architecture-empty', outcome.reason)
  assert.deepEqual(answers(world).map(({ answer, by }) => [answer, by]), [['CONTINUE', 'host']])
})

test('the answer typed through the MCP tool is journaled as decide, never as host', async () => {
  const world = loopSession()
  const { conductor } = hostOf(world, { agents: [agent()(world.host), blocked(world)] })
  const paused = await conductor.conduct({ start: { issue: 42 } })
  assert.equal(paused.paused, true, paused.reason)
  const { question } = await operationsOf(world)('status', {})
  const decided = await operationsOf(world)('answer', { key: question.key, answer: 'CONTINUE' })
  assert.equal(decided.ok, true, decided.reason)
  assert.deepEqual(answers(world).map(({ by }) => by), ['decide'])
})

test('a dismissed dialog leaves the run waiting on its question, nothing answered', async () => {
  const world = loopSession()
  const { conductor } = hostOf(world, { agents: [agent()(world.host), blocked(world)], ask: [] })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.deepEqual([outcome.status, outcome.paused], ['waiting', true])
  assert.equal(answers(world).length, 0)
})

test('an answer outside the options is asked again with the engine refusal, and the second one is taken', async () => {
  const world = loopSession()
  const { host, conductor } = hostOf(world, { agents: [agent()(world.host), blocked(world)], ask: [{ answer: 'banana', reason: null }, { answer: 'CONTINUE', reason: null }] })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.equal(host.asked.length, 2)
  assert.equal(outcome.code, 'architecture-empty', outcome.reason)
  assert.deepEqual(answers(world).map(({ by }) => by), ['host'])
})

test('an agent that stops with nothing is an unforeseen incident the host model judges, then the same agent is started again', async () => {
  const world = loopSession()
  const judgment = { answer: 'RETRY', model: 'observed-model', cost: 0.01, costUnit: 'USD' }
  const { host, conductor } = hostOf(world, { agents: ['fail', agent()(world.host), blocked(world)], judge: [judgment], ask: [{ answer: 'CONTINUE', reason: null }] })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.equal(outcome.code, 'architecture-empty', outcome.reason)
  assert.deepEqual(host.started.slice(0, 2), ['skraft-design:design-solution-researcher', 'skraft-design:design-solution-researcher'])
  const [judged, person] = answers(world)
  assert.deepEqual([judged.by, judged.answer, judged.model, judged.cost, judged.costUnit], ['host-llm', 'RETRY', 'observed-model', 0.01, 'USD'])
  assert.equal(person.by, 'host')
  assert.equal(host.asked.every((key) => !key.startsWith('research')), true)
})

test('an unforeseen incident the host cannot judge pauses the run, no person is asked', async () => {
  const world = loopSession()
  const { host, conductor } = hostOf(world, { agents: ['fail'], judge: [] })
  const outcome = await conductor.conduct({ start: { issue: 42 } })
  assert.deepEqual([outcome.status, outcome.code, outcome.paused], ['waiting', 'unforeseen', true])
  assert.deepEqual(host.asked, [])
  assert.doesNotMatch(outcome.reason, /ask_user|askQuestions|refusal reason/)
})
