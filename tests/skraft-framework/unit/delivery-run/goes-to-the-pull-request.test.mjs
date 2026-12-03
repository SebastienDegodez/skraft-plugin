import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, green } from '../support/pipeline-host.mjs'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { PUBLISHING } from '../design-run/support.mjs'
import { deliveryHost, InMemoryArchitectureForge, InMemoryArchitectureRepository, merged, STORY } from './support.mjs'

/**
 * The delivery of story 42 on the brief merged for it, run to its pull request: DISTILL commits
 * the acceptance test red, DELIVER makes it green, every lens passes.
 * @param {Parameters<typeof deliveryHost>[0]} [options]
 */
export const deliveredToReview = async (options = {}) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' }, tracked: [] } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: merged() }), git, ...PUBLISHING, ...options })
  await delivery.start({ issue: 42 })
  const { host } = delivery
  host.agentRunner.behaviours.push(
    agent({ work: ({ git: repository }) => repository.commit('test(issue-42): acceptance of the card payment', ['tests/Acceptance/CheckoutAcceptanceTests.cs'], 'Refs: #42') })(host),
    agent({ work: green('issue-42', 'Checkout', 'Refs: #42') })(host),
  )
  return { ...delivery, outcome: await delivery.run() }
}

test('a delivery publishes one pull request that delivers its story: a feature, citing the issue its merge closes', async () => {
  const { host, outcome } = await deliveredToReview()

  assert.equal(outcome.status, 'done', outcome.reason)
  const [pullRequest, ...others] = host.codeHost.pullRequests
  assert.deepEqual(others, [])
  assert.match(pullRequest.title, /^feat: .* \(#42\)$/)
  assert.match(pullRequest.body, /^Closes #42$/m)
})
