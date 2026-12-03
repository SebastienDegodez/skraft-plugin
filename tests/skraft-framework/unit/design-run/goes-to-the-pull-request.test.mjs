import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, prWriter } from '../support/pipeline-host.mjs'
import { architect, designHost, PUBLISHING } from './support.mjs'

test('research and a reviewed story design publish one research comment and one architecture pull request', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect()(host))
  const outcome = await design.run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(host.agentRunner.dispatches.map(({ agent: name }) => name), ['solution-researcher', 'solution-architect', 'pr-writer'])
  assert.deepEqual(host.agentRunner.reviewed().map(({ agent: name }) => name), ['consistency-lens', 'architecture-compliance-lens', 'fitness-lens'])
  // The research is kept on the root issue once, before the architect starts.
  const comments = host.codeHost.comments.filter(({ body }) => body.startsWith('<!-- skraft:research:v1 -->'))
  assert.equal(comments.length, 1)
  assert.equal(comments[0].edits, 0)
  assert.match(comments[0].body, /Findings for research\./)
  // The engine accounts for the stories of the pass before the pull request.
  assert.deepEqual(host.events().filter(({ type }) => type === 'architecture.pass-completed').map(({ step, visit, stories, next }) => [step, visit, stories, next]), [['architecture_pass', 1, [42], 'COMPLETE']])
  const [pullRequest, ...others] = host.codeHost.pullRequests
  assert.deepEqual(others, [])
  // Its title follows the commit convention, as the architecture it holds is documentation, and cites no issue.
  assert.equal(pullRequest.title, 'docs: Pay by card at checkout')
  // Merging the architecture delivers no story: the pull request refers to its issue and never closes it.
  assert.match(pullRequest.body, /^Refs #42$/m)
  assert.doesNotMatch(pullRequest.body, /Closes #42/)
})

/** The title of the pull request of story 42's design, its pr-writer's summary given. @param {string} summary */
const publishedTitle = async (summary) => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect()(host))
  host.prWriters.push(prWriter({ summary }))
  const outcome = await design.run()
  assert.equal(outcome.status, 'done', outcome.reason)
  return host.codeHost.pullRequests[0].title
}

test('a summary the pr-writer already typed is the title as it is; one its type makes too long is cut so that the whole title holds 72 characters', async () => {
  assert.equal(await publishedTitle('docs(checkout): pay by card'), 'docs(checkout): pay by card')
  const summary = 'Pay by card at checkout, keep the receipt and mail it to the customer'
  assert.equal(await publishedTitle(summary), `docs: ${summary.slice(0, 65)}…`)
})
