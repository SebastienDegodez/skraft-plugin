import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  FakeHasher, FixedClock, InMemoryAgentCatalog, InMemoryCodeHost, InMemoryGit, InMemoryPullRequests, InMemoryRunLock, InMemoryTracking, InMemoryUserSettings, InMemoryWorkflowSource, InMemoryWorkspace,
  ManualTimer, passing,
} from '../support/in-memory-host.mjs'
import { API } from '../support/pipeline-host.mjs'
import { reviewThroughLoop } from '../../../../plugins/skraft-deliver/engine/drivers/cli/review-loop.mjs'
import { pendingDispatches } from '../../../../plugins/skraft-deliver/engine/drivers/cli/loop-agent-runner.mjs'

const MINUTE = 60_000
const SLUG = 'pr-12'
const PULL_REQUEST = Object.freeze({
  number: 12, url: 'https://github.example.com/acme/shop/pull/12', title: 'Discount at checkout', body: 'Applies a 10% discount to orders above 100.',
  base: Object.freeze({ ref: 'main', sha: 'main-tip' }), head: Object.freeze({ ref: 'discount', sha: 'root-1' }),
})

/**
 * The review of pull request #12 as the command line runs it: the working copy on its head, the
 * forge and the review folder hand-written doubles, the lenses handed over to whoever conducts it.
 */
const reviewSession = () => {
  const reviews = new InMemoryTracking({ root: '/work/.copilot-tracking/skraft-reviews' })
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { 'main-tip': 'root-0' } } } })
  git.holds('main-tip', { 'skraft-deliver-config.json': JSON.stringify({ components: [API] }) })
  const pullRequests = new InMemoryPullRequests({ pullRequests: [PULL_REQUEST] })
  const clock = new FixedClock('2026-10-20T09:00:00.000Z')
  const adapters = {
    forges: { github: { codeHost: new InMemoryCodeHost(), pullRequests } }, reviewJournal: reviews, reviewFiles: reviews, workspace: new InMemoryWorkspace({}),
    userSettings: new InMemoryUserSettings(), sourceControl: git, workflowSource: new InMemoryWorkflowSource(), agentCatalog: new InMemoryAgentCatalog(),
    hasher: new FakeHasher(), clock, journalKeys: reviews.journalKeys, reviewLock: new InMemoryRunLock(reviews),
    reviewFolder: { contained: async () => true, holdsTracked: async () => false }, timer: new ManualTimer(),
  }
  const loop = { adapters, log: () => {}, confirm: async () => null, then: { next: 'next', record: 'record', review: () => 'review --record' } }
  const review = (record = false) => reviewThroughLoop(loop, { number: 12, publish: false, workingCopyName: 'shop', record })
  return { reviews, git, pullRequests, clock, review }
}

/** The lenses handed over work that long, each saves a passing reply, and the review records them. */
const lensesWorked = async ({ reviews, clock, review }, ms) => {
  clock.sleep(ms)
  for (const dispatch of await pendingDispatches(reviews, SLUG)) await reviews.write(SLUG, dispatch.reply, `${passing(dispatch)}\nskraft-reply: ${dispatch.token}\n`)
  return review(true)
}

test('a pass of a review lasts as long as its lenses worked, though another command records them, the time between two passes left out', async () => {
  const session = reviewSession()
  session.git.commit('feat: discount', ['src/Discount.cs'])
  assert.equal((await session.review()).dispatches.length, 3)
  assert.deepEqual([(await lensesWorked(session, 8 * MINUTE)).status], ['APPROVED'])
  // The author pushes a commit half an hour later; the second pass takes three minutes.
  session.clock.sleep(30 * MINUTE)
  session.git.commit('docs: record the discount decision', ['docs/adr/adr-002-discount.md'])
  session.pullRequests.pullRequests[0] = { ...PULL_REQUEST, head: { ref: 'discount', sha: 'root-2' } }
  assert.equal((await session.review()).status, 'dispatch')
  const second = await lensesWorked(session, 3 * MINUTE)
  assert.deepEqual([second.status, second.pass], ['APPROVED', 2])
  const recorded = session.reviews.journal(SLUG).filter(({ type }) => type === 'step.recorded')
  assert.deepEqual(recorded.map(({ visit, durationMs }) => [visit, durationMs / MINUTE]), [[1, 8], [2, 3]])
})
