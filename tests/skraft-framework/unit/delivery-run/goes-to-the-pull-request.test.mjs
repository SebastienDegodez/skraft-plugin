import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, green } from '../support/pipeline-host.mjs'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { PUBLISHING } from '../design-run/support.mjs'
import { createPublish } from '../../../../plugins/skraft-framework/engine/application/publish/publish-usecase.mjs'
import { ARCHITECTURE_LINES, BRIEF, briefText, deliveryHost, headerOf, InMemoryArchitectureForge, InMemoryArchitectureRepository, LIGHT_BRIEF, lightDesigner, MAP, merged, STORY } from './support.mjs'

/**
 * The delivery of story 42 on the brief merged for it, run to its pull request: DISTILL commits
 * the acceptance test red, DELIVER makes it green, every lens passes.
 * @param {{ base?: Record<string, string>, before?: Array<(host: any) => Function>, refuses?: string | null } & Parameters<typeof deliveryHost>[0]} [options]
 *   base: what the base branch holds; before: the agents that work before DISTILL; refuses: what Git answers the engine's commits once the run reaches its publish node
 */
export const deliveredToReview = async ({ base = merged(), before = [], refuses = null, ...options } = {}) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' }, tracked: [] } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: base }), git, ...PUBLISHING, ...options })
  await delivery.start({ issue: 42 })
  const { host } = delivery
  const append = host.tracking.append.bind(host.tracking)
  // Git refuses the engine's commits once the run first reaches its publish node.
  let refused = refuses === null
  host.tracking.append = async (/** @type {string} */ slug, /** @type {string} */ line) => {
    await append(slug, line)
    const { type, step } = JSON.parse(line)
    if (type !== 'step.started' || step !== 'publish' || refused) return
    refused = true
    host.git.commitFails = refuses
  }
  host.agentRunner.behaviours.push(...before.map((behaviour) => behaviour(host)),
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
  // Each review tells its lenses how to read the architecture the run bound, after the story's documents.
  for (const review of ['distill_review', 'deliver_review']) {
    const context = /** @type {string} */ (await host.tracking.read('issue-42', `reviews/${review}-1/context.md`))
    assert.ok(context.includes(['- /work/.copilot-tracking/skraft-plans/issue-42/architecture/context.json', '', '## Architecture', '', ...ARCHITECTURE_LINES, '', '## Project rules'].join('\n')), context)
  }
})

const RETIRE = 'docs(issue-42): retire the architecture brief this story delivers\n\nRefs: #42'

/** The events of the run of those types, each without its envelope. @param {any} host @param {string} type */
const eventsOf = (host, type) => host.events().filter((event) => event.type === type).map(({ path, sha, status }) => ({ path, ...(sha === undefined ? {} : { sha, status }) }))

/** The engine's commits of the run, by message, in order. @param {any} host */
const messages = (host) => host.git.engineCommits.map(({ message }) => message)

test('the brief a delivery relied on leaves its branch before its pull request, once: the briefs of the base branch stay those of the work left to deliver', async () => {
  const delivery = await deliveredToReview({ files: { [BRIEF]: briefText(headerOf()) } })
  const { host, outcome } = delivery

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(eventsOf(host, 'architecture.accepted'), [{ path: BRIEF, sha: 'main-2', status: 'merged' }])
  assert.deepEqual([eventsOf(host, 'architecture.retired'), host.git.retired, messages(host).filter((message) => message === RETIRE).length], [[{ path: BRIEF }], [BRIEF], 1])
  const types = host.types()
  assert.ok(types.indexOf('architecture.retired') < types.indexOf('pull-request.opened'))

  // Published again, the pull request is updated; the brief is retired once.
  assert.equal((await createPublish(delivery.deps).publish()).ok, true)

  assert.deepEqual([host.git.retired, host.codeHost.pullRequests.length], [[BRIEF], 1])
})

test('the light brief a delivery wrote leaves its branch before its pull request; the documents it cites stay', async () => {
  const { host, outcome } = await deliveredToReview({ base: { [MAP]: '# Context map\n' }, before: [lightDesigner()] })

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual([eventsOf(host, 'architecture.accepted'), eventsOf(host, 'architecture.retired'), host.git.retired], [[{ path: LIGHT_BRIEF, sha: null, status: 'light' }], [{ path: LIGHT_BRIEF }], [LIGHT_BRIEF]])
})

test('a branch that no longer holds the brief publishes as it is', async () => {
  const { host, outcome } = await deliveredToReview()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual([eventsOf(host, 'architecture.accepted').length, eventsOf(host, 'architecture.retired'), host.git.retired, host.codeHost.pullRequests.length], [1, [], [], 1])
})

test('a removal Git refuses asks a person to fix the machine before the pull request; RETRY retires the brief and publishes', async () => {
  const delivery = await deliveredToReview({ files: { [BRIEF]: briefText(headerOf()) }, refuses: 'git commit failed: index.lock exists' })
  const { host, outcome } = delivery

  const question = host.events().findLast(({ type }) => type === 'question.asked')
  assert.deepEqual([outcome.code, question.step, question.text.split('\n')[0]], ['environment', 'publish', 'publish cannot run on this machine: git commit failed: index.lock exists.'])
  assert.deepEqual([eventsOf(host, 'architecture.retired'), host.git.retired, host.codeHost.pullRequests], [[], [], []])

  host.git.commitFails = null
  assert.equal((await delivery.decide({ key: question.key, answer: 'RETRY' })).ok, true)
  const published = await delivery.run()

  assert.deepEqual([published.status, host.git.retired, host.codeHost.pullRequests.length], ['done', [BRIEF], 1])
})

test('a delivery the machine stopped once its brief was retired retires nothing twice when it resumes', async () => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' }, tracked: [] } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: merged() }), git, ...PUBLISHING, files: { [BRIEF]: briefText(headerOf()) } })
  await delivery.start({ issue: 42 })
  const { host } = delivery
  const append = host.tracking.append.bind(host.tracking)
  // The machine stops as the pull request is about to be created.
  host.tracking.append = async (/** @type {string} */ slug, /** @type {string} */ line) => {
    if (JSON.parse(line).type !== 'pull-request.create-started') return append(slug, line)
    host.tracking.append = append
    throw new Error('the machine stopped')
  }
  host.agentRunner.behaviours.push(
    agent({ work: ({ git: repository }) => repository.commit('test(issue-42): acceptance of the card payment', ['tests/Acceptance/CheckoutAcceptanceTests.cs'], 'Refs: #42') })(host),
    agent({ work: green('issue-42', 'Checkout', 'Refs: #42') })(host),
  )
  await assert.rejects(delivery.run(), /the machine stopped/)
  assert.deepEqual([host.git.retired, host.codeHost.pullRequests], [[BRIEF], []])

  const resumed = await delivery.run()

  assert.deepEqual([resumed.status, host.git.retired, host.codeHost.pullRequests.length], ['done', [BRIEF], 1])
})
