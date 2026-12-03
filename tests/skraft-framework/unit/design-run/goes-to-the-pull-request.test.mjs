import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, prWriter } from '../support/pipeline-host.mjs'
import { createPublish } from '../../../../plugins/skraft-framework/engine/application/publish/publish-usecase.mjs'
import { section } from '../support/description.mjs'
import { architect, briefText, designHost, PUBLISHING } from './support.mjs'

const tactical = (/** @type {string} */ context) => `docs/architecture/contexts/${context}/tactical-design.md`
const KB = 1024

test('research and a reviewed story design publish one research comment and one architecture pull request, which names each shared document the run left past 15 KB', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42 })
  // The architect leaves a long brief, a diagram, and three shared documents: one of exactly 15 KB, one a byte longer, one of 18,000 bytes in 9,000 characters.
  const also = { [tactical('billing')]: 'x'.repeat(15 * KB), [tactical('checkout')]: 'x'.repeat(15 * KB + 1), [tactical('shipping')]: 'é'.repeat(9000), 'docs/architecture/checkout.png': 'P'.repeat(20 * KB) }
  host.agentRunner.behaviours.push(agent()(host), architect({ text: (header) => `${briefText(header)}${'b'.repeat(20 * KB)}\n`, also })(host))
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
  // Who reads it is told which shared documents to split: neither the one that holds in 15 KB, nor a brief, nor a diagram.
  assert.equal(section(pullRequest.body, 'Decisions applied'), [
    `- \`${tactical('checkout')}\` is 16 KB, past the 15 KB a shared document keeps: split it`,
    `- \`${tactical('shipping')}\` is 18 KB, past the 15 KB a shared document keeps: split it`,
  ].join('\n'))
  // Published again once Git no longer tells what the run changed, the description names no document.
  design.deps.sourceControl.changedFiles = async () => null
  assert.equal((await createPublish(design.deps).publish()).ok, true)
  assert.equal(section(host.codeHost.pullRequests[0].body, 'Decisions applied'), 'None recorded: no ADR was ratified in this run.')
  // skraft publish reads the workflow of the design run: the pipeline the working copy ejected is not it.
  await design.deps.workspace.write('.skraft/pipeline.skraft.dot', 'digraph mine {}')
  assert.equal((await createPublish(design.deps).publish()).ok, true)
  await design.deps.workspace.write('.skraft/design.skraft.dot', 'digraph mine {}')
  assert.deepEqual(await createPublish(design.deps).publish(), {
    ok: false, slug: 'issue-42', code: 'workflow-invalid',
    reason: '.skraft/design.skraft.dot is invalid: the workflow needs exactly one start node (shape=Mdiamond), has 0; the workflow needs at least one exit node (shape=Msquare)',
  })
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
