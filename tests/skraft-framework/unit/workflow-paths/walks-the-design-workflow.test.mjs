// The design workflow the plugin ships, path by path: each scenario takes a design run along a
// route and asserts the edges it took; the last one checks that these paths walk every edge of the
// workflow, and every loop to its max_visits.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, finding, lenses, says } from '../support/pipeline-host.mjs'
import { architect, designHost, InMemoryArchitectureForge, PUBLISHING, story } from '../design-run/support.mjs'
import { routeOf, takenEdges, transitions, unwalked } from './support.mjs'

const NEW_ADR = 'docs/adr/adr-002-card-payments.md'
const PROPOSED = '<!-- markdownlint-disable-file -->\n---\nstatus: Proposed\nratified_by: null\ntitle: Card payments\ndecision: Charge cards through the payment gateway\n---\n\n# Card payments\n\n**Status:** Proposed\n'
const INDEX = 'docs/adr/decisions-index.md'
const INDEX_TEXT = '# Decisions\n\n| ADR | Status | Ratified by |\n| --- | --- | --- |\n| ADR-002 | Proposed | |\n'
const contradicts = says('consistency', 'fail', [finding('F1', 'blocker', 'two contexts own the payment', { location: 'docs/architecture/runs/issue-42/42-card-checkout.md:1' })])

/** An open question the architect leaves for a person, by its id. @param {string} id */
const open = (id) => ({ id, issue: 42, criterion: 'AC-1', question: `How is the receipt proved (${id})?`,
  options: [{ id: 'A', label: 'Through the HTTP entry point', consequence: 'The browser proof waits.' }, { id: 'B', label: 'Through the page', consequence: 'The slice holds the page.' }], assumption: 'A' })
/** An architect that leaves those open questions. @param {string[]} ids */
const asking = (ids) => architect({ questions: ids.map(open) })
/** An architect whose briefs cite the ADR it proposes, which a person then ratifies or rejects. */
const proposing = () => architect({ adrs: [NEW_ADR], also: { [NEW_ADR]: PROPOSED, [INDEX]: INDEX_TEXT } })
/** The design run of epic 40, whose twenty-one open stories take two passes. */
const EPIC = { forge: new InMemoryArchitectureForge({ issues: [story(40, { story: false })], children: Array.from({ length: 21 }, (_, index) => story(101 + index)) }), slug: 'epic-40', ...PUBLISHING }

/**
 * A design run started as asked, its researcher then its architects working in turn, its lenses
 * scripted, run until it stops; then each answer given in turn to the question it waits on.
 * @param {Array<ReturnType<typeof architect>>} architects
 * @param {{ answers?: Array<string | [string, string]>, byLens?: Record<string, string[]>, start?: object, options?: object }} [script]
 */
const walk = async (architects, { answers = [], byLens = {}, start = { issue: 42 }, options = PUBLISHING } = {}) => {
  const design = designHost(options)
  await design.start(start)
  design.host.agentRunner.behaviours.push(agent()(design.host), ...architects.map((behaviour) => behaviour(design.host)))
  design.host.agentRunner.review = lenses(byLens)
  let outcome = await design.run()
  for (const given of answers) {
    const [answer, reason] = Array.isArray(given) ? given : [given]
    const question = design.host.events().findLast(({ type }) => type === 'question.asked')
    assert.equal((await design.decide({ key: question.key, answer, ...(reason ? { reason } : {}) })).ok, true, `${answer} to ${question.kind}`)
    outcome = await design.run()
  }
  return { edges: await takenEdges(design.deps, design.host.events()), outcome }
}

/** From the review of the design to the pull request, every step passing once. */
const TO_THE_PULL_REQUEST = /** @type {Array<[string, number]>} */ ([
  ['design_review -APPROVED-> adr', 1], ['adr -RATIFIED-> architecture_pass', 1], ['architecture_pass -COMPLETE-> concurrent_designs', 1],
  ['concurrent_designs -CONTINUE-> pr_writer', 1], ['pr_writer -> publish', 1], ['publish -> exit', 1],
])
/** Every run enters by the place of its contracts, once. */
const ENTERED = /** @type {[string, number]} */ (['contracts_location -BESIDE-> research', 1])
/** From research to the review, once. */
const TO_THE_REVIEW = /** @type {Array<[string, number]>} */ ([
  ['research -> design', 1], ['design -> blocked_stories', 1], ['blocked_stories -CONTINUE-> open_questions', 1], ['open_questions -NONE-> design_review', 1],
])
/** Each edge of a route taken that often. @param {Array<[string, number]>} route @param {number} times */
const times = (route, times) => route.map(([edge]) => /** @type {[string, number]} */ ([edge, times]))

const PATHS = /** @type {Record<string, { walk: () => Promise<any>, route: Array<[string, number]>, end: [string, string | null] }>} */ ({
  'Given a story, it is researched, designed, reviewed, its ADRs ratified and its pass accounted for, then its pull request published': {
    walk: () => walk([architect()]),
    route: [...TO_THE_REVIEW, ...TO_THE_PULL_REQUEST],
    end: ['done', null],
  },
  'Given an epic of more stories than a pass holds, each pass is designed and reviewed in turn, then one pull request': {
    walk: () => walk([architect({ adrs: [] }), architect({ adrs: [] })], { start: { epic: 40 }, options: EPIC }),
    route: [
      ['research -> design', 1], ['design -> blocked_stories', 2], ['blocked_stories -CONTINUE-> open_questions', 2], ['open_questions -NONE-> design_review', 2],
      ['design_review -APPROVED-> adr', 2], ['adr -RATIFIED-> architecture_pass', 2], ['architecture_pass -NEXT-> design', 1], ...TO_THE_PULL_REQUEST.slice(2),
    ],
    end: ['done', null],
  },
  'Given a CI design whose architect left an open question, a person answers it and the architect designs again before the review': {
    walk: () => walk([asking(['Q1']), asking([])], { start: { issue: 42, mode: 'ci' }, answers: ['{"Q1":"b"}'] }),
    route: [['research -> design', 1], ['design -> blocked_stories', 2], ['blocked_stories -CONTINUE-> open_questions', 2], ['open_questions -NONE-> design_review', 1], ['open_questions -ANSWERED-> design', 1], ...TO_THE_PULL_REQUEST],
    end: ['done', null],
  },
  'Given an architect who leaves a new open question after every answer, the third answer stops the design': {
    walk: () => walk([asking(['Q1']), asking(['Q2']), asking(['Q3'])], { start: { issue: 42, mode: 'ci' }, answers: ['{"Q1":"b"}', '{"Q2":"b"}', '{"Q3":"b"}'] }),
    route: [['research -> design', 1], ['design -> blocked_stories', 3], ['blocked_stories -CONTINUE-> open_questions', 3], ['open_questions -ANSWERED-> design', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given a design the review finds a blocker in, the architect designs again with its findings, then the design goes on': {
    walk: () => walk([architect(), architect()], { byLens: { consistency: [contradicts] } }),
    route: [...times(TO_THE_REVIEW.slice(0, 1), 1), ...times(TO_THE_REVIEW.slice(1), 2), ['design_review -NEEDS_REWORK-> design', 1], ...TO_THE_PULL_REQUEST],
    end: ['done', null],
  },
  'Given a blocker the architect never fixes, the third review asks a person': {
    walk: () => walk([architect(), architect(), architect()], { byLens: { consistency: [contradicts, contradicts, contradicts] } }),
    route: [...times(TO_THE_REVIEW.slice(0, 1), 1), ...times(TO_THE_REVIEW.slice(1), 3), ['design_review -NEEDS_REWORK-> design', 2]],
    end: ['waiting', 'blocked'],
  },
  'Given an ADR the architect proposed, a person who rejects it sends the architect back with the reason, then ratifies the next one': {
    walk: () => walk([proposing(), proposing()], { answers: [['REJECTED', 'Charge through the bank instead.'], 'RATIFIED'] }),
    route: [...times(TO_THE_REVIEW.slice(0, 1), 1), ...times(TO_THE_REVIEW.slice(1), 2), ['design_review -APPROVED-> adr', 2], ['adr -RATIFIED-> architecture_pass', 1], ['adr -REJECTED-> design', 1], ...TO_THE_PULL_REQUEST.slice(2)],
    end: ['done', null],
  },
  'Given a person who rejects the proposed ADR twice, the second rejection stops the design': {
    walk: () => walk([proposing(), proposing()], { answers: [['REJECTED', 'Charge through the bank instead.'], ['REJECTED', 'Still not.']] }),
    route: [...times(TO_THE_REVIEW.slice(0, 1), 1), ...times(TO_THE_REVIEW.slice(1), 2), ['design_review -APPROVED-> adr', 2], ['adr -REJECTED-> design', 1]],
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
    assert.deepEqual(routeOf(edges), [ENTERED, ...route])
  })
}

test('the design workflow is the one these paths walk: every edge, and every loop to its max_visits, the edge a run enters by aside', async () => {
  const walks = await Promise.all(Object.keys(PATHS).map(walkOf))
  const shipped = walks[0].edges.filter(({ from }) => from !== 'start')

  assert.deepEqual(transitions(shipped), [
    ['contracts_location -BESIDE-> research', null], ['research -> design', null], ['design -> blocked_stories', null], ['blocked_stories -CONTINUE-> open_questions', null],
    ['open_questions -NONE-> design_review', null], ['open_questions -ANSWERED-> design', 2], ['design_review -NEEDS_REWORK-> design', 2],
    ['design_review -APPROVED-> adr', null], ['adr -RATIFIED-> architecture_pass', null], ['adr -REJECTED-> design', 1],
    ['architecture_pass -NEXT-> design', 50], ['architecture_pass -COMPLETE-> concurrent_designs', null], ['concurrent_designs -CONTINUE-> pr_writer', null],
    ['pr_writer -> publish', null], ['publish -> exit', null],
  ])
  // Fifty passes of twenty stories are an epic of a thousand: their ceiling is a guard no path walks.
  assert.deepEqual(unwalked(shipped, walks), ['architecture_pass -NEXT-> design is walked to its max_visits 50 by no path'])
})
