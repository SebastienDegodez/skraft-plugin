import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loadWorkflow } from '../../../../plugins/skraft-framework/engine/application/workflow/load-workflow.mjs'
import { SHIPPED_WORKFLOWS } from '../support/in-memory-host.mjs'
import { edit, host } from '../workflow/support.mjs'

/**
 * From the acceptance tests to the exit, the three workflows that deliver a story are written out
 * each in its own file. What one of them does otherwise than the pipeline is declared here, `-` for
 * what the pipeline holds and it does not, `+` for what it holds instead; anything else is a drift.
 */
const DECLARED = Object.freeze({
  delivery: [],
  fix: [
    '- distill_review {"kind":"review","phase":"DISTILL","lenses":["coverage","business-alignment","testability","boundary-enforcement"],"mandatory":true,"refuter":true}',
    '+ distill_review {"kind":"call","phase":"DISTILL","lenses":["business-alignment","testability"],"mandatory":true,"refuter":true,"calls":"regression-review"}',
    '- distill_review -> distill {"label":"NEEDS_REWORK","maxVisits":2}',
    '+ distill_review -> distill {"label":"NEEDS_REWORK","maxVisits":1}',
    '- deliver_review -> deliver {"label":"NEEDS_REWORK","maxVisits":2}',
    '+ deliver_review -> deliver {"label":"NEEDS_REWORK","maxVisits":1}',
  ],
})

/** What a node says, without what it leaves unsaid nor the ids of the nodes of its review. @param {object} node */
const said = ({ id, fanOut, branches, refutedBy, call, refuter, ...node }) => {
  const own = Object.entries(node).filter(([, value]) => value !== null && !(Array.isArray(value) && value.length === 0))
  const review = refutedBy === null ? {} : { ...(refuter === null ? {} : { family: refuter }), refuter: refutedBy.mandatory }
  return JSON.stringify({ ...Object.fromEntries(own), ...review, ...(call === null ? {} : { calls: call.workflow }) })
}

/** One line per node and per edge of the workflow, from `distill` to the exit. @param {string} text */
const endingOf = async (text) => {
  const { workflow } = await loadWorkflow(host({ builtIn: text }).deps, {})
  const reached = ['distill']
  for (const at of reached) reached.push(...new Set(workflow.edges.filter(({ from, to }) => from === at && !reached.includes(to)).map(({ to }) => to)))
  return [
    ...reached.map((id) => `${id} ${said(workflow.nodes[id])}`),
    ...workflow.edges.filter(({ from }) => reached.includes(from)).map(({ from, to, label, maxVisits }) => `${from} -> ${to} ${JSON.stringify({ label, maxVisits })}`),
  ]
}

/** How the ending of each workflow departs from the pipeline's. @param {Record<string, string>} [changed] the text of a workflow, by name */
const departures = async (changed = {}) => {
  const ending = (/** @type {string} */ name) => endingOf(changed[name] ?? SHIPPED_WORKFLOWS[name])
  const pipeline = await ending('pipeline')
  const from = async (/** @type {string} */ name) => {
    const own = await ending(name)
    return [...pipeline.filter((line) => !own.includes(line)).map((line) => `- ${line}`), ...own.filter((line) => !pipeline.includes(line)).map((line) => `+ ${line}`)].sort()
  }
  return { delivery: await from('delivery'), fix: await from('fix') }
}

const declared = Object.fromEntries(Object.entries(DECLARED).map(([name, lines]) => [name, [...lines].sort()]))

test('pipeline, delivery and fix end the same way from the acceptance tests to the exit, but for what each declares', async () => {
  assert.ok('fix' in SHIPPED_WORKFLOWS, 'the plugin ships no workflows/fix.skraft.dot')
  assert.deepEqual(await departures(), declared)
})

test('a change of one ending alone is a drift: a node, an edge, a loop, in any of the three', async () => {
  const changes = [
    ['visuals -> pr_writer -> publish -> exit', 'visuals -> second -> pr_writer -> publish -> exit\n  second [shape=box, agent="software-engineer", phase="DELIVER"]'],
    ['scenario_review -> distill [label="REVISE", max_visits=2]', 'scenario_review -> distill [label="REVISE", max_visits=3]'],
    ['publish="playwright-visuals", when="frontend"', 'publish="playwright-visuals"'],
    ['workflow="review", mandatory=true', 'workflow="review"'],
  ]
  for (const name of ['pipeline', 'delivery', 'fix']) {
    for (const change of changes) {
      assert.notDeepEqual(await departures({ [name]: edit(SHIPPED_WORKFLOWS[name], /** @type {[string, string]} */ (change)) }), declared, `${name}: ${change[1]}`)
    }
  }
})
