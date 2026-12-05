import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { InMemoryCodeHost } from '../support/in-memory-host.mjs'
import { architect, designHost, InMemoryArchitectureForge, PUBLISHING } from './support.mjs'

const MARKER = '<!-- skraft:research:v1 -->'

/** The comments of the forge that hold a design run's research. @param {InMemoryCodeHost} codeHost */
const research = (codeHost) => codeHost.comments.filter(({ body }) => body.startsWith(MARKER))

test('the research is kept in one comment of the issue before the architect starts, and stays as it is while the architect tries again', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ result: null })(host), architect()(host))
  const outcome = await design.run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(host.events().filter(({ type, step }) => type === 'step.started' && step === 'design').map(({ attempt }) => attempt), [1, 2])
  const [comment, ...others] = research(host.codeHost)
  assert.deepEqual(others, [])
  assert.equal(comment.number, 42)
  assert.equal(comment.edits, 0)
  assert.equal(comment.body, `${MARKER}\n${await host.tracking.read('issue-42', 'research/2026-10-11/issue-42-research.md')}`)
  const published = host.events().filter(({ type }) => type === 'architecture.research-published')
  assert.deepEqual(published.map(({ url }) => url), [comment.url])
  assert.ok(host.events().indexOf(published[0]) < host.events().findIndex(({ type, step }) => type === 'step.started' && step === 'design'))
  assert.deepEqual(host.events().filter(({ write }) => write === 'research-comment').map(({ subject, outcome: applied }) => [subject, applied]), [['42', 'applied']])
  assert.equal(await host.tracking.read('issue-42', 'publish/research.json'), null)
})

test('in a clone of a fork, the research is kept and read back on the repository the issue is read on, not on the fork', async () => {
  const upstream = new InMemoryCodeHost({ pages: 'https://github.example.com/acme/upstream', takesRequestFile: true })
  const design = designHost({ ...PUBLISHING, forge: new InMemoryArchitectureForge({ upstream }) })
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect()(host))
  const outcome = await design.run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(research(host.codeHost), [])
  const [comment, ...others] = research(upstream)
  assert.deepEqual(others, [])
  assert.deepEqual([comment.number, comment.url], [42, 'https://github.example.com/acme/upstream/issues/42#issuecomment-901'])
  assert.deepEqual(host.events().filter(({ type }) => type === 'architecture.research-published').map(({ url }) => url), [comment.url])
  assert.deepEqual(upstream.reads.filter((read) => read.includes('#issuecomment-')), ['read #issuecomment-901'])
  // Its client sends a JSON request, the fork's does not: the request is written for the repository that takes the comment.
  assert.deepEqual(JSON.parse(await host.tracking.read('issue-42', 'publish/research.json')), { text: comment.body })
})

test('a later run on the same issue rewrites the comment the first one left', async () => {
  const first = designHost(PUBLISHING)
  await first.start({ issue: 42 })
  first.host.agentRunner.behaviours.push(agent()(first.host), architect()(first.host))
  assert.equal((await first.run()).status, 'done')
  const second = designHost({ ...PUBLISHING, slug: 'issue-42-run-2', tracking: first.host.tracking, codeHost: first.host.codeHost, git: first.host.git })
  assert.equal((await second.start({ issue: 42 })).slug, 'issue-42-run-2')
  const secondLook = agent({ work: ({ tracking, slug }) => tracking.write(slug, `research/2026-10-11/${slug}-research.md`, '# Research\n\nA second look.\n') })
  second.host.agentRunner.behaviours.push(secondLook(second.host), architect()(second.host))
  const outcome = await second.run()
  assert.equal(outcome.status, 'done', outcome.reason)
  const [comment, ...others] = research(first.host.codeHost)
  assert.deepEqual(others, [])
  assert.equal(comment.edits, 1)
  assert.equal(comment.body, `${MARKER}\n# Research\n\nA second look.\n`)
})

test('a researcher that cannot go on keeps its research on the issue while a person answers', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Which card provider: A) Stripe, B) Adyen?' } })(host))
  const outcome = await design.run()
  assert.deepEqual([outcome.status, outcome.code], ['waiting', 'blocked'], outcome.reason)
  const [comment, ...others] = research(host.codeHost)
  assert.deepEqual(others, [])
  assert.equal(comment?.body, `${MARKER}\n${await host.tracking.read('issue-42', 'research/2026-10-11/issue-42-research.md')}`)
  assert.deepEqual(host.agentRunner.dispatches.map(({ agent: name }) => name), ['solution-researcher'])
})

test('without the consent to publish, a design run writes no research on the issue and goes on', async () => {
  const design = designHost()
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [] })(host))
  const outcome = await design.run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(research(host.codeHost), [])
  assert.equal(host.events().some(({ type }) => type === 'architecture.research-published'), false)
})

test('a forge that refuses the research stops the run before the architect; once it takes it, the run goes on', async () => {
  const refused = 'gh could not comment issue #42 on github.com/acme/shop'
  const design = designHost({ ...PUBLISHING, codeHost: new InMemoryCodeHost({ fails: { comment: refused } }) })
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect()(host))
  const stopped = await design.run()
  assert.deepEqual([stopped.status, stopped.code, stopped.reason], ['blocked', 'research-publication-failed', refused])
  assert.deepEqual(host.agentRunner.dispatches.map(({ agent: name }) => name), ['solution-researcher'])
  assert.deepEqual(host.events().filter(({ write }) => write === 'research-comment').map(({ outcome, reason }) => [outcome, reason]), [['refused', refused]])
  delete host.codeHost.fails.comment
  const outcome = await design.run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(research(host.codeHost).length, 1)
})
