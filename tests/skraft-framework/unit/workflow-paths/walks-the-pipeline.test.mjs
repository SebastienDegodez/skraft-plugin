// The pipeline the plugin ships, the whole workflow from research to the pull request, path by path:
// each scenario takes a run along a route and asserts the edges it took; the last one checks that
// these paths walk every edge of the workflow, and every loop to its max_visits.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, finding, lenses, nominal, reworkCycle, says, scripted, SLUG } from '../support/pipeline-host.mjs'
import { ADR_1, adrText, afterDesign, architect } from '../support/decisions.mjs'
import { routeOf, takenEdges, transitions, unwalked } from './support.mjs'

const contradicts = says('consistency', 'fail', [finding('F1', 'blocker', 'the ADR contradicts the context map')])
const uncovered = says('coverage', 'fail', [finding('F1', 'blocker', 'AC-2 has no scenario', { location: 'tests/Acceptance/checkout.feature:1' })])
const untested = says('test-integrity', 'fail', [finding('F1', 'blocker', 'the refund test asserts nothing', { gate: 'G7', location: 'tests/CheckoutTests.cs:9' })])

/** The nominal agents with more passes of one of them: the researcher, the architect, DISTILL, DELIVER by their index. @param {any} it @param {number} at @param {number} more */
const withPasses = (it, at, more) => {
  const agents = nominal(it)
  const again = at === 3 ? () => agent({ work: reworkCycle(SLUG, 'Refund') })(it) : () => agent({ fill: false, work: () => {} })(it)
  return [...agents.slice(0, at + 1), ...Array.from({ length: more }, again), ...agents.slice(at + 1)]
}
/** An architect proposing ADR-001, then the agents after the design. @param {any} it @param {number} designs */
const proposing = (it, designs) => [agent()(it), ...Array.from({ length: designs }, (_, round) => architect({ [ADR_1]: adrText({ title: `Card payment ${round + 1}` }) })(it)), ...afterDesign(it)]

/**
 * A pipeline run whose agents, lenses and human are scripted, run until it stops.
 * @param {(it: any) => Function[]} script
 * @param {{ byLens?: Record<string, string[]>, answers?: object[], scenarioReviews?: object[] }} [options]
 */
const walk = async (script, { byLens = {}, ...options } = {}) => {
  const host = scripted(options, script)
  host.agentRunner.review = lenses(byLens)
  const outcome = await host.start()
  return { edges: await takenEdges(host.deps, host.events()), outcome }
}

/** Every step from DISTILL to the pull request, passing once. */
const FROM_DISTILL = /** @type {Array<[string, number]>} */ ([
  ['distill -> distill_review', 1], ['distill_review -APPROVED-> scenario_review', 1], ['scenario_review -APPROVED-> deliver', 1],
  ['deliver -> deliver_review', 1], ['deliver_review -APPROVED-> visuals', 1], ['visuals -> pr_writer', 1], ['pr_writer -> publish', 1], ['publish -> exit', 1],
])
/** Research, then the design reviewed and its ADR ratified, once. */
const TO_DISTILL = /** @type {Array<[string, number]>} */ ([
  ['research -> design', 1], ['design -> design_review', 1], ['design_review -APPROVED-> adr', 1], ['adr -RATIFIED-> distill', 1],
])

const PATHS = /** @type {Record<string, { walk: () => Promise<any>, route: Array<[string, number]>, end: [string, string | null] }>} */ ({
  'Given a story, research, DESIGN, DISTILL and DELIVER each pass their review, and the run publishes its pull request': {
    walk: () => walk(nominal),
    route: [...TO_DISTILL, ...FROM_DISTILL],
    end: ['done', null],
  },
  'Given a design the DESIGN review finds a blocker in, the architect designs again with its findings, then the run goes on': {
    walk: () => walk((it) => withPasses(it, 1, 1), { byLens: { consistency: [contradicts] } }),
    route: [['research -> design', 1], ['design -> design_review', 2], ['design_review -NEEDS_REWORK-> design', 1], ...TO_DISTILL.slice(2), ...FROM_DISTILL],
    end: ['done', null],
  },
  'Given a blocker the architect never fixes, the third DESIGN review asks a person': {
    walk: () => walk((it) => withPasses(it, 1, 2), { byLens: { consistency: [contradicts, contradicts, contradicts] } }),
    route: [['research -> design', 1], ['design -> design_review', 3], ['design_review -NEEDS_REWORK-> design', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given an ADR a person rejects, the architect designs again with the reason, and the person ratifies the next one': {
    walk: () => walk((it) => proposing(it, 2), { answers: [{ answer: 'REJECTED', reason: 'Use the bank gateway.' }, { answer: 'RATIFIED' }] }),
    route: [['research -> design', 1], ['design -> design_review', 2], ['design_review -APPROVED-> adr', 2], ['adr -RATIFIED-> distill', 1], ['adr -REJECTED-> design', 1], ...FROM_DISTILL],
    end: ['done', null],
  },
  'Given a person who rejects the ADR twice, the second rejection stops the run': {
    walk: () => walk((it) => proposing(it, 2), { answers: [{ answer: 'REJECTED', reason: 'round 1' }, { answer: 'REJECTED', reason: 'round 2' }] }),
    route: [['research -> design', 1], ['design -> design_review', 2], ['design_review -APPROVED-> adr', 2], ['adr -REJECTED-> design', 1]],
    end: ['waiting', 'blocked'],
  },
  'Given acceptance tests the DISTILL review finds a blocker in, DISTILL works again with its findings, then the run goes on': {
    walk: () => walk((it) => withPasses(it, 2, 1), { byLens: { coverage: [uncovered] } }),
    route: [...TO_DISTILL, ['distill -> distill_review', 2], ['distill_review -NEEDS_REWORK-> distill', 1], ...FROM_DISTILL.slice(1)],
    end: ['done', null],
  },
  'Given a blocker DISTILL never fixes, the third DISTILL review asks a person': {
    walk: () => walk((it) => withPasses(it, 2, 2), { byLens: { coverage: [uncovered, uncovered, uncovered] } }),
    route: [...TO_DISTILL, ['distill -> distill_review', 3], ['distill_review -NEEDS_REWORK-> distill', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given scenarios a person sends back, DISTILL works again with the corrections, then the run goes on': {
    walk: () => walk((it) => withPasses(it, 2, 1), { scenarioReviews: [{ answer: 'REVISE', reason: 'S1 is a refused card.' }, { answer: 'APPROVED' }] }),
    route: [...TO_DISTILL, ['distill -> distill_review', 2], ['distill_review -APPROVED-> scenario_review', 2], ['scenario_review -APPROVED-> deliver', 1], ['scenario_review -REVISE-> distill', 1], ...FROM_DISTILL.slice(3)],
    end: ['done', null],
  },
  'Given a person who sends the scenarios back every time, the third REVISE stops the run': {
    walk: () => walk((it) => withPasses(it, 2, 2), { scenarioReviews: Array(3).fill({ answer: 'REVISE', reason: 'Again.' }) }),
    route: [...TO_DISTILL, ['distill -> distill_review', 3], ['distill_review -APPROVED-> scenario_review', 3], ['scenario_review -REVISE-> distill', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given code the DELIVER review finds a blocker in, DELIVER works again with its findings, then the run goes on': {
    walk: () => walk((it) => withPasses(it, 3, 1), { byLens: { 'test-integrity': [untested] } }),
    route: [...TO_DISTILL, ...FROM_DISTILL.slice(0, 3), ['deliver -> deliver_review', 2], ['deliver_review -NEEDS_REWORK-> deliver', 1], ...FROM_DISTILL.slice(4)],
    end: ['done', null],
  },
  'Given a blocker DELIVER never fixes, the third DELIVER review asks a person': {
    walk: () => walk((it) => withPasses(it, 3, 2), { byLens: { 'test-integrity': [untested, untested, untested] } }),
    route: [...TO_DISTILL, ...FROM_DISTILL.slice(0, 3), ['deliver -> deliver_review', 3], ['deliver_review -NEEDS_REWORK-> deliver', 2]],
    end: ['waiting', 'blocked'],
  },
})

/** Each path walked once, whichever scenario asks first. */
const walked = new Map()
const walkOf = (/** @type {string} */ title) => {
  if (!walked.has(title)) walked.set(title, PATHS[title].walk())
  return walked.get(title)
}

for (const [title, { route, end }] of Object.entries(PATHS)) {
  test(title, async () => {
    const { edges, outcome } = await walkOf(title)

    assert.deepEqual([outcome.status, outcome.code ?? null], end, outcome.reason)
    assert.deepEqual(routeOf(edges), route)
  })
}

test('the pipeline is the one these paths walk: every edge, and every loop to its max_visits, the edge a run enters by aside', async () => {
  const walks = await Promise.all(Object.keys(PATHS).map(walkOf))
  const shipped = walks[0].edges.filter(({ from }) => from !== 'start')

  assert.deepEqual(transitions(shipped), [
    ['research -> design', null], ['design -> design_review', null], ['design_review -NEEDS_REWORK-> design', 2], ['design_review -APPROVED-> adr', null],
    ['adr -RATIFIED-> distill', null], ['adr -REJECTED-> design', 1], ['distill -> distill_review', null], ['distill_review -NEEDS_REWORK-> distill', 2],
    ['distill_review -APPROVED-> scenario_review', null], ['scenario_review -APPROVED-> deliver', null], ['scenario_review -REVISE-> distill', 2],
    ['deliver -> deliver_review', null], ['deliver_review -NEEDS_REWORK-> deliver', 2], ['deliver_review -APPROVED-> visuals', null],
    ['visuals -> pr_writer', null], ['pr_writer -> publish', null], ['publish -> exit', null],
  ])
  assert.deepEqual(unwalked(shipped, walks), [])
})
