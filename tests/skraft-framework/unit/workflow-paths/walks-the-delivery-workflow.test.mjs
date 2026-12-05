// The delivery workflow the plugin ships, path by path: each scenario takes a run of story 42 along
// a route and asserts the edges it took; the last one checks that these paths walk every edge of
// the workflow, and every loop to its max_visits.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, finding, green, lenses, reworkCycle, says } from '../support/pipeline-host.mjs'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, briefText, deliveryHost, headerOf, InMemoryArchitectureForge, InMemoryArchitectureRepository, lightDesigner, MAP, merged, STORY, story } from '../delivery-run/support.mjs'
import { routeOf, takenEdges, transitions, unwalked } from './support.mjs'

const REFS = 'Refs: #42'
const NO_BRIEF = { [MAP]: '# Context map\n' }
/** A brief merged for the story that the delivery cannot rely on: its header is no JSON. */
const UNRELIABLE = merged({ [BRIEF]: briefText('{') })
/** A brief designed when the story's issue read otherwise. */
const OUTDATED = merged({ [BRIEF]: briefText(headerOf({}, story(42, { body: 'AC-1: the receipt is visible.' }))) })
const NEW_ADR = 'docs/adr/adr-002-card-payments.md'
const PROPOSED = '---\nstatus: Proposed\nratified_by: null\ndecision: Charge cards through the payment gateway\n---\n\n# Card payments\n\n**Status:** Proposed\n'

/** A light designer whose brief cites the ADR it writes, which a person then reads. */
const withAdr = () => lightDesigner({ header: (header) => ({ ...header, adrs: [NEW_ADR], criteria: [{ id: 'AC-1', components: ['api'], adrs: [NEW_ADR] }] }), files: { [NEW_ADR]: PROPOSED } })
/** The acceptance designer committing the story's acceptance test red. */
const red = () => agent({ work: ({ git }) => git.commit('test(issue-42): acceptance of the card payment', ['tests/Acceptance/CheckoutAcceptanceTests.cs'], REFS) })
/** The acceptance designer on a pass sent back, which commits nothing new. */
const again = () => agent({ work: () => {} })
/** The software engineer making it green, then reworking what the review found. */
const greened = () => agent({ work: green('issue-42', 'Checkout', REFS) })
const reworked = () => agent({ work: reworkCycle('issue-42', 'Refund', REFS) })
const uncovered = says('coverage', 'fail', [finding('F1', 'blocker', 'AC-2 has no scenario', { location: 'tests/Acceptance/checkout.feature:1' })])
const untested = says('test-integrity', 'fail', [finding('F1', 'blocker', 'the refund test asserts nothing', { gate: 'G7', location: 'tests/CheckoutTests.cs:9' })])

/**
 * The delivery of story 42 on that base branch, its agents and lenses scripted, run until it stops;
 * then each answer given in turn to the question it waits on, the run going on after each.
 * @param {Record<string, string>} base @param {Array<(host: any) => Function>} agents
 * @param {{ answers?: Array<string | [string, string]>, byLens?: Record<string, string[]>, scenarioReviews?: Array<{ answer: string, reason?: string }> }} [script]
 */
const walk = async (base, agents, { answers = [], byLens = {}, scenarioReviews = undefined } = {}) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' }, tracked: [] } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: base }), git, ...PUBLISHING, ...(scenarioReviews ? { scenarioReviews } : {}) })
  await delivery.start({ issue: 42 })
  delivery.host.agentRunner.behaviours.push(...agents.map((behaviour) => behaviour(delivery.host)))
  delivery.host.agentRunner.review = lenses(byLens)
  let outcome = await delivery.run()
  for (const given of answers) {
    const [answer, reason] = Array.isArray(given) ? given : [given]
    const question = delivery.host.events().findLast(({ type }) => type === 'question.asked')
    assert.equal((await delivery.decide({ key: question.key, answer, ...(reason ? { reason } : {}) })).ok, true, `${answer} to ${question.kind}`)
    outcome = await delivery.run()
  }
  return { edges: await takenEdges(delivery.deps, delivery.host.events()), outcome }
}

/** From DISTILL to the pull request, every step passing once. */
const TO_THE_PULL_REQUEST = /** @type {Array<[string, number]>} */ ([
  ['distill -> distill_review', 1], ['distill_review -APPROVED-> scenario_review', 1], ['scenario_review -APPROVED-> deliver', 1],
  ['deliver -> deliver_review', 1], ['deliver_review -APPROVED-> visuals', 1], ['visuals -> pr_writer', 1], ['pr_writer -> publish', 1], ['publish -> exit', 1],
])

const PATHS = /** @type {Record<string, { walk: () => Promise<any>, route: Array<[string, number]>, end: [string, string | null] }>} */ ({
  'Given a brief a design run merged for the story, the delivery goes from DISTILL to its pull request': {
    walk: () => walk(merged(), [red(), greened()]),
    route: [['architecture_mode -BRIEF-> distill', 1], ...TO_THE_PULL_REQUEST],
    end: ['done', null],
  },
  'Given no brief, a light designer writes one; with nothing for a person to read, the engine approves it and DISTILL follows': {
    walk: () => walk(NO_BRIEF, [lightDesigner(), red(), greened()]),
    route: [['architecture_mode -ABSENT-> light_design', 1], ['light_design -> light_design_review', 1], ['light_design_review -APPROVED-> distill', 1], ...TO_THE_PULL_REQUEST],
    end: ['done', null],
  },
  'Given a brief the delivery cannot rely on, it waits for a design; RESUME reads the base branch again, CONTINUE delivers on a light design': {
    walk: () => walk(UNRELIABLE, [lightDesigner(), red(), greened()], { answers: ['RESUME', 'CONTINUE'] }),
    route: [
      ['architecture_mode -WAIT-> design_wait', 2], ['design_wait -RESUME-> architecture_mode', 1], ['design_wait -CONTINUE-> light_design', 1],
      ['light_design -> light_design_review', 1], ['light_design_review -APPROVED-> distill', 1], ...TO_THE_PULL_REQUEST,
    ],
    end: ['done', null],
  },
  'Given a brief designed before its issue changed, REDESIGN waits for a new design; once asked again, KEEP delivers on the brief': {
    walk: () => walk(OUTDATED, [red(), greened()], { answers: ['REDESIGN', 'RESUME', 'KEEP'] }),
    route: [
      ['architecture_mode -BRIEF-> distill', 1], ['architecture_mode -CHANGED-> architecture_refresh', 2],
      ['architecture_refresh -KEEP-> architecture_mode', 1], ['architecture_refresh -REDESIGN-> design_wait', 1], ['design_wait -RESUME-> architecture_mode', 1], ...TO_THE_PULL_REQUEST,
    ],
    end: ['done', null],
  },
  'Given a light design that wrote an ADR, a person reads it: REVISE sends it back, DESIGN waits for a design, APPROVED goes on to DISTILL': {
    walk: () => walk(NO_BRIEF, [withAdr(), withAdr(), withAdr(), red(), greened()], { answers: [['REVISE', 'Charge a refused card once more.'], 'DESIGN', 'CONTINUE', 'APPROVED'] }),
    route: [
      ['architecture_mode -ABSENT-> light_design', 1], ['design_wait -CONTINUE-> light_design', 1], ['light_design -> light_design_review', 3],
      ['light_design_review -APPROVED-> distill', 1], ['light_design_review -REVISE-> light_design', 1], ['light_design_review -DESIGN-> design_wait', 1], ...TO_THE_PULL_REQUEST,
    ],
    end: ['done', null],
  },
  'Given a person who sends the light design back every time, the third REVISE stops the delivery': {
    walk: () => walk(NO_BRIEF, [withAdr(), withAdr(), withAdr()], { answers: [['REVISE', 'Again.'], ['REVISE', 'Again.'], ['REVISE', 'Again.']] }),
    route: [['architecture_mode -ABSENT-> light_design', 1], ['light_design -> light_design_review', 3], ['light_design_review -REVISE-> light_design', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given a person who asks for a design at every light design, the third DESIGN stops the delivery': {
    walk: () => walk(NO_BRIEF, [withAdr(), withAdr(), withAdr()], { answers: ['DESIGN', 'CONTINUE', 'DESIGN', 'CONTINUE', 'DESIGN'] }),
    route: [
      ['architecture_mode -ABSENT-> light_design', 1], ['design_wait -CONTINUE-> light_design', 2], ['light_design -> light_design_review', 3], ['light_design_review -DESIGN-> design_wait', 2],
    ],
    end: ['waiting', 'blocked'],
  },
  'Given acceptance tests the DISTILL review finds a blocker in, DISTILL works again with its findings, then the delivery goes on': {
    walk: () => walk(merged(), [red(), again(), greened()], { byLens: { coverage: [uncovered] } }),
    route: [['architecture_mode -BRIEF-> distill', 1], ['distill -> distill_review', 2], ['distill_review -NEEDS_REWORK-> distill', 1], ...TO_THE_PULL_REQUEST.slice(1)],
    end: ['done', null],
  },
  'Given a blocker DISTILL never fixes, the third DISTILL review asks a person': {
    walk: () => walk(merged(), [red(), again(), again()], { byLens: { coverage: [uncovered, uncovered, uncovered] } }),
    route: [['architecture_mode -BRIEF-> distill', 1], ['distill -> distill_review', 3], ['distill_review -NEEDS_REWORK-> distill', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given scenarios a person sends back, DISTILL works again with the corrections, then the delivery goes on': {
    walk: () => walk(merged(), [red(), again(), greened()], { scenarioReviews: [{ answer: 'REVISE', reason: 'S1 is a refused card.' }, { answer: 'APPROVED' }] }),
    route: [['architecture_mode -BRIEF-> distill', 1], ['distill -> distill_review', 2], ['distill_review -APPROVED-> scenario_review', 2], ['scenario_review -APPROVED-> deliver', 1], ['scenario_review -REVISE-> distill', 1], ...TO_THE_PULL_REQUEST.slice(3)],
    end: ['done', null],
  },
  'Given a person who sends the scenarios back every time, the third REVISE stops the delivery': {
    walk: () => walk(merged(), [red(), again(), again()], { scenarioReviews: Array(3).fill({ answer: 'REVISE', reason: 'Again.' }) }),
    route: [['architecture_mode -BRIEF-> distill', 1], ['distill -> distill_review', 3], ['distill_review -APPROVED-> scenario_review', 3], ['scenario_review -REVISE-> distill', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given code the DELIVER review finds a blocker in, DELIVER works again with its findings, then the delivery goes on': {
    walk: () => walk(merged(), [red(), greened(), reworked()], { byLens: { 'test-integrity': [untested] } }),
    route: [['architecture_mode -BRIEF-> distill', 1], ...TO_THE_PULL_REQUEST.slice(0, 3), ['deliver -> deliver_review', 2], ['deliver_review -NEEDS_REWORK-> deliver', 1], ...TO_THE_PULL_REQUEST.slice(4)],
    end: ['done', null],
  },
  'Given a blocker DELIVER never fixes, the third DELIVER review asks a person': {
    walk: () => walk(merged(), [red(), greened(), reworked(), reworked()], { byLens: { 'test-integrity': [untested, untested, untested] } }),
    route: [['architecture_mode -BRIEF-> distill', 1], ...TO_THE_PULL_REQUEST.slice(0, 3), ['deliver -> deliver_review', 3], ['deliver_review -NEEDS_REWORK-> deliver', 2]],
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

test('the delivery workflow is the one these paths walk: every edge, and every loop to its max_visits, the edge a run enters by aside', async () => {
  const walks = await Promise.all(Object.keys(PATHS).map(walkOf))
  const shipped = walks[0].edges.filter(({ from }) => from !== 'start')

  assert.deepEqual(transitions(shipped), [
    ['architecture_mode -BRIEF-> distill', null], ['architecture_mode -ABSENT-> light_design', null], ['architecture_mode -WAIT-> design_wait', null],
    ['architecture_mode -CHANGED-> architecture_refresh', null], ['architecture_refresh -KEEP-> architecture_mode', 50], ['architecture_refresh -REDESIGN-> design_wait', null],
    ['design_wait -RESUME-> architecture_mode', 50], ['design_wait -CONTINUE-> light_design', null], ['light_design -> light_design_review', null],
    ['light_design_review -APPROVED-> distill', null], ['light_design_review -REVISE-> light_design', 2], ['light_design_review -DESIGN-> design_wait', 2],
    ['distill -> distill_review', null], ['distill_review -NEEDS_REWORK-> distill', 2], ['distill_review -APPROVED-> scenario_review', null],
    ['scenario_review -APPROVED-> deliver', null], ['scenario_review -REVISE-> distill', 2], ['deliver -> deliver_review', null],
    ['deliver_review -NEEDS_REWORK-> deliver', 2], ['deliver_review -APPROVED-> visuals', null], ['visuals -> pr_writer', null], ['pr_writer -> publish', null], ['publish -> exit', null],
  ])
  // A person, not a loop, ends the waits on a design: their ceiling of 50 is a guard no path walks.
  const guards = ['architecture_refresh -KEEP-> architecture_mode is walked to its max_visits 50 by no path', 'design_wait -RESUME-> architecture_mode is walked to its max_visits 50 by no path']
  assert.deepEqual(unwalked(shipped, walks), guards)
})
