import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, finding, lenses, reviews, says } from '../support/pipeline-host.mjs'
import { BUILT_IN_DESIGN } from '../support/in-memory-host.mjs'
import { architect, designHost, InMemoryArchitectureForge, story } from './support.mjs'

/** The design run of epic 40, whose open stories are numbered from 101. @param {number} stories how many @param {object} [options] the host's */
const epic = (stories, options = {}) => {
  const children = Array.from({ length: stories }, (_, index) => story(101 + index))
  return designHost({ forge: new InMemoryArchitectureForge({ issues: [story(40, { story: false })], children }), slug: 'epic-40', ...options })
}

/** The passes the engine accounted for: the stories of each, and where the run went from it. @param {ReturnType<typeof designHost>['host']} host */
const passesOf = (host) => host.events().filter(({ type }) => type === 'architecture.pass-completed').map(({ stories, next }) => [stories, next])

const numbers = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index)

test('an epic of twenty-one stories is designed in a reviewed pass of twenty, then one of the story left, by the same family of architect, before its one pull-request text', async () => {
  const design = epic(21)
  const { host } = design
  await design.start({ epic: 40 })
  const passes = []
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [], passes })(host), architect({ adrs: [], passes })(host))

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(passes, [20, 1])
  assert.deepEqual(host.agentRunner.dispatches.map(({ agent: name }) => name), ['solution-researcher', 'solution-architect', 'solution-architect', 'pr-writer'])
  assert.deepEqual(reviews(host), [['design_review', 1, 'approved', 'adr'], ['design_review', 2, 'approved', 'adr']])
  assert.deepEqual(passesOf(host), [[numbers(101, 120), 'NEXT'], [[121], 'COMPLETE']])
  // The pass file names the stories of the pass the architect is on, then none once every pass is accounted for.
  assert.deepEqual((await design.plan('plans/architecture-pass.json')).stories, [])
  // A pass that designs new stories is no rework: it is the architect's own family that designs it.
  const architects = host.events().filter(({ type, agent: name }) => type === 'step.started' && name === 'solution-architect')
  assert.deepEqual(architects.map(({ visit, sentBy, feedback, assignment }) => [visit, sentBy ?? null, feedback, assignment.family]), [[1, null, [], 'planner'], [2, null, [], 'planner']])
  // The pull request is written once, after the last pass.
  const types = host.events().map(({ type, step }) => (type === 'step.started' ? step : type))
  assert.ok(types.indexOf('pr_writer') > types.lastIndexOf('architecture.pass-completed'))
  // The briefs of every pass pin what they cite in one commit, once the last pass is designed: none while a pass is left.
  const designs = 'docs(epic-40): design epic-40'
  assert.deepEqual(host.git.engineCommits.map(({ message }) => message.split('\n')[0]), [designs, designs, 'docs(epic-40): pin the documents its briefs cite'])
  assert.deepEqual(host.git.engineCommits.at(-1).paths, numbers(101, 121).map((issue) => `docs/architecture/runs/epic-40/${issue}-card-checkout.md`))
})

test('the review sends the design of each pass back within its own ceiling: a second pass is reworked though the first one used every rework', async () => {
  const design = epic(21)
  const { host } = design
  await design.start({ epic: 40 })
  const passes = []
  host.agentRunner.behaviours.push(agent()(host), ...Array.from({ length: 5 }, () => architect({ adrs: [], passes })(host)))
  const fails = (description, issue) => says('consistency', 'fail', [finding('F1', 'high', description, { location: `docs/architecture/runs/epic-40/${issue}-card-checkout.md:1` })])
  host.agentRunner.review = lenses({ consistency: [fails('two contexts own the payment', 101), fails('the payment still has two owners', 101), says('consistency', 'pass'), fails('the receipt has no owner', 121)] })

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(passes, [20, 20, 20, 1, 1])
  assert.deepEqual(reviews(host).map(([, visit, verdict, next]) => [visit, verdict, next]), [[1, 'needs-rework', 'design'], [2, 'needs-rework', 'design'], [3, 'approved', 'adr'], [4, 'needs-rework', 'design'], [5, 'approved', 'adr']])
  assert.deepEqual(passesOf(host), [[numbers(101, 120), 'NEXT'], [[121], 'COMPLETE']])
})

test('the ceiling a workflow puts on its passes holds across them: an epic of more passes than it allows asks a person at it', async () => {
  const design = epic(61, { files: { '.skraft/design.skraft.dot': BUILT_IN_DESIGN.replace('label="NEXT", max_visits=50', 'label="NEXT", max_visits=2') } })
  const { host } = design
  await design.start({ epic: 40 })
  const passes = []
  host.agentRunner.behaviours.push(agent()(host), ...Array.from({ length: 4 }, () => architect({ adrs: [], passes })(host)))

  const outcome = await design.run()

  assert.deepEqual([outcome.status, outcome.code], ['waiting', 'blocked'], outcome.reason)
  assert.match(outcome.reason, /architecture_pass -> design was taken as often as its max_visits allows/)
  assert.deepEqual(passes, [20, 20, 20])
  assert.deepEqual(passesOf(host).map(([stories, next]) => [stories.length, next]), [[20, 'NEXT'], [20, 'NEXT'], [20, 'NEXT']])
})

test('a run stopped right after the engine accounted for a pass goes on with the next pass, and counts none twice', async () => {
  const design = epic(21)
  const { host } = design
  await design.start({ epic: 40 })
  const passes = []
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [], passes })(host), architect({ adrs: [], passes })(host))
  const append = host.tracking.append.bind(host.tracking)
  host.tracking.append = async (slug, line) => {
    await append(slug, line)
    if (JSON.parse(line).type !== 'architecture.pass-completed') return
    host.tracking.append = append
    throw new Error('the machine stopped')
  }
  await assert.rejects(design.run(), /the machine stopped/)

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(passes, [20, 1])
  assert.deepEqual(passesOf(host), [[numbers(101, 120), 'NEXT'], [[121], 'COMPLETE']])
  assert.deepEqual(host.git.engineCommits.filter(({ message }) => message.includes('pin the documents')).map(({ paths }) => paths.length), [21])
})
