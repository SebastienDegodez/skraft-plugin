import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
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
  assert.equal(host.codeHost.pullRequests.length, 1)
})
