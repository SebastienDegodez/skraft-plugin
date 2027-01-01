import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, API, green, pipelineHost, SLUG } from '../support/pipeline-host.mjs'
import { writeDeliveryTrace, writeRuns } from '../support/delivery-trace.mjs'

const WEB = Object.freeze({ ...API, name: 'web', root: 'web', stack: 'react', commands: { build: 'npm run build', test: 'npm test' } })
const DELIVERY = Object.freeze({ step: 'deliver', visit: 1, attempt: 1 })

const one = (filter, exitCode, more = {}) => ({ command: `dotnet test --filter "FullyQualifiedName~CheckoutTests.${filter}"`, exitCode, ...more })
const suite = (exitCode, more = {}) => ({ command: 'dotnet test', gate: 'test', exitCode, ...more })

/** Each scenario of the view as `S<n> <state>`, its walking skeleton first. */
const states = ({ scenarios }) => [`skeleton ${scenarios.skeleton.state}`, ...scenarios.list.map(({ index, state, delivered }) => `S${index} ${state}${delivered ? ' delivered' : ''}`)]

/**
 * A run of a story up to its delivery, whose engineer does `work`, then commits its green under a
 * whole trace.
 */
const delivering = async (work, { components = [API], plan = [['Customer pays by card'], ['Card is refused']], exemption } = {}) => {
  const host = pipelineHost({ components })
  host.agentRunner.behaviours.push(
    agent()(host),
    agent()(host),
    agent({ plan, exemption })(host),
    agent({ work: async () => {
      await work(host)
      green(SLUG, 'Checkout', '', plan.map((_, index) => `S${index + 1}`).join(', '))(host)
      await writeDeliveryTrace(host, DELIVERY)
    } })(host),
  )
  await host.start()
  return host
}

/** What the view says after each of the runs an engineer makes, one after the other. */
const statesAfter = async (runs, options) => {
  const seen = []
  await delivering(async (host) => {
    for (const [index] of runs.entries()) {
      await writeRuns(host, DELIVERY, runs.slice(0, index + 1))
      seen.push(states(await host.view()))
    }
  }, options)
  return seen
}

test('S1 fails then passes while the engineer works: the view says red, then green, and delivered once its commit is accepted', async () => {
  const seen = []
  const host = await delivering(async (it) => {
    seen.push(states(await it.view()))
    await writeRuns(it, DELIVERY, [one('S1_pays', 1)])
    seen.push(states(await it.view()))
    await writeRuns(it, DELIVERY, [one('S1_pays', 1), one('S1_pays', 0)])
    seen.push(states(await it.view()))
  })

  assert.deepEqual(seen, [
    ['skeleton red', 'S1 red', 'S2 red'],
    ['skeleton red', 'S1 red', 'S2 red'],
    ['skeleton red', 'S1 green', 'S2 red'],
  ])
  assert.deepEqual((await host.view()).scenarios, {
    skeleton: { state: 'green', exemption: null, delivered: true },
    list: [
      { index: 1, title: 'Customer pays by card', component: 'api', state: 'green', delivered: true },
      { index: 2, title: 'Card is refused', component: 'api', state: 'green', delivered: true },
    ],
    reason: '',
  })
})

test('a story whose scenarios are not written yet has none to show', async () => {
  const host = pipelineHost()
  await host.init()

  assert.equal((await host.view()).scenarios, null)
})

test('a scenario that passed is red again when its last run fails, killed, timed out or not started included', async () => {
  const passed = one('S1_pays', 0)
  for (const failed of [one('S1_pays', 1), one('S1_pays', 0, { killed: true }), one('S1_pays', 0, { timedOut: true }), one('S1_pays', null, { started: false })]) {
    assert.deepEqual((await statesAfter([passed, failed])).map((seen) => seen[1]), ['S1 green', 'S1 red'])
  }
})

test('a run of several scenarios makes them all pass, and tells nothing of any of them when it fails', async () => {
  const both = (exitCode) => ({ command: 'pytest tests/test_checkout.py::test_s1_pays tests/test_checkout.py::test_s2_refused', exitCode })

  assert.deepEqual(await statesAfter([one('S1_pays', 0), both(1), both(0)]), [
    ['skeleton red', 'S1 green', 'S2 red'],
    ['skeleton red', 'S1 green', 'S2 red'],
    ['skeleton red', 'S1 green', 'S2 green'],
  ])
})

test('S1 is not S12, nor the end of a longer word', async () => {
  const seen = await statesAfter([one('S12_pays', 0), one('PAYS1_pays', 0), one('Unit', 0)])

  assert.deepEqual(new Set(seen.flat()), new Set(['skeleton red', 'S1 red', 'S2 red']))
})

const TAGGED = Object.freeze({ plan: [['Customer pays by card', 'api', '@walking-skeleton @AC-1'], ['Card is refused', 'api', '@AC-12']] })
const cucumber = (filter, exitCode, more = {}) => ({ command: `mvn -q test -Dcucumber.filter.tags="${filter}"`, exitCode, ...more })

test('a scenario whose runner finds it by the tag of its criterion follows the runs filtered on that tag', async () => {
  const seen = await statesAfter([cucumber('@AC-12', 0), cucumber('@AC-12', 1), { command: 'dotnet test --filter "Category=AC-1"', exitCode: 0 }, cucumber('@AC-1 or @AC-12', 1), cucumber('@AC-1 or @AC-12', 0)], TAGGED)

  assert.deepEqual(seen, [
    ['skeleton red', 'S1 red', 'S2 green'],
    ['skeleton red', 'S1 red', 'S2 red'],
    ['skeleton red', 'S1 green', 'S2 red'],
    ['skeleton red', 'S1 green', 'S2 red'],
    ['skeleton red', 'S1 green', 'S2 green'],
  ])
})

test('a run filtered on the tag of no scenario, or that leaves a tag out, proves no scenario, recorded as the whole suite or not', async () => {
  const seen = await statesAfter([cucumber('@AC-99', 0, { gate: 'test' }), cucumber('not @AC-1', 0, { gate: 'test' }), { command: 'dotnet test --filter "Category!=AC-1"', gate: 'test', exitCode: 0 }], TAGGED)

  assert.deepEqual(new Set(seen.flat()), new Set(['skeleton red', 'S1 red', 'S2 red']))
})

test('the walking skeleton follows the runs that name it', async () => {
  const seen = await statesAfter([one('WalkingSkeletonTests', 0), one('walking_skeleton', 1)])

  assert.deepEqual(seen.map(([skeleton]) => skeleton), ['skeleton green', 'skeleton red'])
})

test('the whole test suite of a component makes its own scenarios pass, not those of another component', async () => {
  const seen = await statesAfter([suite(1), suite(0, { cwd: 'web' }), suite(0)], {
    components: [API, WEB],
    plan: [['Customer pays by card', 'api'], ['The form shows the refusal', 'web', '@happy-path']],
  })

  assert.deepEqual(seen, [
    ['skeleton red', 'S1 red', 'S2 red'],
    ['skeleton red', 'S1 red', 'S2 green'],
    ['skeleton green', 'S1 green', 'S2 green'],
  ])
})

test('a story exempt of a walking skeleton says why it has none', async () => {
  let seen
  await delivering(async (host) => { seen = (await host.view()).scenarios.skeleton }, { plan: [['Round the amount', 'api', '@happy-path']], exemption: 'library' })

  assert.deepEqual(seen, { state: 'exempt', exemption: 'library', delivered: false })
})

test('the runs of a trace that does not verify count for nothing, and the view says why', async () => {
  let seen
  await delivering(async (host) => {
    await writeRuns(host, DELIVERY, [one('S1_pays', 0)], { unsigned: true })
    seen = await host.view()
  })

  assert.deepEqual([states(seen), seen.scenarios.reason], [['skeleton red', 'S1 red', 'S2 red'], 'runs.jsonl line 1 is not signed'])
})

test('a retry of the delivery starts from what the attempt before it left', async () => {
  let seen
  const host = pipelineHost()
  host.agentRunner.behaviours.push(
    agent()(host),
    agent()(host),
    agent()(host),
    agent({ result: null, work: () => writeRuns(host, DELIVERY, [one('S1_pays', 0)]) })(host),
    agent({ work: async () => {
      seen = states(await host.view())
      green()(host)
    } })(host),
  )
  await host.start()

  assert.deepEqual(seen, ['skeleton red', 'S1 green'])
})
