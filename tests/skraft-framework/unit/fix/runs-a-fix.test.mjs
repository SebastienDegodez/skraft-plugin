import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, finding, green, lenses, REFS_42, refutes, reworkCycle, reviews, says, scripted, SLUG } from '../support/pipeline-host.mjs'

const STORY = { story: { issue: 42, title: 'The card is charged twice' } }

/** The acceptance test that reproduces the bug, committed red. */
const reproduces = agent({ work: ({ git }) => git.commit('test(checkout): the card is charged once', ['tests/Acceptance/CheckoutAcceptanceTests.cs'], REFS_42) })
/** A later pass on that test, which the review or a person sent back. */
const reproducesBetter = agent({ work: ({ git }) => git.commit('test(checkout): the amount charged is the one of the issue', ['tests/Acceptance/CheckoutAcceptanceTests.cs'], REFS_42) })
/** The correction, in one pass. */
const corrects = agent({ work: green(SLUG, 'Checkout', REFS_42) })
const correctsAgain = agent({ work: reworkCycle(SLUG, 'Checkout', REFS_42) })

/** A run that follows the plugin's fix workflow. @param {object} options @param {...ReturnType<typeof agent>} agents */
const fixing = (options, ...agents) => scripted({ follows: 'fix', ...options }, (host) => agents.map((behaviour) => behaviour(host)))

/** The nodes the run started, the agents and the lenses it dispatched, in order. */
const steps = (host) => host.events().filter(({ type }) => type === 'step.started').map(({ step }) => step)
const dispatched = (host) => host.agentRunner.dispatches.map(({ agent: name }) => name)
const reviewed = (host) => host.agentRunner.batches.map((batch) => batch.map(({ agent: name }) => name))
const low = (lens, id) => says(lens, 'fail', [finding(id, 'low', 'the title could be shorter')])
const high = (lens, id) => says(lens, 'fail', [finding(id, 'high', 'the scenario is not the bug of the issue')])

test('a fix starts on the test that reproduces the bug, asks a person to read it, corrects the code in one pass and publishes: 11 agents for one scenario, no research, design nor ADR', async () => {
  const host = fixing({}, reproduces, corrects)
  // One finding in each review, which the refuter checks and refutes: the work is not sent back.
  host.agentRunner.review = lenses({ refuter: [refutes('refuted'), refutes('refuted')], testability: [low('testability', 'F1')], 'cold-reader': [low('cold-reader', 'F1')] })

  const outcome = await host.start(STORY)

  assert.deepEqual([outcome.status, outcome.reason], ['done', 'PUBLISH closed'])
  assert.deepEqual(steps(host), ['distill', 'distill_review', 'scenario_review', 'deliver', 'deliver_review', 'visuals', 'pr_writer', 'publish'])
  assert.deepEqual(host.events().filter(({ type }) => type === 'phase.closed').map(({ phase }) => phase), ['DISTILL', 'DELIVER', 'PUBLISH'])
  assert.deepEqual(dispatched(host), ['acceptance-designer', 'software-engineer', 'pr-writer'])
  assert.deepEqual(reviewed(host), [
    ['business-alignment-lens', 'testability-lens'], ['finding-refuter'],
    ['test-integrity-lens', 'architecture-boundaries-lens', 'cold-reader-lens', 'quality-gates-lens'], ['finding-refuter'],
  ])
  assert.equal(dispatched(host).length + reviewed(host).flat().length, 11)
  assert.deepEqual(host.human.questions.map(({ kind }) => kind), ['scenario-review'])
})

test('the regression review reads the story, the test and its red run; a person who refuses the test sends it back before any correction', async () => {
  const host = fixing({ scenarioReviews: [{ answer: 'REVISE', reason: 'the issue says 20.00, not 10.00' }, { answer: 'APPROVED' }] }, reproduces, reproducesBetter, corrects)

  const outcome = await host.start(STORY)

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(steps(host).slice(0, 7), ['distill', 'distill_review', 'scenario_review', 'distill', 'distill_review', 'scenario_review', 'deliver'])
  assert.match(host.agentRunner.dispatches[1].prompt, /the issue says 20\.00, not 10\.00/)
  const [business, testability] = host.agentRunner.batches[0].map(({ prompt }) => prompt)
  for (const prompt of [business, testability]) assert.match(prompt, /#42/)
  assert.match(testability, /logs\/runs\/distill-1-1\/1\.log/)
})

test('each review sends the work back once: a second refusal asks a person instead of running a third pass', async () => {
  const unproven = fixing({}, reproduces, reproducesBetter)
  unproven.agentRunner.review = lenses({ 'business-alignment': [high('business-alignment', 'F1'), high('business-alignment', 'F1')] })

  const waiting = await unproven.start(STORY)

  assert.deepEqual([waiting.status, unproven.human.questions.map(({ kind }) => kind)], ['waiting', ['blocked']])
  assert.deepEqual(reviews(unproven).map(([step, visit, outcome]) => [step, visit, outcome]), [['distill_review', 1, 'needs-rework'], ['distill_review', 2, 'needs-rework']])
  assert.deepEqual(dispatched(unproven), ['acceptance-designer', 'acceptance-designer'])

  const uncorrected = fixing({}, reproduces, corrects, correctsAgain)
  uncorrected.agentRunner.review = lenses({ 'cold-reader': [high('cold-reader', 'F1'), high('cold-reader', 'F1')] })

  const left = await uncorrected.start(STORY)

  assert.deepEqual([left.status, uncorrected.human.questions.map(({ kind }) => kind)], ['waiting', ['scenario-review', 'blocked']])
  assert.deepEqual(reviews(uncorrected).map(([step, visit, outcome]) => [step, visit, outcome]), [['distill_review', 1, 'approved'], ['scenario_review', 1, 'answered'], ['deliver_review', 1, 'needs-rework'], ['deliver_review', 2, 'needs-rework']])
})

const DESIGN_DOCUMENTS = ['docs/adr/adr-007-charge-once.md', 'docs/architecture/context-map.md', 'docs/domain/event-model/payment.md']

test('neither the agent that writes the test nor the one that corrects the code may write an ADR or a design document', async () => {
  const designs = agent({ work: ({ git }) => git.change(...DESIGN_DOCUMENTS) })
  const refusedOn = async (step, ...agents) => {
    const host = fixing({}, ...agents, designs, () => () => ({ ok: false, unavailable: true, text: '' }))
    await host.start(STORY)
    return host.events().find((event) => event.type === 'step.recorded' && event.step === step && event.outcome === 'failed')
  }

  for (const refused of [await refusedOn('distill'), await refusedOn('deliver', reproduces)]) {
    assert.equal(refused?.code, 'write-scope')
    for (const path of DESIGN_DOCUMENTS) assert.ok(refused.failures.includes(`out of write scope: ${path}`), refused.failures.join('\n'))
  }
})
