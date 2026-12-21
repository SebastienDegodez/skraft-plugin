import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loopSession } from '../support/loop-session.mjs'

const handedOver = async () => {
  const world = loopSession()
  await world.run.start({ issue: 42 })
  return { ...world, dispatch: await world.loop.next() }
}

test('each agent handed over is named with the plugin that owns it, so no agent of the same name from another plugin is started', async () => {
  const { dispatch } = await handedOver()
  assert.equal(dispatch.status, 'dispatch', dispatch.reason)
  assert.deepEqual(dispatch.dispatches.map(({ agent, qualified }) => [agent, qualified]), [['design-solution-researcher', 'skraft-design:design-solution-researcher']])
})

test('a reply the conductor wrote itself, with no token, is refused with the way to give a good one', async () => {
  const { host, loop } = await handedOver()
  const { dispatches } = JSON.parse(await host.tracking.read(host.slug, 'results/loop/pending.json'))
  await host.tracking.write(host.slug, dispatches[0].reply, 'I researched it myself.\n')
  const recorded = await loop.record()
  assert.equal(recorded.code, 'unforeseen')
  const { incident } = host.events().find(({ type }) => type === 'question.asked')
  const log = await host.tracking.read(host.slug, incident.log.slice(incident.log.indexOf('logs/')))
  const said = `${recorded.reason}\n${log}`
  assert.match(said, /last message of the dispatched agent, unchanged/)
  assert.match(said, /skraft-reply/)
  assert.match(said, /written by the conductor is refused/)
  assert.doesNotMatch(said, /does not carry the token of its brief/)
})

test('an unforeseen incident is handed to the host to judge: no dialog, no refusal reason, no human wording', async () => {
  const { host, loop } = await handedOver()
  host.clock.sleep(4 * 60_000)
  const waiting = await loop.record()
  assert.equal(waiting.status, 'waiting', waiting.reason)
  assert.equal(waiting.code, 'unforeseen')
  assert.match(waiting.reason, /host-llm/)
  assert.match(waiting.reason, /skraft_design_answer/)
  assert.doesNotMatch(waiting.reason, /ask_user|askQuestions|refusal reason|native/i)
  assert.doesNotMatch(waiting.reason, /human reply|Relay ONLY/)
})

test('the tools that hand agents over tell the conductor which agent to start and never to write a reply', async () => {
  const { STANDALONE_TOOLS } = await import('../../../../plugins/skraft-design/engine/drivers/cli/standalone-tools.mjs')
  const { TOOLS } = await import('../../../../plugins/skraft-design/engine/drivers/cli/mcp-tools.mjs')
  const described = [...STANDALONE_TOOLS, ...TOOLS].filter(({ name }) => /_(next|record)$/.test(name))
  assert.equal(described.length, 4)
  for (const { description } of described) {
    assert.match(description, /agent named by `qualified`/)
    assert.match(description, /never an agent of the same name from another plugin/)
    assert.match(description, /`prompt` unchanged/)
    assert.match(description, /last message unchanged to `reply`/)
    assert.match(description, /never write a reply yourself/i)
  }
})
