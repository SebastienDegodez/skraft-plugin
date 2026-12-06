import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { architect, designHost, InMemoryArchitectureForge, PUBLISHING, story } from './support.mjs'
import { createDraftPublication } from '../../../../plugins/skraft-framework/engine/application/publish/draft-publication-usecase.mjs'

const NO_OWNER = 'No one decided who owns a refund.'

/** The design run of epic 40, whose open stories are 101 and 102. @param {object} [publish] what the configuration says of publishing */
const epic = (publish = {}) => {
  const forge = new InMemoryArchitectureForge({ issues: [story(40, { story: false })], children: [story(101), story(102)] })
  const design = designHost({ ...PUBLISHING, config: { publish: { ...PUBLISHING.config.publish, ...publish } }, forge, slug: 'epic-40' })
  return { ...design, draft: () => createDraftPublication(design.deps).publish() }
}

/** The design of epic 40, run until its architect has worked. @param {ReturnType<typeof epic>} design @param {ReturnType<typeof architect>} behaviour */
const designedBy = async (design, behaviour) => {
  await design.start({ epic: 40 })
  design.host.agentRunner.behaviours.push(agent()(design.host), behaviour(design.host))
  return design.run()
}

const opened = (host) => host.events().filter(({ type }) => type === 'pull-request.opened').map(({ number, head, draft }) => [number, head, draft])
const shown = (host) => host.codeHost.pullRequests.map(({ number, head, base, draft, state }) => [number, head, base, draft, state])

const readied = (host) => host.events().filter(({ type }) => type === 'pull-request.ready').map(({ number, url }) => [number, url])
const PULL = 'https://github.example.com/acme/shop/pull/42'

test('while a person decides on the stories the architect cannot design, the design is published as a draft pull request, whatever the configuration says of drafts; the run then brings that pull request up to date and leaves a draft only where the configuration asks for one', async () => {
  for (const [publish, left] of [
    [{ draft: false }, { draft: false, ready: [[42, PULL]], reason: `pull request #42 updated: ${PULL}; made ready for review`, calls: ['ready #42'] }],
    [{}, { draft: true, ready: [], reason: `pull request #42 updated: ${PULL}`, calls: [] }],
  ]) {
    const design = epic(publish)
    const { host } = design
    const waiting = await designedBy(design, architect({ adrs: [], blocked: { 102: NO_OWNER } }))
    assert.equal(waiting.code, 'architecture-blocked', waiting.reason)

    const drafted = await design.draft()

    assert.deepEqual(drafted, { ok: true, slug: 'epic-40', code: null, reason: `pull request #42 opened as a draft: ${PULL}` })
    assert.deepEqual(shown(host), [[42, 'checkout', 'main', true, 'open']])
    assert.deepEqual(opened(host), [[42, 'checkout', true]])
    // The draft shows what the person decides on.
    const [draft] = host.codeHost.pullRequests
    assert.equal(draft.title, 'docs: Card checkout')
    assert.match(draft.body, /^Refs #40$/m)
    assert.match(draft.body, /^waiting: The solution architect cannot design these stories of the pass before a person decides:\n- #102: No one decided who owns a refund\.$/m)
    // The question is still the person's: the draft answers nothing.
    const [question] = host.events().filter(({ type }) => type === 'question.asked')
    assert.equal(host.events().some(({ type }) => type === 'question.answered'), false)

    // Asked again while the person still decides, the same draft is kept, a draft still.
    assert.deepEqual([(await design.draft()).ok, shown(host), opened(host).length, readied(host)], [true, [[42, 'checkout', 'main', true, 'open']], 1, []])

    assert.equal((await design.decide({ key: question.key, answer: 'CONTINUE' })).ok, true)
    const outcome = await design.run()

    assert.equal(outcome.status, 'done', outcome.reason)
    assert.deepEqual([shown(host), opened(host).length], [[[42, 'checkout', 'main', left.draft, 'open']], 1], JSON.stringify(publish))
    assert.deepEqual([readied(host), host.events().findLast(({ type }) => type === 'step.recorded').reason, host.codeHost.calls.filter((call) => call.startsWith('ready '))], [left.ready, left.reason, left.calls], JSON.stringify(publish))
    assert.match(host.codeHost.pullRequests[0].body, /^Refs #40$/m)
  }
})

test('a run that waits on no person, or on another decision, publishes no draft', async () => {
  const idle = epic()
  assert.deepEqual(await idle.draft(), { ok: false, slug: null, code: 'no-active-pipeline', reason: 'no active pipeline in this working copy (.copilot-tracking/skraft-plans/.active-slug); start one with an explicit slug' })

  const done = epic()
  assert.equal((await designedBy(done, architect({ adrs: [] }))).status, 'done')
  const ratifying = epic()
  ratifying.host.workspace.files.set('docs/adr/adr-002-refund.md', '<!-- markdownlint-disable-file -->\n---\nstatus: Proposed\n---\n')
  assert.equal((await designedBy(ratifying, architect({ adrs: [] }))).code, 'adr-ratification')

  for (const design of [done, ratifying]) {
    const before = shown(design.host)
    assert.deepEqual(await design.draft(), { ok: false, slug: 'epic-40', code: 'draft-not-allowed', reason: 'epic-40 does not wait on a person for stories its architect cannot design: skraft draft publishes a draft pull request only then' })
    assert.deepEqual(shown(design.host), before)
  }
})

test('a draft is published only in a working copy whose developer consented to publish', async () => {
  const design = epic({ pullRequest: false })
  const waiting = await designedBy(design, architect({ adrs: [], blocked: { 102: NO_OWNER } }))
  assert.equal(waiting.code, 'architecture-blocked', waiting.reason)

  assert.deepEqual(await design.draft(), { ok: false, slug: 'epic-40', code: 'publication-not-consented', reason: 'skraft-config.json does not set publish.pullRequest to true: skraft draft publishes nothing without that consent' })
  assert.deepEqual([shown(design.host), design.host.codeHost.remote], [[], {}])
})

/** The design of epic 40, waiting on a person for story 102. @param {object} [options] what the code host is made of */
const waitingDesign = async (options) => {
  const design = epic()
  Object.assign(design.host.codeHost, options)
  const waiting = await designedBy(design, architect({ adrs: [], blocked: { 102: NO_OWNER } }))
  assert.equal(waiting.code, 'architecture-blocked', waiting.reason)
  return design
}

const INVALID = 'the workflow needs exactly one start node (shape=Mdiamond), has 0; the workflow needs at least one exit node (shape=Msquare)'
const stillAsked = (host) => [host.events().filter(({ type }) => type === 'question.asked').length, host.events().some(({ type }) => type === 'question.answered')]

test('a draft that cannot be published says why, by the workflow a design run follows, names skraft draft to try again and leaves the question to the person', async () => {
  const unpushed = await waitingDesign({ fails: { push: 'git push was refused' } })
  assert.deepEqual(await unpushed.draft(), {
    ok: false, slug: 'epic-40', code: 'not-published',
    reason: 'pull request not opened: git push was refused; pull-request.md holds its description, and skraft draft opens it once that is fixed',
  })
  assert.deepEqual([shown(unpushed.host), stillAsked(unpushed.host)], [[], [1, false]])
  unpushed.host.codeHost.fails = {}
  assert.deepEqual([(await unpushed.draft()).ok, shown(unpushed.host).length], [true, 1])

  const broken = await waitingDesign()
  // The pipeline a working copy ejected is not the workflow of a design run.
  await broken.deps.workspace.write('.skraft/pipeline.skraft.dot', 'digraph mine {}')
  assert.equal((await broken.draft()).ok, true)
  await broken.deps.workspace.write('.skraft/design.skraft.dot', 'digraph mine {}')
  assert.deepEqual(await broken.draft(), { ok: false, slug: 'epic-40', code: 'workflow-invalid', reason: `.skraft/design.skraft.dot is invalid: ${INVALID}` })
  await broken.deps.workspace.write('skraft-config.json', '{ "components": 3 }')
  assert.deepEqual(await broken.draft(), { ok: false, slug: 'epic-40', code: 'config-invalid', reason: 'skraft-config.json is invalid: components must be an array' })

  const raced = await waitingDesign()
  const create = raced.host.codeHost.create.bind(raced.host.codeHost)
  raced.host.codeHost.create = async (request) => {
    await raced.host.tracking.append('epic-40', JSON.stringify({ type: 'decision.recorded', prev: 'x' }))
    return create(request)
  }
  assert.deepEqual(await raced.draft(), { ok: false, slug: 'epic-40', code: 'journal-changed', reason: 'epic-40: another run wrote events.jsonl meanwhile; run again once it stops' })

  const faulty = await waitingDesign()
  faulty.host.codeHost.findPullRequest = async () => { throw new TypeError('a code host that breaks its contract') }
  await assert.rejects(faulty.draft(), TypeError)
})
