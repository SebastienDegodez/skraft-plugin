import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { agent, finding, lenses, pipelineHost, prWriter, refutes, says, SETTLED_PUBLISH } from '../support/pipeline-host.mjs'
import { InMemoryCodeHost, passing } from '../support/in-memory-host.mjs'
import { createDesignRun } from '../../../../plugins/skraft-design/engine/application/architecture/design-run.mjs'
import { createAgentLoop } from '../../../../plugins/skraft-design/engine/drivers/cli/agent-loop.mjs'
import { createRunPipeline } from '../../../../plugins/skraft-design/engine/application/pipeline/run-pipeline-usecase.mjs'
import { createDecide } from '../../../../plugins/skraft-design/engine/application/decisions/decide-usecase.mjs'
import { createDraftPublication } from '../../../../plugins/skraft-design/engine/application/publish/draft-publication-usecase.mjs'
import { createObserve } from '../../../../plugins/skraft-design/engine/application/pipeline/observe-usecase.mjs'
import { openActiveRun } from '../../../../plugins/skraft-design/engine/application/pipeline/active-run.mjs'
import { draftInCi, checkInCi } from '../../../../plugins/skraft-design/engine/application/architecture/ci-mode.mjs'
import { createCommentAnswer } from '../../../../plugins/skraft-design/engine/application/decisions/comment-answer-usecase.mjs'

const story = (number, state = 'open') => ({ number, title: 'Card checkout', body: 'AC-1: the receipt is visible.', state, labels: [], story: true, forge: 'github', repository: 'shop/checkout' })
const session = (stories = [story(42)], slug = 'issue-42', options = {}) => {
  const host = pipelineHost({ slug, ...options })
  const branches = []
  const deps = { ...host.deps,
    hasher: { sha256: async (text) => createHash('sha256').update(text).digest('hex'), hmacSha256: async (key, text) => createHmac('sha256', key).update(text).digest('hex') },
    architectureForge: { read: async () => ({ ok: true, issue: story(42) }), descendants: async () => ({ ok: true, stories }), research: async () => ({ ok: true, body: 'Previous investigation.' }) },
    architectureRepository: { branch: async (request) => { branches.push(request); return { ok: true } }, concurrent: async () => ({ ok: true, branches: options.concurrent ?? [] }) },
  }
  const run = createDesignRun(deps)
  const loop = createAgentLoop({ adapters: deps, log: () => {}, then: { next: 'next', record: 'record', review: () => 'review' } })
  return { host, deps, run, loop, branches }
}

test('a story creates an isolated resumable run and hands only research to the host', async () => {
  const { host, run, loop, branches } = session()
  assert.equal((await run.start({ issue: 42 })).status, 'ready')
  const dispatch = await loop.next()
  assert.equal(dispatch.status, 'dispatch', dispatch.reason)
  assert.deepEqual(dispatch.dispatches.map(({ agent }) => agent), ['design-solution-researcher'])
  const scope = JSON.parse(await host.tracking.read('issue-42', 'plans/architecture-pass.json'))
  assert.equal(scope.stories[0].number, 42)
  assert.match(scope.stories[0].bodySha256, /^[0-9a-f]{64}$/)
  assert.equal((await run.prepare()).status, 'ready')
  assert.equal((await loop.next()).code, 'not-recorded')
  assert.deepEqual(branches, [{ name: 'design/issue-42', existing: false }])
})

test('on Copilot an agent is handed the models of its tier, by the names Copilot gives them', async () => {
  const { deps, run } = session()
  await run.start({ issue: 42 })
  const loop = createAgentLoop({ adapters: { ...deps, agentHost: 'copilot' }, log: () => {}, then: { next: 'next', record: 'record', review: () => 'review' } })
  const [researcher] = (await loop.next()).dispatches
  assert.deepEqual([researcher.model, researcher.models], ['claude-haiku-5.5', ['claude-haiku-5.5', 'gpt-6-luna', 'gpt-5.6-luna']])
})

const MINUTE = 60_000

/** The agents the loop handed over save their replies, each ending with the token of its brief. */
const replied = async (host, text = () => 'done') => {
  const { dispatches } = JSON.parse(await host.tracking.read(host.slug, 'results/loop/pending.json'))
  for (const dispatch of dispatches) await host.tracking.write(host.slug, dispatch.reply, `${text(dispatch)}\nskraft-reply: ${dispatch.token}\n`)
}

/** The agent handed over works that long, leaves what it writes, then saves its reply. */
const worked = async (host, ms, behaviour) => {
  host.clock.sleep(ms)
  await behaviour(host)()
  await replied(host)
}

/** The brief of the one story of the pass, as the architect writes and stages it. */
const briefed = async ({ workspace, git, tracking, slug }) => {
  const [current] = JSON.parse(await tracking.read(slug, 'plans/architecture-pass.json')).stories
  const brief = { version: 1, issue: current.number, forge: current.forge, repository: current.repository, bodySha256: current.bodySha256,
    components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [] }], adrs: [], documents: ['docs/architecture/context-map.md'] }
  const path = `docs/architecture/runs/${slug}/${current.number}-card-checkout.md`
  await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
  git.change(path)
}

test('a step lasts as long as its agents worked, whichever command records them, the time the run waited on an answer left out', async () => {
  const { host, deps, run, loop } = session([story(42)], 'issue-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ issue: 42 })
  await loop.next()
  // The researcher stops after four minutes with nothing saved; the answer that retries it comes two hours later.
  host.clock.sleep(4 * MINUTE)
  assert.equal((await loop.record()).code, 'unforeseen')
  host.clock.sleep(120 * MINUTE)
  assert.equal((await createDecide(deps).decide({ key: 'research-1', answer: 'RETRY', by: 'host-llm', model: 'observed', cost: 0, costUnit: 'USD' })).ok, true)
  await loop.next()
  // Started again, it stops after two more minutes; a person retries it an hour later.
  host.clock.sleep(2 * MINUTE)
  assert.equal((await loop.record()).code, 'environment')
  host.clock.sleep(60 * MINUTE)
  assert.equal((await createDecide(deps).decide({ key: 'research-2', answer: 'RETRY', by: 'decide' })).ok, true)
  await loop.next()
  await worked(host, 3 * MINUTE, agent())
  assert.deepEqual((await loop.record()).dispatches.map(({ agent: name }) => name), ['design-solution-architect'])
  await worked(host, 10 * MINUTE, agent({ work: briefed }))
  assert.equal((await loop.record()).dispatches.length, 3)
  host.clock.sleep(20 * MINUTE)
  await replied(host, passing)
  assert.deepEqual((await loop.record()).dispatches.map(({ agent: name }) => name), ['design-pr-writer'])
  await worked(host, 5 * MINUTE, prWriter())
  const done = await loop.record()
  assert.equal(done.status, 'done', done.reason)
  const minutes = (events) => events.filter(({ durationMs }) => durationMs > 0).map(({ step, durationMs }) => [step, durationMs / MINUTE])
  const spent = [['research', 9], ['design', 10], ['design_review', 20], ['pr_writer', 5]]
  assert.deepEqual(minutes(host.events().filter(({ type }) => type === 'step.recorded')), spent)
  const report = await createObserve(deps).report()
  assert.deepEqual(minutes(report.steps), spent)
  assert.equal(report.totals.durationMs, 44 * MINUTE)
})

test('an epic leaves its closed stories out without asking, in one journal that keeps them', async () => {
  const { host, deps, run } = session([story(42), story(43, 'closed')])
  const started = await run.start({ epic: 42 })
  assert.equal(started.status, 'ready', started.reason)
  assert.equal(host.agentRunner.dispatches.length, 0)
  const events = (await deps.journal.lines('epic-42')).map((line) => JSON.parse(line))
  assert.equal(events.some(({ type }) => type === 'question.asked'), false)
  assert.deepEqual(events.find(({ type }) => type === 'architecture.scope').excluded.map(({ issue }) => issue), [43])
  assert.deepEqual(JSON.parse(await host.tracking.read('epic-42', 'plans/architecture-pass.json')).stories.map(({ number }) => number), [42])
})

test('a CI design run can reopen its journal using the repository signing key', async () => {
  const key = 'ab'.repeat(32)
  const journalKeys = {
    available: async () => true,
    create: async () => ({ id: 'repository-secret', key }),
    read: async (id) => id === 'repository-secret' ? key : null,
  }
  const { run, loop } = session([story(42)], 'epic-42', { journalKeys })
  const started = await run.start({ epic: 42, mode: 'ci' })
  assert.equal(started.status, 'ready', started.reason)
  const next = await loop.next()
  assert.equal(next.status, 'dispatch', next.reason)
})

test('research and reviewed story architecture publish a single research comment and architecture PR', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', {
    config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } },
    files: { 'docs/adr/adr-001-example.md': '<!-- markdownlint-disable-file -->\n---\nstatus: Accepted\n---\n' },
  })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const brief = { version: 1, issue: current.number, forge: current.forge, repository: current.repository,
      bodySha256: current.bodySha256, components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: ['docs/adr/adr-001-example.md'] }],
      adrs: ['docs/adr/adr-001-example.md'], documents: ['docs/architecture/context-map.md'] }
    const path = 'docs/architecture/runs/issue-42/42-card-checkout.md'
    await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
    git.change(path)
  } })(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(host.agentRunner.dispatches.map(({ agent }) => agent), ['design-solution-researcher', 'design-solution-architect', 'design-pr-writer'])
  assert.deepEqual(host.agentRunner.reviewed().map(({ agent }) => agent), ['design-consistency-lens', 'design-architecture-compliance-lens', 'design-fitness-lens'])
  assert.equal(host.events().filter(({ type }) => type === 'architecture.pass-completed').length, 1)
  assert.ok(host.events().some(({ type }) => type === 'run.finished'))
  const comments = host.codeHost.comments.filter(({ body }) => body.startsWith('<!-- skraft-design:research:v1 -->'))
  assert.equal(comments.length, 1)
  assert.equal(comments[0].edits, 0)
  assert.equal(host.codeHost.pullRequests.length, 1)
  // A design run ends on a pull request ready for review: its merge ratifies the architecture.
  assert.equal(host.codeHost.pullRequests[0].draft, false)
  // Its title follows the commit convention, as the architecture it holds is documentation: a merge may keep it.
  assert.equal(host.codeHost.pullRequests[0].title, 'docs: Pay by card at checkout')
})

/** The design of story 42 published, its pull-request writer's summary given. */
const publishedTitle = async (summary) => {
  const { host, deps, run } = session([story(42)], 'issue-42', {
    config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } },
    files: { 'docs/adr/adr-001-example.md': '<!-- markdownlint-disable-file -->\n---\nstatus: Accepted\n---\n' },
  })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const brief = { version: 1, issue: current.number, forge: current.forge, repository: current.repository,
      bodySha256: current.bodySha256, components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: ['docs/adr/adr-001-example.md'] }],
      adrs: ['docs/adr/adr-001-example.md'], documents: ['docs/architecture/context-map.md'] }
    const path = 'docs/architecture/runs/issue-42/42-card-checkout.md'
    await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
    git.change(path)
  } })(host))
  host.prWriters.push(prWriter({ summary }))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  return host.codeHost.pullRequests[0].title
}

test('a summary the pull-request writer already typed is the title as it is; one its type makes too long is cut so that the whole title holds 72 characters', async () => {
  assert.equal(await publishedTitle('docs(checkout): pay by card'), 'docs(checkout): pay by card')
  const summary = 'Pay by card at checkout, keep the receipt and mail it to the customer'
  assert.equal(await publishedTitle(summary), `docs: ${summary.slice(0, 65)}…`)
})

test('an epic runs separate reviewed passes of twenty stories and one remaining story', async () => {
  const { host, deps, run } = session(Array.from({ length: 21 }, (_, index) => story(index + 1)), 'epic-42')
  const started = await run.start({ epic: 42 })
  assert.equal(started.status, 'ready', started.reason)
  const sizes = []
  const design = agent({ work: async ({ workspace, git, tracking }) => {
    const current = JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories
    sizes.push(current.length)
    for (const item of current) {
      const brief = { version: 1, issue: item.number, forge: item.forge, repository: item.repository, bodySha256: item.bodySha256,
        components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [] }], adrs: [], documents: ['docs/architecture/context-map.md'] }
      const path = `docs/architecture/runs/epic-42/${item.number}-card-checkout.md`
      await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
      git.change(path)
    }
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), design, design)
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(sizes, [20, 1])
  const events = (await deps.journal.lines('epic-42')).map((line) => JSON.parse(line))
  assert.equal(events.filter(({ type }) => type === 'architecture.pass-completed').length, 2)
  // A pass that designs new stories is no rework: it keeps the architect's family.
  assert.deepEqual(events.filter(({ type, agent: id }) => type === 'step.started' && id === 'design-solution-architect').map(({ assignment }) => assignment.family), ['planner', 'planner'])
})

test('excluding every architecture-blocked story stops without an empty architecture PR', async () => {
  const { host, deps, run } = session()
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ tracking }) => {
    await tracking.write('issue-42', 'details/blocked-stories.json', JSON.stringify([{ issue: 42, reason: 'Missing business decision.' }]))
  } })(host))
  const paused = await createRunPipeline(deps).run()
  assert.equal(paused.status, 'waiting', paused.reason)
  assert.equal(paused.question.kind, 'architecture-blocked')
  assert.equal((await createDecide(deps).decide({ key: paused.question.key, answer: 'CONTINUE' })).ok, true)
  const finished = await createRunPipeline(deps).run()
  assert.equal(finished.status, 'blocked', finished.reason)
  assert.equal(finished.code, 'architecture-empty')
  assert.equal(host.agentRunner.dispatches.some(({ agent }) => agent === 'design-pr-writer'), false)
})

test('a human-blocked architecture decision opens an engine-approved draft PR with answer choices', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories
    const brief = { version: 1, issue: current.number, forge: current.forge, repository: current.repository, bodySha256: current.bodySha256,
      components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [] }], adrs: [], documents: ['docs/architecture/context-map.md'] }
    const path = 'docs/architecture/runs/epic-42/42-card-checkout.md'
    await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
    git.change(path)
    await tracking.write('epic-42', 'details/blocked-stories.json', JSON.stringify([{ issue: 43, reason: 'Missing business decision.' }]))
  } })(host))
  const paused = await createRunPipeline(deps).run()
  assert.equal(paused.status, 'waiting', paused.reason)
  const published = await createDraftPublication(deps).publish()
  assert.equal(published.ok, true, published.reason)
  assert.equal(host.codeHost.pullRequests.length, 1)
  assert.equal(host.codeHost.pullRequests[0].draft, true)
  // The body names the decision; its comment asks it, laid out as a person reads it.
  const { key } = (await createObserve(deps).view()).question
  assert.ok(host.codeHost.pullRequests[0].body.includes(`A decision waits on a person (key \`${key}\`): it is asked in a comment of its own on this pull request, where the reply goes`), host.codeHost.pullRequests[0].body)
  const [asked] = host.codeHost.pullRequestComments
  assert.match(asked.body, /^### A decision waits on you$/m)
  assert.ok(asked.body.includes('**The question**\n\nThe architect cannot design these stories:\n- #43: Missing business decision.\n\nGo on without them, or stop. Refine the stories left out with /skraft-refine.'), asked.body)
  assert.doesNotMatch(asked.body, /REFRESH takes the default branch/)
  assert.ok(asked.body.includes('| Answer | Effect |\n| --- | --- |\n| `CONTINUE` | goes on without the blocked stories |\n| `REFRESH` | takes the default branch as it is now, detects the components again and designs again from RESEARCH |\n| `STOP` | ends the run |'), asked.body)
  assert.ok(asked.body.includes('```text\n/skraft-answer CONTINUE\n```'), asked.body)
})

test('status exposes draft eligibility only for pending architecture decisions', async () => {
  const host = pipelineHost({ slug: 'issue-42' })
  await host.init({ slug: 'issue-42', story: { issue: 42, title: 'Card checkout' } })
  const opened = await openActiveRun(host.deps, 'issue-42')
  assert.equal(opened.ok, true)
  await opened.journal.append('question.asked', {
    key: 'architecture-blocked-0', kind: 'architecture-blocked', text: 'Continue or stop?', options: ['CONTINUE', 'STOP'],
    refusals: [], header: 'Blocked', step: 'design_review', visit: 1, subjects: [],
  })
  const view = await createObserve(host.deps).view()
  assert.equal(view.status, 'waiting')
  assert.equal(view.question?.kind, 'architecture-blocked')
  assert.deepEqual(view.draftPublication, { allowed: true, reason: 'human-decision-pending' })
})

test('a researcher-blocked run cannot be published as a draft PR', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Three questions need the product owner.' } })(host))
  assert.equal((await createRunPipeline(deps).run()).status, 'waiting')
  const published = await createDraftPublication(deps).publish()
  assert.equal(published.code, 'draft-not-allowed')
  assert.equal(host.codeHost.pullRequests.length, 0)
})

test('a researcher that cannot go on keeps its research and open questions on the issue while a human answers', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Three questions need the product owner.' } })(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'waiting', outcome.reason)
  const comments = host.codeHost.comments.filter(({ body }) => body.startsWith('<!-- skraft-design:research:v1 -->'))
  assert.equal(comments.length, 1)
})

test('without consent a blocked researcher writes nothing on the issue', async () => {
  const { host, deps, run } = session()
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Three questions need the product owner.' } })(host))
  assert.equal((await createRunPipeline(deps).run()).status, 'waiting')
  assert.equal(host.codeHost.comments.length, 0)
})

test('a brief whose repository differs from the engine identity is refused naming the field and its expected value', async () => {
  const { host, deps, run } = session()
  await run.start({ issue: 42 })
  const wrong = agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const brief = { version: 1, issue: 42, forge: 'github', repository: 'checkout', bodySha256: current.bodySha256, components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [] }], adrs: [], documents: [] }
    const path = 'docs/architecture/runs/issue-42/42-card-checkout.md'
    await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
    git.change(path)
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), wrong, wrong, wrong, wrong)
  await createRunPipeline(deps).run()
  const failures = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design').flatMap(({ failures }) => failures)
  assert.ok(failures.some((line) => line.includes('repository="shop/checkout"') && !line.includes('bodySha256=')), failures.join('|'))
})

test('an unreadable brief is refused naming the rule it breaks', async () => {
  const { host, deps, run } = session()
  await run.start({ issue: 42 })
  const wrong = agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const brief = { version: 1, issue: 42, forge: current.forge, repository: current.repository, bodySha256: current.bodySha256,
      components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: ['docs/adr/adr-001-x.md'] }], adrs: [], documents: [] }
    const path = 'docs/architecture/runs/issue-42/42-card-checkout.md'
    await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
    git.change(path)
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), wrong, wrong, wrong, wrong)
  await createRunPipeline(deps).run()
  const failures = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design').flatMap(({ failures }) => failures)
  assert.ok(failures.some((line) => line.includes('invalid criteria') && line.includes('listed in the brief adrs')), failures.join('|'))
})

test('a Proposed ADR is accepted only after every architecture pass and only through the PR merge', async () => {
  const adr = 'docs/adr/adr-001-card-checkout.md'
  const index = 'docs/adr/decisions-index.md'
  const { host, deps, run } = session(Array.from({ length: 21 }, (_, index) => story(index + 1)), 'epic-42', {
    files: { [index]: '| ADR | Status | Ratified by |\n| --- | --- | --- |\n| ADR-001 | Proposed | — |\n' },
  })
  await run.start({ epic: 42 })
  const statusBetweenPasses = []
  const design = agent({ work: async ({ workspace, git, tracking }) => {
    const currentStories = JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories
    if (currentStories[0].number === 21) statusBetweenPasses.push((await workspace.read(adr)).match(/status: (\w+)/)?.[1])
    const decision = '<!-- markdownlint-disable-file -->\n---\nadr: 1\ntitle: Card checkout\nstatus: Proposed\ndecision: Expose checkout state through a read query.\nratified_by: null\n---\n'
    for (const current of currentStories) {
      const citesAdr = current.number === 1
      const brief = { version: 1, issue: current.number, forge: current.forge, repository: current.repository,
        bodySha256: current.bodySha256, components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: citesAdr ? [adr] : [] }],
        adrs: citesAdr ? [adr] : [], documents: [] }
      const path = `docs/architecture/runs/epic-42/${current.number}-card-checkout.md`
      if (citesAdr) await workspace.write(adr, decision)
      await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
      git.change(...(citesAdr ? [adr, path] : [path]))
    }
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), design, design)
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design').flatMap(({ failures }) => failures).join('; '))
  assert.equal(host.human.questions.some(({ kind }) => kind === 'adr-merge-acceptance'), false)
  assert.deepEqual(statusBetweenPasses, ['Proposed'])
  assert.match(await host.workspace.read(adr), /status: Accepted/)
  assert.match(await host.workspace.read(adr), /ratified_by: "architecture PR merge"/)
  assert.match(await host.workspace.read(index), /\| ADR-001 \| Accepted \| architecture PR merge \|/)
  const events = host.events()
  assert.ok(events.findIndex(({ type, step }) => type === 'step.recorded' && step === 'adr') > events.findLastIndex(({ type }) => type === 'architecture.pass-completed'))
  const step = events.find(({ type, step }) => type === 'step.recorded' && step === 'adr')
  assert.equal(step.answer, 'ACCEPTED_ON_MERGE')
  assert.equal(step.outcome, 'skipped')
  assert.deepEqual(step.subjects, [adr])
  assert.match(await host.tracking.read('epic-42', 'pull-request-body.md'), /accepted only if this architecture PR merges/)
})

test('a Proposed ADR already on the merge base cannot be auto-accepted by the architecture PR', async () => {
  const adr = 'docs/adr/adr-001-card-checkout.md'
  const decision = '<!-- markdownlint-disable-file -->\n---\nadr: 1\ntitle: Card checkout\nstatus: Proposed\ndecision: Expose checkout state through a read query.\nratified_by: null\n---\n'
  const { host, deps, run } = session([story(42)], 'issue-42', { files: { [adr]: decision } })
  host.git.published.add(adr)
  await run.start({ issue: 42 })
  const design = agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const brief = { version: 1, issue: current.number, forge: current.forge, repository: current.repository,
      bodySha256: current.bodySha256, components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [adr] }],
      adrs: [adr], documents: [] }
    const path = 'docs/architecture/runs/issue-42/42-card-checkout.md'
    await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
    git.change(path)
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), design)
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'waiting')
  assert.match(await host.workspace.read(adr), /status: Proposed/)
  assert.equal(host.events().some(({ type, step }) => type === 'step.recorded' && step === 'adr'), false)
})

const briefOf = (current, components = ['api']) => `<!-- skraft-architecture-brief:v1\n${JSON.stringify({ version: 1, issue: current.number, forge: current.forge, repository: current.repository,
  bodySha256: current.bodySha256, components, criteria: [{ id: 'AC-1', components, adrs: [] }], adrs: [], documents: [] })}\n-->\n\n# Checkout\n`
const OPEN_QUESTIONS = [
  { id: 'Q1', issue: 42, criterion: 'AC-1', question: 'How is the receipt proved in this slice?',
    options: [{ id: 'A', label: 'Through the HTTP entry point', consequence: 'The browser proof waits for the UI story.' },
      { id: 'B', label: 'In a browser now', consequence: 'A front-end component joins this slice.' }], assumption: 'A' },
  { id: 'Q2', issue: 43, criterion: 'AC-1', question: 'Does a declined card keep the basket?',
    options: [{ id: 'KEEP', label: 'Keep it', consequence: 'A retry reuses the basket.' },
      { id: 'EMPTY', label: 'Empty it', consequence: 'The customer starts again.' }], assumption: 'KEEP' },
]

test('an architect pass that leaves content questions is done, and the run waits on one decision holding each with its options', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42')
  await run.start({ epic: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    for (const current of JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories) {
      const path = `docs/architecture/runs/epic-42/${current.number}-card-checkout.md`
      await workspace.write(path, briefOf(current))
      git.change(path)
    }
    await tracking.write('epic-42', 'details/open-questions.json', JSON.stringify(OPEN_QUESTIONS))
  } })(host))
  const paused = await createRunPipeline(deps).run()
  assert.equal(paused.status, 'waiting', paused.reason)
  assert.equal(paused.question.kind, 'architecture-questions')
  assert.deepEqual(paused.question.questions.map(({ id, issue, options }) => [id, issue, options.map((option) => option.id)]),
    [['Q1', 42, ['A', 'B']], ['Q2', 43, ['KEEP', 'EMPTY']]])
  assert.match(paused.question.text, /Q1 \(#42 AC-1\): How is the receipt proved in this slice\?/)
  assert.match(paused.question.text, /B: In a browser now — A front-end component joins this slice\./)
  const design = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design')
  assert.deepEqual(design.map(({ outcome }) => outcome), ['done'])
  assert.deepEqual(host.agentRunner.reviewed(), [])
})

test('open questions that offer one option, or assume none of theirs, are refused naming the file and the rule', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42')
  await run.start({ epic: 42 })
  const [first, second] = OPEN_QUESTIONS
  const malformed = [{ ...first, options: first.options.slice(0, 1) }, { ...second, assumption: 'MAYBE' }]
  const wrong = agent({ work: async ({ workspace, git, tracking }) => {
    for (const current of JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories) {
      const path = `docs/architecture/runs/epic-42/${current.number}-card-checkout.md`
      await workspace.write(path, briefOf(current))
      git.change(path)
    }
    await tracking.write('epic-42', 'details/open-questions.json', JSON.stringify(malformed))
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), wrong, wrong, wrong, wrong)
  await createRunPipeline(deps).run()
  const failures = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design').flatMap(({ failures }) => failures)
  assert.ok(failures.includes('details/open-questions.json: Q1: it offers at least two options.'), failures.join('|'))
  assert.ok(failures.includes('details/open-questions.json: Q2: its assumption is the id of one of its options.'), failures.join('|'))
})

test('answering every open question runs the architect once more with each answer, then the review; a partial set changes nothing', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42')
  await run.start({ epic: 42 })
  const architect = (questions) => agent({ work: async ({ workspace, git, tracking }) => {
    for (const current of JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories) {
      const path = `docs/architecture/runs/epic-42/${current.number}-card-checkout.md`
      await workspace.write(path, briefOf(current))
      git.change(path)
    }
    await tracking.write('epic-42', 'details/open-questions.json', JSON.stringify(questions))
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), architect(OPEN_QUESTIONS))
  const paused = await createRunPipeline(deps).run()
  const view = await createObserve(deps).view()
  assert.deepEqual(view.question?.questions?.map(({ id, options }) => [id, options.map((option) => option.id)]), [['Q1', ['A', 'B']], ['Q2', ['KEEP', 'EMPTY']]])
  const decide = (answer) => createDecide(deps).decide({ key: paused.question.key, answer })
  const partial = await decide(JSON.stringify({ Q1: 'a' }))
  assert.equal(partial.code, 'invalid-answer')
  assert.match(partial.reason, /Q2/)
  assert.equal(host.events().some(({ type, key }) => type === 'question.answered' && key === paused.question.key), false)
  const full = await decide(JSON.stringify({ Q1: 'a', Q2: 'Keep it, and warn the customer' }))
  assert.equal(full.ok, true, full.reason)
  host.agentRunner.behaviours.push(architect([]))
  const finished = await createRunPipeline(deps).run()
  assert.equal(finished.status, 'done', finished.reason)
  const designs = host.agentRunner.dispatches.filter(({ agent: id }) => id === 'design-solution-architect')
  assert.equal(designs.length, 2)
  assert.match(designs[1].prompt, /Q1 \(#42 AC-1\): A — Through the HTTP entry point/)
  assert.match(designs[1].prompt, /Q2 \(#43 AC-1\): Keep it, and warn the customer/)
  assert.deepEqual(host.agentRunner.reviewed().map(({ agent: id }) => id), ['design-consistency-lens', 'design-architecture-compliance-lens', 'design-fitness-lens'])
})

const questioningArchitect = (host, slug) => agent({ work: async ({ workspace, git, tracking }) => {
  for (const current of JSON.parse(await tracking.read(slug, 'plans/architecture-pass.json')).stories) {
    const path = `docs/architecture/runs/epic-42/${current.number}-card-checkout.md`
    await workspace.write(path, briefOf(current))
    git.change(path)
  }
  await tracking.write(slug, 'details/open-questions.json', JSON.stringify(OPEN_QUESTIONS))
} })(host)

test('in CI the engine publishes the draft itself, every open question in its body with one reply form for all', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  assert.equal((await run.start({ epic: 42, mode: 'ci' })).status, 'ready')
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const settled = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(settled.status, 'waiting', settled.reason)
  assert.equal(settled.draft?.ok, true, settled.draft?.reason)
  assert.equal(host.codeHost.pullRequests.length, 1)
  const [{ draft }] = host.codeHost.pullRequests
  assert.equal(draft, true)
  const [{ body }] = host.codeHost.pullRequestComments
  assert.match(body, /^### The architect's questions \(2\)$/m)
  assert.match(body, /^#### Q1 · #42 · AC-1\n\nHow is the receipt proved in this slice\?$/m)
  assert.match(body, /^\| `A` \*\(assumed meanwhile\)\* \| Through the HTTP entry point \| The browser proof waits for the UI story\. \|$/m)
  assert.match(body, /^\| `EMPTY` \| Empty it \| The customer starts again\. \|$/m)
  assert.ok(body.includes('```text\n/skraft-answer\nQ1: <option or your words>\nQ2: <option or your words>\n```'), body)
})

test('a researcher blocked in CI, nothing designed yet, asks on the epic with the branch pushed', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Two questions need the product owner.' } })(host))
  const settled = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(settled.status, 'waiting', settled.reason)
  assert.equal(settled.draft?.ok, true, settled.draft?.reason)
  assert.equal(settled.draft.on, 'issue')
  assert.equal(host.codeHost.pullRequests.length, 0)
  // A job that ends on the same question, its reply not recorded, posts it no second time.
  await draftInCi(deps, settled)
  const asked = host.codeHost.comments.filter(({ body }) => body.startsWith('<!-- skraft-design:question:v1 key='))
  assert.equal(asked.length, 1)
  assert.equal(asked[0].edits, 0)
  assert.equal(asked[0].number, 42)
  assert.match(asked[0].body, /^### The run waits on your instruction$/m)
  assert.match(asked[0].body, /^\*\*What blocks `research`\*\* — design-solution-researcher cannot go on\.$/m)
  assert.match(asked[0].body, /^- Two questions need the product owner\.$/m)
  assert.match(asked[0].body, /^\| your instruction, in your own words \| runs the step again on a new pass, with what it left and your words \|$/m)
  assert.match(asked[0].body, /^\| `REFRESH` \| takes the default branch as it is now, detects the components again and designs again from RESEARCH \|$/m)
  assert.match(asked[0].body, /^\| `STOP` \| ends the run \|$/m)
  assert.doesNotMatch(asked[0].body, /copilot-tracking/)
  assert.ok(host.events().some(({ type, write, outcome }) => type === 'forge.write' && write === 'push' && outcome === 'applied'))
})

test('a question posted on an issue mentions its assignees, so they are told', async () => {
  const codeHost = new InMemoryCodeHost({ assigned: { 42: ['alice', 'bob'] } })
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { codeHost, config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Two questions need the product owner.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const [asked] = host.codeHost.comments.filter(({ body }) => body.startsWith('<!-- skraft-design:question:v1 key='))
  assert.match(asked.body, /^@alice @bob a decision awaits your answer below\.$/m)
})

test('a question posted on an issue with no assignee mentions the repository CODEOWNERS catch-all owners', async () => {
  const codeHost = new InMemoryCodeHost({ files: { '.github/CODEOWNERS': '# default owners\n* @acme/platform\n' } })
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { codeHost, config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Two questions need the product owner.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const [asked] = host.codeHost.comments.filter(({ body }) => body.startsWith('<!-- skraft-design:question:v1 key='))
  assert.match(asked.body, /^@acme\/platform a decision awaits your answer below\.$/m)
})

test('a question posted with neither an assignee nor a CODEOWNERS catch-all mentions no one', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Two questions need the product owner.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const [asked] = host.codeHost.comments.filter(({ body }) => body.startsWith('<!-- skraft-design:question:v1 key='))
  assert.doesNotMatch(asked.body, /awaits your answer below/)
})

test('an interactive run publishes no draft while it waits, and a mode the engine does not know is refused', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42 })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const settled = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(settled.status, 'waiting')
  assert.equal(settled.draft, undefined)
  assert.equal(host.codeHost.pullRequests.length, 0)
  const refused = await session([story(42)], 'issue-42').run.start({ issue: 42, mode: 'nightly' })
  assert.equal(refused.status, 'refused')
  assert.equal(refused.code, 'invalid-mode')
})

test('a reply in the draft from someone with write access answers every open question in their words or options; anyone else, an unknown key or a comment that is no reply records nothing', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const { question } = await draftInCi(deps, await createRunPipeline(deps).run())
  host.codeHost.permissions = { maintainer: 'maintain', reader: 'read' }
  const comment = (author, reply) => createCommentAnswer(deps).answer({ author, body: `/skraft-answer ${JSON.stringify(reply)}` })
  const reader = await comment('reader', { key: question.key, answer: { Q1: 'A', Q2: 'KEEP' } })
  assert.equal(reader.code, 'not-a-writer', reader.reason)
  assert.equal((await comment('maintainer', { key: 'architecture-questions-9-nothing', answer: { Q1: 'A', Q2: 'KEEP' } })).ok, false)
  assert.equal((await comment('maintainer', { key: question.key, answer: { Q1: 'Z', Q2: 'KEEP' } })).ok, true)
  assert.equal((await createCommentAnswer(deps).answer({ author: 'maintainer', body: 'Looks good to me' })).code, 'not-an-answer')
  const answered = host.events().filter(({ type, key }) => type === 'question.answered' && key === question.key)
  assert.deepEqual(answered.map(({ by }) => by), ['pr-comment'])
  assert.match(answered[0].answer, /Q1 \(#42 AC-1\): Z/)
})

test('what a blocked architect pass wrote is committed with the pass that resumes it, though that pass left it as it was', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42')
  await run.start({ epic: 42 })
  const briefs = (numbers) => async ({ workspace, git, tracking }) => {
    for (const current of JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories.filter(({ number }) => numbers.includes(number))) {
      const path = `docs/architecture/runs/epic-42/${current.number}-card-checkout.md`
      await workspace.write(path, `${briefOf(current)}\nPass ${numbers.length}.\n`)
      git.change(path)
    }
  }
  host.agentRunner.behaviours.push(agent()(host),
    agent({ work: briefs([42, 43]), result: { status: 'blocked', summary: 'The product owner decides the receipt proof.' } })(host))
  const blocked = await createRunPipeline(deps).run()
  assert.equal(blocked.status, 'waiting', blocked.reason)
  const { question } = await createObserve(deps).view()
  assert.equal((await createDecide(deps).decide({ key: question.key, answer: 'Prove it through the HTTP entry point.' })).ok, true)
  host.agentRunner.behaviours.push(agent({ work: briefs([42]) })(host))
  const finished = await createRunPipeline(deps).run()
  assert.equal(finished.status, 'done', finished.reason)
  const committed = host.git.engineCommits.flatMap(({ paths }) => paths)
  assert.ok(committed.includes('docs/architecture/runs/epic-42/43-card-checkout.md'), committed.join(', '))
  assert.ok(committed.includes('docs/architecture/runs/epic-42/42-card-checkout.md'), committed.join(', '))
})

test('a pull request a previous run of the branch left closed does not stop a new run publishing; one this run opened and a person closed does', async () => {
  const codeHost = new InMemoryCodeHost({ open: [{ number: 6, head: 'checkout', state: 'closed' }] })
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { codeHost, config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const settled = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(settled.draft?.ok, true, settled.draft?.reason)
  const opened = host.codeHost.pullRequests.filter(({ state }) => state === 'open')
  assert.deepEqual(opened.map(({ number }) => number === 6), [false])
  opened[0].state = 'closed'
  const again = await createDraftPublication(deps).publish()
  assert.equal(again.ok, false)
  assert.match(again.reason, new RegExp(`#${opened[0].number} of checkout is closed, and skraft opens no other one`))
})

test('a reply in free lines under /skraft-answer, one per question, answers them all without the key; a question left out records nothing', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const { question } = await draftInCi(deps, await createRunPipeline(deps).run())
  host.codeHost.permissions = { maintainer: 'maintain' }
  const reply = (body) => createCommentAnswer(deps).answer({ author: 'maintainer', body })
  const partial = await reply('/skraft-answer\nQ1:b')
  assert.equal(partial.ok, false)
  assert.match(partial.reason, /Q2 has no answer/)
  assert.equal((await reply('/skraft-answer\nQ1:b\nq2 = keep it, and warn the customer')).ok, true)
  const [answered] = host.events().filter(({ type, key }) => type === 'question.answered' && key === question.key)
  assert.match(answered.answer, /Q1 \(#42 AC-1\): B — In a browser now/)
  assert.match(answered.answer, /Q2 \(#43 AC-1\): keep it, and warn the customer/)
})

test('a one-line reply under /skraft-answer answers the one decision a CI run waits on, without its key', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'Two questions need the product owner.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const { question } = await createObserve(deps).view()
  host.codeHost.permissions = { maintainer: 'write' }
  assert.equal((await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer stop' })).ok, true)
  assert.deepEqual(host.events().filter(({ type, key }) => type === 'question.answered' && key === question.key).map(({ answer }) => answer), ['STOP'])
})

test('the word a former workflow asked before every reply is left out when a reply follows it, and kept when it opens a person\'s own words', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const asked = await draftInCi(deps, await createRunPipeline(deps).run())
  host.codeHost.permissions = { maintainer: 'write' }
  const reply = (body) => createCommentAnswer(deps).answer({ author: 'maintainer', body })
  const answerTo = (key) => host.events().find(({ type, key: answered }) => type === 'question.answered' && answered === key)?.answer
  // One line per question after the word, on its line or the next one.
  const lines = await reply('/skraft-answer design\nQ1: A\nQ2: KEEP')
  assert.equal(lines.ok, true, lines.reason)
  assert.match(answerTo(asked.question.key), /^Q1 \(#42 AC-1\): A/)
  assert.match(answerTo(asked.question.key), /Q2 \(#43 AC-1\): KEEP/)
  // A block takes a person's own words: the word that opens them is theirs, even before an option's word.
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'The product owner decides the receipt proof.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const blocked = (await createObserve(deps).view()).question
  const words = await reply('/skraft-answer Design stop buttons in the UI story, not here.')
  assert.equal(words.ok, true, words.reason)
  assert.equal(answerTo(blocked.key), 'Design stop buttons in the UI story, not here.')
  // Another block: an option after the word is the option, whichever plugin the word named.
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'The product owner decides who receives the receipt.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const again = (await createObserve(deps).view()).question
  assert.notEqual(again.key, blocked.key)
  const option = await reply('/skraft-answer Delivery stop')
  assert.equal(option.ok, true, option.reason)
  assert.equal(answerTo(again.key), 'STOP')
})

test('in CI a block met after something is committed goes to the draft, and a reply in several lines is the instruction', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const asked = await draftInCi(deps, await createRunPipeline(deps).run())
  host.codeHost.permissions = { maintainer: 'write' }
  const reply = (body) => createCommentAnswer(deps).answer({ author: 'maintainer', body })
  assert.equal((await reply('/skraft-answer\nQ1: A\nQ2: KEEP')).ok, true)
  host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'The product owner decides the receipt proof.' } })(host))
  const blocked = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(blocked.status, 'waiting', blocked.reason)
  assert.equal(blocked.draft?.ok, true, blocked.draft?.reason)
  assert.equal(host.codeHost.pullRequests.length, 1)
  const { question } = await createObserve(deps).view()
  assert.notEqual(question.key, asked.question.key)
  assert.ok(host.codeHost.pullRequests[0].body.includes(`(key \`${question.key}\`)`), host.codeHost.pullRequests[0].body)
  // Each question has a comment of its own on the draft: the second never rewrites the first, which
  // is rewritten once, to say what was answered; the body lists the decision taken.
  const [first, second] = host.codeHost.pullRequestComments
  assert.equal(host.codeHost.pullRequestComments.length, 2)
  assert.ok(first.body.startsWith(`<!-- skraft-design:question:v1 key=${asked.question.key} -->`), first.body)
  assert.ok(second.body.startsWith(`<!-- skraft-design:question:v1 key=${question.key} -->`), second.body)
  assert.match(second.body, /skraft-design waits on a person; answer in one comment on this pull request\./)
  assert.match(second.body, /The product owner decides the receipt proof\./)
  assert.equal(second.edits, 0)
  assert.equal(first.edits, 1)
  assert.match(first.body, /^### Question answered\n\n\*\*Recorded answer, from maintainer:\*\* `Q1 \(#42 AC-1\): A/m)
  assert.match(first.body, /^> The architect's questions \(2\)$/m)
  assert.match(first.bodies[0], /How is the receipt proved in this slice\?/)
  // The answered comment still shows the question as it was asked, folded, without the reply it asked for.
  assert.match(first.body, /^<details>\n<summary>The question as it was asked<\/summary>$/m)
  assert.match(first.body, /How is the receipt proved in this slice\?/)
  assert.match(first.body, /^\| `A` \*\(assumed meanwhile\)\* \| /m)
  assert.doesNotMatch(first.body, /\/skraft-answer|Reply in one comment/)
  assert.match(host.codeHost.pullRequests[0].body, new RegExp(`Answered by maintainer \\(key \`${asked.question.key}\`\\): Q1 \\(#42 AC-1\\): A`))
  assert.equal(host.events().find(({ type, key }) => type === 'question.answered' && key === asked.question.key).author, 'maintainer')
  assert.equal(blocked.draft.on, 'pull-request')
  assert.equal(blocked.draft.url, second.url)
  const instruction = await reply('/skraft-answer\nProve it through the HTTP entry point,\nand move the browser proof to the UI story.')
  assert.equal(instruction.ok, true, instruction.reason)
  const [answered] = host.events().filter(({ type, key }) => type === 'question.answered' && key === question.key)
  assert.equal(answered.answer, 'Prove it through the HTTP entry point, and move the browser proof to the UI story.')
})

test('a CI job fails when its run waits on a question no draft and no issue comment holds, and passes once one does', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  host.codeHost.fails.create = 'GraphQL: Something went wrong'
  const refused = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(refused.draft?.ok, false)
  const failing = await checkInCi(deps)
  assert.equal(failing.ok, false)
  assert.equal(failing.code, 'question-unpublished')
  assert.match(failing.reason, new RegExp(refused.question.key))
  delete host.codeHost.fails.create
  assert.equal((await createDraftPublication(deps).publish()).ok, true)
  assert.deepEqual(await checkInCi(deps), { ok: true, code: null, reason: 'the question the run waits on is published' })
})

test('the architecture pull request lists the stories the run left out and why', async () => {
  const { host, deps, run } = session([story(42), story(43, 'closed')], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories
    const path = 'docs/architecture/runs/epic-42/42-card-checkout.md'
    await workspace.write(path, briefOf(current))
    git.change(path)
  } })(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.match(host.codeHost.pullRequests[0].body, /- Story #43 left out: the issue is closed/)
})

test('a pass the review sends back is told the files its findings cite, once each, and to change only those', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42')
  await run.start({ issue: 42 })
  host.agentRunner.review = lenses({
    consistency: [says('consistency', 'fail', [
      finding('F1', 'high', 'ContractRevision sits inside the ManagedApi boundary', { location: 'docs/architecture/contract.md:24' }),
      finding('F2', 'high', 'The relation label differs from ARCHITECTURE.md', { location: 'docs/architecture/context-map.md:52' }),
      finding('F3', 'high', 'The hash is named twice', { location: 'docs/architecture/contract.md:40' }),
    ])],
    refuter: [refutes('confirmed'), refutes('confirmed'), refutes('confirmed')],
  })
  const design = agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const path = 'docs/architecture/runs/issue-42/42-card-checkout.md'
    await workspace.write(path, briefOf(current))
    git.change(path)
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), design, design)
  await createRunPipeline(deps).run()
  const designs = host.agentRunner.dispatches.filter(({ agent: id }) => id === 'design-solution-architect')
  assert.equal(designs.length, 2)
  // One refuter checks every finding of a lens, each with its own verdict, its documents read once.
  const refuters = host.agentRunner.reviewed().filter(({ agent: id }) => id === 'design-finding-refuter')
  assert.equal(refuters.length, 1)
  assert.deepEqual(host.events().filter(({ type }) => type === 'review.refuted').map(({ finding, verdict }) => [finding, verdict]), [['F1', 'confirmed'], ['F2', 'confirmed'], ['F3', 'confirmed']])
  // The pass that fixes the findings runs a tier down.
  const started = host.events().filter(({ type }) => type === 'step.started')
  assert.deepEqual(started.filter(({ agent: id }) => id === 'design-solution-architect').map(({ assignment }) => [assignment.family, assignment.source]), [['planner', 'agent'], ['standard', 'rework']])
  assert.ok(designs[1].prompt.includes('Files the findings cite, the only ones this pass reads again and changes unless a fix needs another: docs/architecture/contract.md, docs/architecture/context-map.md'), designs[1].prompt)
})

test('a context map the pass changes without its glossary is refused, so every document names things one way', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42')
  await run.start({ issue: 42 })
  const mapping = (map) => agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    await workspace.write('docs/architecture/runs/issue-42/42-card-checkout.md', briefOf(current))
    await workspace.write('docs/architecture/context-map.md', map)
    git.change('docs/architecture/runs/issue-42/42-card-checkout.md', 'docs/architecture/context-map.md')
  } })(host)
  host.agentRunner.behaviours.push(agent()(host), mapping('# Context map\n\n## Contexts\n- Checkout\n'),
    mapping('# Context map\n\n## Glossary\n\n| Term | Context | Meaning |\n| --- | --- | --- |\n| Receipt | Checkout | What the customer keeps |\n'))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  const failures = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design').flatMap(({ failures }) => failures)
  assert.deepEqual(failures, ['docs/architecture/context-map.md: name every term the documents share once, in a ## Glossary table (term, context, meaning), and use it verbatim everywhere.'])
})

test('a document the run creates outside its context folder is refused naming where it belongs; one already on the base keeps its path', async () => {
  const old = 'docs/domain/event-model/payment.md'
  const { host, deps, run } = session([story(42)], 'issue-42', { files: { [old]: '# Payment\n' } })
  host.git.published.add(old)
  await run.start({ issue: 42 })
  const misplaced = ['docs/architecture/contract.md', 'docs/domain/event-model/contract.md']
  const writing = (paths) => agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    for (const path of misplaced.filter((each) => !paths.includes(each))) { workspace.files.delete(path); git.revert(path) }
    await workspace.write('docs/architecture/runs/issue-42/42-card-checkout.md', briefOf(current))
    for (const path of paths) await workspace.write(path, '# Contract governance\n')
    git.change('docs/architecture/runs/issue-42/42-card-checkout.md', ...paths)
  } })(host)
  host.agentRunner.behaviours.push(agent()(host),
    writing([...misplaced, old]),
    writing(['docs/architecture/contexts/contract-governance/tactical-design.md', 'docs/architecture/contexts/contract-governance/event-model/register-api.md', old]))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  const failures = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design').flatMap(({ failures }) => failures)
  const where = 'write it under docs/architecture/contexts/<context>/, as tactical-design.md or event-model/<slice>.md'
  assert.deepEqual(failures, [`docs/architecture/contract.md: ${where}.`, `docs/domain/event-model/contract.md: ${where}.`])
})

test('once every pass is accepted the engine pins in each brief the documents it cites, and commits them', async () => {
  const map = '# Context map\n\n## Glossary\n\n| Term | Context | Meaning |\n| --- | --- | --- |\n| Receipt | Checkout | What the customer keeps |\n'
  const { host, deps, run } = session([story(42)], 'issue-42')
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const brief = { version: 1, issue: current.number, forge: current.forge, repository: current.repository, bodySha256: current.bodySha256,
      components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [] }], adrs: [], documents: ['docs/architecture/context-map.md'] }
    await workspace.write('docs/architecture/context-map.md', map)
    await workspace.write('docs/architecture/runs/issue-42/42-card-checkout.md', `<!-- skraft-architecture-brief:v1\n${JSON.stringify(brief)}\n-->\n\n# Checkout\n`)
    git.change('docs/architecture/context-map.md', 'docs/architecture/runs/issue-42/42-card-checkout.md')
  } })(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  const text = await host.workspace.read('docs/architecture/runs/issue-42/42-card-checkout.md')
  const header = JSON.parse(text.slice(text.indexOf('\n') + 1, text.indexOf('\n-->')))
  assert.equal(header.version, 2)
  assert.deepEqual(header.pins, { 'docs/architecture/context-map.md': createHash('sha256').update(map).digest('hex') })
  assert.ok(text.endsWith('\n-->\n\n# Checkout\n'), text)
  const pinning = host.git.engineCommits.find(({ message }) => /pin the documents/.test(message))
  assert.deepEqual(pinning?.paths, ['docs/architecture/runs/issue-42/42-card-checkout.md'])
})

const contextDesign = (slug, components) => agent({ work: async ({ workspace, git, tracking }) => {
  const [current] = JSON.parse(await tracking.read(slug, 'plans/architecture-pass.json')).stories
  const brief = `docs/architecture/runs/${slug}/42-card-checkout.md`
  const design = 'docs/architecture/contexts/checkout/tactical-design.md'
  await workspace.write(brief, briefOf(current, components))
  await workspace.write(design, '# Checkout\n')
  git.change(brief, design)
} })

test('a design whose contexts an open design branch also changes asks before its pull request; continuing publishes it', async () => {
  const other = { branch: 'design/epic-7', paths: ['docs/architecture/contexts/checkout/event-model/pay.md', 'docs/architecture/contexts/billing/tactical-design.md'] }
  const { host, deps, run } = session([story(42)], 'issue-42', { concurrent: [other] })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), contextDesign('issue-42')(host))
  const paused = await createRunPipeline(deps).run()
  assert.equal(paused.status, 'waiting', paused.reason)
  assert.equal(paused.question.kind, 'architecture-concurrent')
  assert.deepEqual(paused.question.options, ['CONTINUE', 'STOP'])
  assert.match(paused.question.text, /design\/epic-7 also changes the context checkout/)
  assert.equal(host.agentRunner.dispatches.some(({ agent: id }) => id === 'design-pr-writer'), false)
  assert.equal((await createDecide(deps).decide({ key: paused.question.key, answer: 'CONTINUE' })).ok, true)
  const finished = await createRunPipeline(deps).run()
  assert.equal(finished.status, 'done', finished.reason)
})

test('an open design branch on other contexts asks nothing', async () => {
  const other = { branch: 'design/epic-7', paths: ['docs/architecture/contexts/billing/tactical-design.md'] }
  const { host, deps, run } = session([story(42)], 'issue-42', { concurrent: [other] })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), contextDesign('issue-42')(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(host.events().some(({ type, kind }) => type === 'question.asked' && kind === 'architecture-concurrent'), false)
})

/** The developer's file beside the team's, holding the publication consent and nothing else. */
const CONSENT = Object.freeze({ 'skraft-config.local.json': JSON.stringify({ publish: { pullRequest: true, questionVersions: { pullRequest: 2 } } }) })

test('a design runs and publishes on a working copy with no skraft-config.json, with the consent its developer keeps beside it', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: null, files: { ...CONSENT, 'package.json': '{"name":"shop"}' } })
  assert.equal((await run.start({ issue: 42 })).status, 'ready')
  host.agentRunner.behaviours.push(agent()(host), contextDesign('issue-42', ['.'])(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(host.codeHost.pullRequests.length, 1)
  assert.equal(host.workspace.files.has('skraft-config.json'), false)
})

test('a design refuses to start while the working copy holds a configuration file under its former name, and says which name it now has', async () => {
  for (const [former, named] of [['skraft-design-config.json', 'skraft-config.json'], ['skraft-design-config.local.json', 'skraft-config.local.json']]) {
    const { host, run } = session([story(42)], 'issue-42', { config: null, files: { ...CONSENT, [former]: '{}' } })
    const refused = await run.start({ issue: 42 })
    assert.deepEqual([refused.code, refused.reason], ['config-invalid', `${former} is now named ${named}: rename it, then run again`])
    assert.deepEqual(host.events(), [])
  }
})

test('a consent the developer\'s home file holds under the repository\'s name publishes nothing: the working copy keeps it', async () => {
  const user = JSON.stringify({ repositories: { 'github.com/acme/shop': { publish: { pullRequest: true, questionVersions: { pullRequest: 2 } } } } })
  const { host, deps, run } = session([story(42)], 'issue-42', { config: null, user })
  await run.start({ issue: 42 })
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.code, 'configuration-incomplete')
  assert.equal(host.agentRunner.dispatches.length, 0)
})

/** A design of story 42 run to its end on a team file that says no pull request, with these files beside it. */
const designedOver = async (files) => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: { publish: SETTLED_PUBLISH }, files })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), contextDesign('issue-42', ['api'])(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  return host.codeHost.pullRequests.length
}

test('the consent kept beside the team\'s file is read over the publish that file holds', async () => {
  assert.equal(await designedOver({}), 0)
  assert.equal(await designedOver(CONSENT), 1)
})

/** An architect whose brief cites these components for its one criterion. */
const citing = (slug, components) => agent({ work: async ({ workspace, git, tracking }) => {
  const [current] = JSON.parse(await tracking.read(slug, 'plans/architecture-pass.json')).stories
  const path = `docs/architecture/runs/${slug}/42-card-checkout.md`
  await workspace.write(path, `<!-- skraft-architecture-brief:v1\n${JSON.stringify({ version: 1, issue: current.number, forge: current.forge, repository: current.repository,
    bodySha256: current.bodySha256, components, criteria: [{ id: 'AC-1', components, adrs: [] }], adrs: [], documents: [] })}\n-->\n\n# Checkout\n`)
  git.change(path)
} })

/** A monorepo with no skraft-config.json: a .NET service and a React front end. */
const MONOREPO = Object.freeze({ 'services/api/Api.csproj': '<Project Sdk="Microsoft.NET.Sdk.Web" />', 'web/package.json': '{"name":"web","dependencies":{"react":"19.0.0"}}' })

test('without a configuration, the run lists the projects it detects as the components, and a brief citing one the working copy has not got is refused naming them', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: null, files: { ...CONSENT, ...MONOREPO } })
  await run.start({ issue: 42 })
  const wrong = citing('issue-42', ['services/api', 'services/payments'])(host)
  host.agentRunner.behaviours.push(agent()(host), wrong, wrong, wrong, wrong)
  await createRunPipeline(deps).run()
  assert.deepEqual(JSON.parse(await host.tracking.read('issue-42', 'plans/components.json')), [{ root: 'services/api', stack: 'dotnet' }, { root: 'web', stack: 'react' }])
  const architect = host.agentRunner.dispatches.find(({ agent: name }) => name === 'design-solution-architect')
  assert.match(JSON.stringify(architect), /plans\/components\.json/)
  const failures = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'design').flatMap(({ failures }) => failures)
  assert.ok(failures.some((line) => line.includes('services/payments') && line.includes('services/api, web')), failures.join('|'))
})

test('the architecture pull request names each shared document the run changed past 15 KB, so it is split; a smaller one and a brief are not named', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ issue: 42 })
  const large = 'docs/architecture/contexts/checkout/tactical-design.md'
  const small = 'docs/architecture/contexts/billing/tactical-design.md'
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('issue-42', 'plans/architecture-pass.json')).stories
    const brief = 'docs/architecture/runs/issue-42/42-card-checkout.md'
    await workspace.write(brief, `${briefOf(current)}${'b'.repeat(20_000)}\n`)
    await workspace.write(large, `# Checkout\n${'x'.repeat(16_000)}\n`)
    await workspace.write(small, '# Billing\n')
    git.change(brief, large, small)
  } })(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
  const body = host.codeHost.pullRequests[0].body
  assert.match(body, /`docs\/architecture\/contexts\/checkout\/tactical-design\.md` is 16 KB, past the 15 KB a shared document keeps: split it/)
  assert.doesNotMatch(body, /billing\/tactical-design\.md` is/)
  assert.doesNotMatch(body, /42-card-checkout\.md` is/)
})

test('a rework never runs above the architect\'s own family: an architect a team puts on economy fixes its findings on economy', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: { assign: { agents: { 'design-solution-architect': 'economy' } } } })
  await run.start({ issue: 42 })
  host.agentRunner.review = lenses({ consistency: [says('consistency', 'fail', [finding('F1', 'high', 'The hash is named twice', { location: 'docs/architecture/context-map.md:4' })])], refuter: [refutes('confirmed')] })
  const design = contextDesign('issue-42')(host)
  host.agentRunner.behaviours.push(agent()(host), design, design)
  await createRunPipeline(deps).run()
  const families = host.events().filter(({ type, agent: id }) => type === 'step.started' && id === 'design-solution-architect').map(({ assignment }) => assignment.family)
  assert.deepEqual(families, ['economy', 'economy'])
})

/** What the reply interpreter answers: its reading of the reply, in a fenced JSON block. */
const reading = (answers) => `I read the reply.\n\n\`\`\`json\n${JSON.stringify(answers)}\n\`\`\`\n`

test('in CI a reply in prose from a writer is read by the interpreter, recorded as interpreted, runs the architect with it and is shown on the pull request', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'), questioningArchitect(host, 'epic-42'))
  const { question } = await draftInCi(deps, await createRunPipeline(deps).run())
  host.codeHost.permissions = { maintainer: 'maintain', reader: 'read' }
  const prose = '/skraft-answer B partout, et pour le panier on le garde'
  assert.equal((await createCommentAnswer(deps).answer({ author: 'reader', body: prose })).code, 'not-a-writer')
  const taken = await createCommentAnswer(deps).answer({ author: 'maintainer', body: prose })
  assert.equal(taken.code, 'reply-to-interpret', taken.reason)
  assert.equal(host.events().filter(({ type }) => type === 'reply.received').length, 1)
  const asked = []
  host.agentRunner.review = (dispatch) => {
    if (dispatch.agent !== 'design-reply-interpreter') return lenses({})(dispatch)
    asked.push(dispatch)
    return reading({ Q1: 'B', Q2: 'KEEP' })
  }
  await createRunPipeline(deps).run()
  assert.equal(asked.length, 1)
  assert.match(asked[0].prompt, /B partout, et pour le panier on le garde/)
  assert.match(asked[0].prompt, /Q2/)
  const [answered] = host.events().filter(({ type, key }) => type === 'question.answered' && key === question.key)
  assert.equal(answered.by, 'interpreted')
  assert.match(answered.answer, /Q1 \(#42 AC-1\): B — In a browser now/)
  assert.match(answered.answer, /Q2 \(#43 AC-1\): KEEP — Keep it/)
  assert.equal(host.agentRunner.dispatches.filter(({ agent: id }) => id === 'design-solution-architect').length, 2)
  assert.match(host.codeHost.pullRequests[0].body, /@maintainer's reply, as the engine read it: Q1: B, Q2: KEEP/)
})

test('a reply the interpreter cannot read answers nothing: the run keeps waiting and the draft says what it could not read', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  const { question } = await draftInCi(deps, await createRunPipeline(deps).run())
  host.codeHost.permissions = { maintainer: 'maintain' }
  await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer comme on a dit hier' })
  host.agentRunner.review = (dispatch) => (dispatch.agent === 'design-reply-interpreter' ? reading({ unclear: 'the reply names no option and refers to a conversation the engine has not got' }) : lenses({})(dispatch))
  const outcome = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(outcome.status, 'waiting', outcome.reason)
  assert.equal(host.events().some(({ type, key }) => type === 'question.answered' && key === question.key), false)
  assert.match(host.codeHost.pullRequests[0].body, /@maintainer's reply could not be read: the reply names no option/)
})

test('a design asks nothing of Gherkin: a component that has not decided on it does not stop the run', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { components: [{ name: 'api', root: '.', stack: 'dotnet', paths: { src: ['src'], tests: ['tests'] }, commands: {} }] })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), contextDesign('issue-42')(host))
  const outcome = await createRunPipeline(deps).run()
  assert.equal(outcome.status, 'done', outcome.reason)
})

test('a run blocked while the default branch moved on takes it with REFRESH: the same run detects its components again and designs again from RESEARCH', async () => {
  const { host, deps, run } = session()
  deps.architectureRepository.snapshot = async () => ({ ok: true, sha: 'main-2', paths: [], read: async () => null })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ result: { status: 'blocked', summary: 'No component of this working copy carries the stories.' } })(host))
  const blocked = await createRunPipeline(deps).run()
  assert.equal(blocked.status, 'waiting', blocked.reason)
  const question = host.events().findLast(({ type }) => type === 'question.asked')
  assert.match(question.text, /REFRESH takes the default branch as it is now, detects the components again and designs again from RESEARCH, in this run\./)

  // Meanwhile the default branch gained a front end, which the configuration now lists.
  const config = JSON.parse(host.workspace.files.get('skraft-config.json'))
  host.workspace.files.set('skraft-config.json', JSON.stringify({ ...config, components: [...config.components, { ...config.components[0], name: 'web', root: 'web', stack: 'react' }] }))
  assert.equal((await createDecide(deps).decide({ key: question.key, answer: 'REFRESH' })).ok, true)
  host.agentRunner.behaviours.push(agent()(host), agent({ result: { status: 'blocked', summary: 'Still undecided.' } })(host))
  await createRunPipeline(deps).run()

  assert.deepEqual(host.agentRunner.dispatches.map(({ agent: id }) => id), ['design-solution-researcher', 'design-solution-architect', 'design-solution-researcher', 'design-solution-architect'])
  assert.deepEqual(host.git.taken.map(({ sha }) => sha), ['main-2'])
  const refreshed = host.events().find(({ type }) => type === 'run.refreshed')
  assert.deepEqual([refreshed.key, refreshed.from, refreshed.to], [question.key, 'root-0', 'main-2'])
  assert.deepEqual(JSON.parse(await host.tracking.read('issue-42', 'plans/components.json')).map(({ root }) => root), ['.', 'web'])
  // The same run, with its journal: no new run, the research's second pass on a visit of its own.
  assert.equal(host.events().filter(({ type }) => type === 'run.started').length, 1)
  assert.deepEqual(host.events().filter(({ type, step }) => type === 'step.started' && step === 'research').map(({ visit }) => visit), [1, 2])
})

test('a REFRESH Git stops on a conflict asks the person to merge the default branch themselves, then takes it on their next REFRESH', async () => {
  const { host, deps, run } = session()
  deps.architectureRepository.snapshot = async () => ({ ok: true, sha: 'main-2', paths: [], read: async () => null })
  await run.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), agent({ result: { status: 'blocked', summary: 'No component of this working copy carries the stories.' } })(host))
  await createRunPipeline(deps).run()
  const question = host.events().findLast(({ type }) => type === 'question.asked')
  host.git.takeFails = true
  await createDecide(deps).decide({ key: question.key, answer: 'REFRESH' })
  const waiting = await createRunPipeline(deps).run()
  assert.equal(waiting.status, 'waiting', waiting.reason)
  assert.match(waiting.reason, /REFRESH could not take the default branch into this run's branch: Git stopped on a conflict and undid the merge\. Merge the default branch into the branch yourself, then answer REFRESH again, an instruction, or STOP\./)
  assert.equal(host.events().some(({ type }) => type === 'run.refreshed'), false)
  assert.equal(host.agentRunner.dispatches.length, 2)

  host.git.takeFails = false
  const again = host.events().findLast(({ type }) => type === 'question.asked')
  await createDecide(deps).decide({ key: again.key, answer: 'REFRESH' })
  host.agentRunner.behaviours.push(agent()(host), agent({ result: { status: 'blocked', summary: 'Still undecided.' } })(host))
  await createRunPipeline(deps).run()
  assert.deepEqual(host.events().filter(({ type }) => type === 'run.refreshed').map(({ key }) => key), [again.key])
  assert.equal(host.agentRunner.dispatches[2].agent, 'design-solution-researcher')
})

test('in CI, a run refreshed before anything is designed still asks on the issue: its branch past the new base holds nothing of its own', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  deps.architectureRepository.snapshot = async () => ({ ok: true, sha: 'main-2', paths: [], read: async () => null })
  await run.start({ issue: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), agent({ result: { status: 'blocked', summary: 'No component of this working copy carries the stories.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const question = host.events().findLast(({ type }) => type === 'question.asked')
  await createDecide(deps).decide({ key: question.key, answer: 'REFRESH' })
  host.agentRunner.behaviours.push(agent()(host), agent({ result: { status: 'blocked', summary: 'Still undecided.' } })(host))
  const settled = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(settled.draft?.on, 'issue', JSON.stringify(settled.draft))
  assert.equal(host.codeHost.pullRequests.length, 0)
})

test('in CI the draft the run opened to ask a person is made ready for review once the design is done', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(host.codeHost.pullRequests[0].draft, true)
  host.codeHost.permissions = { maintainer: 'write' }
  assert.equal((await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer\nQ1: A\nQ2: KEEP' })).ok, true)
  host.agentRunner.behaviours.push(agent({ work: async ({ tracking }) => { await tracking.write('epic-42', 'details/open-questions.json', '[]') } })(host))
  const finished = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(finished.status, 'done', finished.reason)
  assert.equal(host.codeHost.pullRequests.length, 1)
  assert.equal(host.codeHost.pullRequests[0].draft, false)
  assert.ok(host.codeHost.calls.includes(`ready #${host.codeHost.pullRequests[0].number}`), host.codeHost.calls.join(', '))
  assert.ok(host.events().some(({ type, number }) => type === 'pull-request.ready' && number === host.codeHost.pullRequests[0].number))
})

test('a forge that refuses to make the draft ready leaves the run\'s pull request local, saying why, its body up to date', async () => {
  const { host, deps, run } = session([story(42), story(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), questioningArchitect(host, 'epic-42'))
  await draftInCi(deps, await createRunPipeline(deps).run())
  host.codeHost.permissions = { maintainer: 'write' }
  await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer\nQ1: A\nQ2: KEEP' })
  host.codeHost.fails.ready = 'gh could not make pull request #42 ready for review on acme/shop'
  host.agentRunner.behaviours.push(agent({ work: async ({ tracking }) => { await tracking.write('epic-42', 'details/open-questions.json', '[]') } })(host))
  await createRunPipeline(deps).run()
  const published = host.events().findLast(({ type, step }) => type === 'step.recorded' && step === 'publish')
  assert.equal(published.outcome, 'local')
  assert.match(published.reason, /gh could not make pull request #42 ready for review on acme\/shop/)
  assert.equal(host.codeHost.pullRequests[0].draft, true)
  assert.ok(host.events().some(({ type, write, outcome }) => type === 'forge.write' && write === 'pull-request-ready' && outcome === 'refused'))
})

test('in CI a question reads in the story\'s language: the stories the architect cannot design, then its answer, in French', async () => {
  const french = (number) => ({ ...story(number), title: 'Paiement par carte', body: 'AC-1 : le reçu est visible pour le client dans la page de paiement.' })
  const { host, deps, run } = session([french(42), french(43)], 'epic-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  deps.architectureForge.read = async () => ({ ok: true, issue: french(42) })
  await run.start({ epic: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), agent({ work: async ({ workspace, git, tracking }) => {
    const [current] = JSON.parse(await tracking.read('epic-42', 'plans/architecture-pass.json')).stories
    const path = 'docs/architecture/runs/epic-42/42-paiement-par-carte.md'
    await workspace.write(path, briefOf(current))
    git.change(path)
    await tracking.write('epic-42', 'details/blocked-stories.json', JSON.stringify([{ issue: 43, reason: 'Il manque la décision métier.' }]))
  } })(host))
  const paused = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(paused.question.kind, 'architecture-blocked', paused.reason)
  const [asked] = host.codeHost.pullRequestComments
  assert.ok(asked.body.includes('**La question**\n\nL’architecte ne peut pas concevoir ces stories :\n- #43 : Il manque la décision métier.\n\nContinuez sans elles, ou arrêtez. Affinez les stories laissées de côté avec /skraft-refine.'), asked.body)
  assert.match(asked.body, /^\| `CONTINUE` \| continue sans les stories bloquées \|$/m)
  assert.doesNotMatch(asked.body, /The solution architect/)
  host.codeHost.permissions = { maintainer: 'write' }
  await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer continue' })
  await draftInCi(deps, { status: 'waiting', slug: 'epic-42' })
  assert.match(asked.body, /^\*\*Réponse enregistrée, de maintainer :\*\* `CONTINUE`\n\n> L’architecte ne peut pas concevoir ces stories :$/m)
  assert.match(asked.body, /^<summary>La question telle qu’elle a été posée<\/summary>$/m)
  assert.match(asked.body, /^\| `CONTINUE` \| continue sans les stories bloquées \|$/m)
  assert.doesNotMatch(asked.body, /\/skraft-answer|Répondez en un seul commentaire/)
})

test('in CI the open design branches that change the same contexts are listed in the question\'s comment, one per line', async () => {
  const other = { branch: 'design/epic-7', paths: ['docs/architecture/contexts/checkout/event-model/pay.md'] }
  const { host, deps, run } = session([story(42)], 'issue-42', { concurrent: [other], config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  await run.start({ issue: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), contextDesign('issue-42')(host))
  const paused = await draftInCi(deps, await createRunPipeline(deps).run())
  assert.equal(paused.question.kind, 'architecture-concurrent', paused.reason)
  const [asked] = host.codeHost.pullRequestComments
  assert.ok(asked.body.includes('**The question**\n\nOther open design branches change contexts this run changes:\n- `design/epic-7` also changes the context `checkout`\n\nPublish this design anyway, or stop and design again once they are merged.'), asked.body)
  assert.match(asked.body, /^\| `CONTINUE` \| publishes this design anyway \|$/m)
})

test('in CI a REFRESH Git stops on a conflict asks, in its comment, to merge the default branch by hand, then REFRESH again', async () => {
  const { host, deps, run } = session([story(42)], 'issue-42', { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } } })
  deps.architectureRepository.snapshot = async () => ({ ok: true, sha: 'main-2', paths: [], read: async () => null })
  await run.start({ issue: 42, mode: 'ci' })
  host.agentRunner.behaviours.push(agent()(host), agent({ result: { status: 'blocked', summary: 'No component of this working copy carries the stories.' } })(host))
  await draftInCi(deps, await createRunPipeline(deps).run())
  const question = host.events().findLast(({ type }) => type === 'question.asked')
  host.git.takeFails = true
  await createDecide(deps).decide({ key: question.key, answer: 'REFRESH' })
  await draftInCi(deps, await createRunPipeline(deps).run())
  const conflict = host.codeHost.comments.findLast(({ body }) => body.startsWith(`<!-- skraft-design:question:v1 key=${question.key}-refresh -->`))
  assert.ok(conflict, host.codeHost.comments.map(({ body }) => body.split('\n')[0]).join(', '))
  assert.match(conflict.body, /^REFRESH could not take the default branch into this run's branch: Git stopped on a conflict and undid the merge\. Merge the default branch into the branch yourself, then answer REFRESH again\.$/m)
  assert.match(conflict.body, /^\| `REFRESH` \| takes the default branch as it is now/m)
  assert.ok(conflict.body.includes('```text\n/skraft-answer REFRESH\n```'), conflict.body)
})
