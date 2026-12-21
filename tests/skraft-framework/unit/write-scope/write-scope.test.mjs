import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUILT_IN_WORKFLOW, InMemoryGit } from '../support/in-memory-host.mjs'
import { agent, API, scripted, SLUG, TRACKING } from '../support/pipeline-host.mjs'
import { waitingOnEnvironment } from '../support/decisions.mjs'

const unavailable = () => ({ ok: false, unavailable: true, text: '' })

test('the architect keeps ARCHITECTURE.md, CONTRIBUTING.md, AGENTS.md and the context map in step; another root file is refused', async () => {
  const PROJECT_DOCUMENTS = ['ARCHITECTURE.md', 'CONTRIBUTING.md', 'AGENTS.md', 'docs/architecture/context-map.md']
  const host = scripted({}, (it) => [agent()(it), agent({ work: ({ git }) => git.change(...PROJECT_DOCUMENTS, 'README.md') })(it), unavailable])

  await host.start()

  assert.deepEqual(recorded(host, 'design')[0].failures, ['out of write scope: README.md'])
})
const recorded = (host, step) => host.events().filter((event) => event.type === 'step.recorded' && event.step === step)

/** The durable design documents an architect keeps under docs/. */
const DESIGN_DOCUMENTS = Object.freeze(['docs/architecture/context-map.md', 'docs/architecture/payment.md', 'docs/domain/event-model/payment.md'])

test('the architect writing in src/ is refused with the files at fault, and told so; its ADRs and design documents under docs/ are not', async () => {
  const hack = agent({ work: ({ git }) => { git.change('src/Checkout.cs'); git.commit('docs(checkout): design the card payment', ['docs/adr/adr-001.md', ...DESIGN_DOCUMENTS]); git.commit('docs(checkout): sketch', ['src/Sketch.cs']) } })
  const host = scripted({}, (it) => [agent()(it), hack(it), agent()(it), unavailable])

  await host.start()

  const outsideTdd = `commit root-2 "docs(checkout): sketch" changes a component's source or tests outside TDD; a docs, chore, build, ci or revert commit changes neither: put that change in the test, feat or fix commit it belongs to`
  const [refused] = recorded(host, 'design')
  assert.deepEqual([refused.outcome, refused.code, refused.failures], ['failed', 'write-scope', ['out of write scope: src/Sketch.cs', 'out of write scope: src/Checkout.cs', outsideTdd]])
  assert.ok(host.agentRunner.dispatches[2].prompt.endsWith(`\n\nRefused in attempt 1 of 3:\n- out of write scope: src/Sketch.cs\n- out of write scope: src/Checkout.cs\n- ${outsideTdd}`))
})

test('the researcher writing a design document under docs/ is refused: those are DESIGN\'s', async () => {
  const host = scripted({}, (it) => [agent({ work: ({ git }) => git.change('docs/architecture/context-map.md', 'docs/features/payment/pay-by-card.feature') })(it), unavailable])

  await host.start()

  assert.deepEqual(recorded(host, 'research')[0].failures, ['out of write scope: docs/architecture/context-map.md', 'out of write scope: docs/features/payment/pay-by-card.feature'])
})

test('files out of scope stay refused on the next attempt of the pass, resumed or not, until they are reverted', async () => {
  const host = scripted({}, (it) => [
    agent()(it),
    agent({ work: ({ git }) => git.change('src/Checkout.cs') })(it),
    agent()(it),
    agent({ work: ({ git }) => { git.revert('src/Checkout.cs') } })(it),
    unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'design').map((event) => [event.attempt, event.outcome, event.failures]), [
    [1, 'failed', ['out of write scope: src/Checkout.cs']],
    [2, 'failed', ['out of write scope: src/Checkout.cs']],
  ])
  assert.equal(host.agentRunner.dispatches.length, 3)

  const reverted = scripted({}, (it) => [
    agent()(it),
    agent({ work: ({ git }) => git.change('src/Checkout.cs') })(it),
    agent({ work: ({ git }) => { git.revert('src/Checkout.cs') } })(it),
    unavailable,
  ])
  await reverted.start()
  assert.deepEqual(recorded(reverted, 'design').map((event) => event.outcome), ['failed', 'done'])

  const interrupted = scripted({}, (it) => [
    agent()(it),
    agent({ work: ({ git }) => git.change('src/Checkout.cs') })(it),
    async (dispatch) => { await agent()(it)(dispatch); throw new Error('host interrupted') },
    unavailable,
  ])
  await assert.rejects(interrupted.start(), /host interrupted/)
  await interrupted.run()
  assert.deepEqual(recorded(interrupted, 'design').map((event) => [event.attempt, event.outcome, event.failures]), [
    [1, 'failed', ['out of write scope: src/Checkout.cs']],
    [2, 'failed', ['out of write scope: src/Checkout.cs']],
  ])
})

test('the software engineer writing the source and test paths of its components is accepted; the journal the REPL keeps of its live programs is no write of its attempt', async () => {
  const host = scripted({}, (it) => [agent()(it), agent()(it), agent()(it), agent({ work: (h) => { h.git.commit('feat(checkout): S1 Checkout pays by card', ['src/Checkout.cs', 'tests/CheckoutTests.cs', 'tests/Fixtures/card.json']); h.git.change(`.copilot-tracking/skraft-plans/${SLUG}/notes.md`, '.copilot-tracking/skraft-repl/4242.json') } })(it), unavailable])

  const outcome = await host.start()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(recorded(host, 'deliver').map((event) => [event.outcome, event.failures]), [['done', []]])
})

test('files already changed before the pass started are not held against the agent', async () => {
  const host = scripted({ files: { 'src/WorkInProgress.cs': 'class WorkInProgress {}\n', 'README.md': '# Draft\n' } }, (it) => [agent()(it), unavailable])
  host.git.change('src/WorkInProgress.cs', 'README.md')

  await host.start()

  assert.deepEqual(recorded(host, 'research').map((event) => [event.outcome, event.failures]), [['done', []]])
})

test('no agent may change skraft-config.json or the workflow file, even inside its paths', async () => {
  const everywhere = { ...API, paths: { src: ['.'], tests: ['.'] } }
  const host = scripted({ components: [everywhere], files: { '.skraft/pipeline.skraft.dot': BUILT_IN_WORKFLOW } }, (it) => [
    agent()(it), agent()(it), agent()(it),
    agent({ work: ({ git, workspace }) => { git.commit('feat(checkout): S1 Checkout pays by card, as the README says', ['src/Checkout.cs', 'tests/CheckoutTests.cs', 'README.md']); editConfig(workspace); git.change('skraft-config.json', '.skraft/pipeline.skraft.dot') } })(it),
    unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'deliver')[0].failures, ['out of write scope: skraft-config.json', 'out of write scope: .skraft/pipeline.skraft.dot'])
})

/** A change of skraft-config.json's content. @param {{ files: Map<string, string> }} workspace */
const editConfig = (workspace) => workspace.files.set('skraft-config.json', `${workspace.files.get('skraft-config.json')}\n`)

test('a change of skraft-config.json made by a person before the run resumes is not the agent\'s', async () => {
  const host = scripted({}, (it) => [
    agent()(it),
    async (dispatch) => { await agent()(it)(dispatch); throw new Error('host interrupted') },
    unavailable,
  ])
  await assert.rejects(host.start(), /host interrupted/)

  editConfig(host.workspace)
  host.git.change('skraft-config.json')
  await host.run()

  assert.deepEqual(recorded(host, 'design').map((event) => [event.outcome, event.failures]), [['done', []]])
})

test('skraft-config.json changed by the agent stays refused on its next attempt until it is reverted', async () => {
  const host = scripted({}, (it) => [
    agent()(it),
    agent({ work: ({ git, workspace }) => { editConfig(workspace); git.change('skraft-config.json') } })(it),
    agent()(it),
    unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'design').map((event) => [event.attempt, event.outcome, event.failures]), [
    [1, 'failed', ['out of write scope: skraft-config.json']],
    [2, 'failed', ['out of write scope: skraft-config.json']],
  ])
})

test('a component in a neighbour repository is checked in that repository, against its own paths', async () => {
  const WEB = { name: 'web', root: '../web', stack: 'react', mocking: { strategy: 'inprocess' }, paths: { src: ['src'], tests: ['src'] }, commands: { test: 'npx vitest run' } }
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' } }, '../web': { mergeBases: { main: 'up-web-0' } } } })
  const host = scripted({ components: [WEB], git }, (it) => [
    agent()(it), agent()(it),
    agent({ work: ({ git: repos }) => { repos.commit('test(checkout): cart', ['../web/src/Cart.test.tsx']); repos.commit('build(checkout): the cart\'s dependencies', ['../web/package.json']); repos.change('../web/scripts/release.sh', '../web/src/Draft.tsx') } })(it),
    unavailable,
  ])

  await host.start()

  const started = host.events().find((event) => event.type === 'step.started' && event.step === 'distill')
  assert.deepEqual(started.heads, [{ repository: '.', sha: 'root-0', dirty: [] }, { repository: '../web', sha: 'up-web-0', dirty: [] }])
  assert.deepEqual(recorded(host, 'distill')[0].failures, ['out of write scope: ../web/scripts/release.sh', 'left uncommitted: ../web/src/Draft.tsx; commit it or undo the change'])
})

test('Git that cannot list a repository\'s changes waits for a human; once retried, the step is checked again', async () => {
  const host = scripted({}, (it) => [agent()(it), unavailable])
  await host.init()
  const listing = host.git.changedFiles.bind(host.git)
  let broken = true
  host.git.changedFiles = async (dir, sha) => (broken && host.agentRunner.dispatches.length > 0 ? null : listing(dir, sha))

  const outcome = await host.run()

  assert.deepEqual({ status: outcome.status, slug: outcome.slug, phase: outcome.phase, code: outcome.code }, { status: 'waiting', slug: SLUG, phase: 'RESEARCH', code: 'environment' })
  assert.ok(outcome.reason.startsWith(waitingOnEnvironment('research', 'Git cannot list what changed in . since root-0').split('\nThe run so far')[0]))
  assert.deepEqual(host.types(), ['run.started', 'step.started', 'question.asked'])
  broken = false
  await host.decide({ answer: 'RETRY' })
  assert.equal((await host.run()).code, 'agent-unavailable')
  assert.equal(host.agentRunner.dispatches.length, 2)
  assert.deepEqual(recorded(host, 'research').map((event) => event.outcome), ['done'])
})

test('a file already changed before the pass is held against the agent once it changes it again, or deletes it', async () => {
  for (const touch of [
    (workspace) => workspace.write('src/WorkInProgress.cs', 'class Draft { int x; }'),
    (workspace) => { workspace.files.delete('src/WorkInProgress.cs') },
  ]) {
    const host = scripted({ files: { 'src/WorkInProgress.cs': 'class Draft {}' } }, (it) => [agent({ work: () => touch(it.deps.workspace) })(it), unavailable])
    host.git.change('src/WorkInProgress.cs')

    await host.start()

    assert.deepEqual(recorded(host, 'research')[0].failures, ['out of write scope: src/WorkInProgress.cs'])
  }
})

test('the agents writing a component\'s paths may change the files right in its root, not those of its other folders; the others may not', async () => {
  const host = scripted({}, (it) => [
    agent()(it), agent()(it),
    agent({ work: ({ git }) => { git.commit('test(checkout): acceptance of the card payment', ['Checkout.sln', 'tests/Acceptance/Pay.cs']); git.change('build/props.xml') } })(it),
    unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'distill')[0].failures, ['out of write scope: build/props.xml'])

  const architect = scripted({}, (it) => [agent()(it), agent({ work: ({ git }) => git.change('Checkout.sln') })(it), unavailable])
  await architect.start()
  assert.deepEqual(recorded(architect, 'design')[0].failures, ['out of write scope: Checkout.sln'])
})

test('the acceptance designer writes the skeleton its failing test calls in the source paths, and its scenarios beside the test; a scenario under docs/ is out of its scope', async () => {
  const host = scripted({ components: [API] }, (it) => [
    agent()(it), agent()(it),
    agent({ work: ({ git }) => git.commit('test(checkout): pay by card', ['src/Checkout/Pay.cs', 'tests/Checkout.UnitTest/Payment/PayTests.cs', 'tests/Checkout.UnitTest/Payment/pay-by-card.feature']) })(it),
    unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'distill').map((event) => [event.group, event.outcome, event.failures]), [[undefined, 'done', []]])

  const designing = scripted({}, (it) => [agent()(it), agent()(it), agent({ work: ({ git }) => { git.change(...DESIGN_DOCUMENTS); git.commit('test(checkout): pay by card', ['tests/Acceptance/PayTests.cs']) } })(it), unavailable])
  await designing.start()
  assert.deepEqual(recorded(designing, 'distill')[0].failures, DESIGN_DOCUMENTS.map((path) => `out of write scope: ${path}`))

  const apart = scripted({}, (it) => [agent()(it), agent()(it), agent({ work: ({ git }) => git.commit('test(checkout): pay by card', ['tests/Acceptance/PayTests.cs', 'docs/features/payment/pay-by-card.feature']) })(it), unavailable])
  await apart.start()
  assert.deepEqual(recorded(apart, 'distill')[0].failures, ['out of write scope: docs/features/payment/pay-by-card.feature'])
})

test('a component whose paths list no folder (no tests folder yet) is written anywhere in its root', async () => {
  const host = scripted({ components: [{ ...API, paths: { src: [], tests: [] } }] }, (it) => [
    agent()(it), agent()(it), agent({ work: ({ git }) => git.commit('test(checkout): pay by card', ['Checkout.Tests/PayTests.cs']) })(it), unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'distill').map((event) => [event.group, event.outcome, event.failures]), [[undefined, 'done', []]])
})

test('a change an agent leaves uncommitted in its paths is refused, and told so, until its commit holds it; the tracking folder needs none', async () => {
  const FEATURE = 'tests/Acceptance/pay-by-card.feature'
  const host = scripted({ components: [API] }, (it) => [
    agent()(it), agent()(it),
    agent({ work: ({ git }) => { git.commit('test(checkout): acceptance of the card payment', ['tests/Acceptance/Pay.cs']); git.change(FEATURE, `.copilot-tracking/skraft-plans/${SLUG}/notes.md`) } })(it),
    agent({ work: ({ git }) => git.commit('docs(checkout): state the card holder\'s age', [FEATURE]) })(it),
    unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'distill').map((event) => [event.attempt, event.outcome, event.code, event.failures]), [
    [1, 'failed', 'uncommitted', [`left uncommitted: ${FEATURE}; commit it or undo the change`]],
    [2, 'done', null, []],
  ])
  assert.ok(host.agentRunner.dispatches[3].prompt.endsWith(`\n\nRefused in attempt 1 of 3:\n- left uncommitted: ${FEATURE}; commit it or undo the change`))
  const [, plan] = host.events().filter((event) => event.type === 'commits.checked' && event.step === 'distill')
  assert.deepEqual(plan.commits.map((commit) => [commit.subject, commit.verdict]), [
    ['test(checkout): acceptance of the card payment', 'ok'],
    ['docs(checkout): state the card holder\'s age', 'ok'],
  ])
})

test('an architect, with no shell, is told to commit nothing; once DESIGN is done the engine commits what it wrote in its paths, journaled with the step, and nothing stays uncommitted', async () => {
  const notes = `.copilot-tracking/skraft-plans/${SLUG}/notes.md`
  const host = scripted({}, (it) => [
    agent()(it),
    agent({ work: ({ git }) => git.change('docs/adr/adr-001-card-payment.md', ...DESIGN_DOCUMENTS, notes) })(it),
    unavailable,
  ])

  await host.start({ story: { issue: 42, title: 'Pay by card' } })

  const [design] = recorded(host, 'design')
  const written = ['docs/adr/adr-001-card-payment.md', ...DESIGN_DOCUMENTS]
  assert.deepEqual([design.outcome, design.failures, design.committed], ['done', [], { subject: `docs(${SLUG}): design ${SLUG}`, files: written }])
  assert.deepEqual(host.git.engineCommits, [{ dir: '.', paths: written, message: `docs(${SLUG}): design ${SLUG}\n\nRefs: #42` }])
  assert.deepEqual(await host.git.changedFiles('.', await host.git.head('.')), [notes])
  const prompt = host.agentRunner.dispatches[1].prompt
  assert.ok(!prompt.includes('Commit every file') && !prompt.includes('Refs: #42'), prompt)
})

test('what a blocked architect pass wrote is committed with the pass that resumes it, though that pass left most of it as it was', async () => {
  const written = ['docs/adr/adr-001-card-payment.md', ...DESIGN_DOCUMENTS]
  const host = scripted({}, (it) => [
    agent()(it),
    agent({ work: ({ git }) => git.change(...written), result: { status: 'blocked', summary: 'The product owner decides the receipt proof.' } })(it),
    agent({ work: ({ git }) => git.change(DESIGN_DOCUMENTS[1]) })(it),
    unavailable,
  ])
  await host.start({ story: { issue: 42, title: 'Pay by card' } })
  await host.decide({ answer: 'Prove it through the HTTP entry point.' })

  await host.run()

  assert.deepEqual(recorded(host, 'design').map(({ visit, outcome, failures, committed }) => [visit, outcome, failures, committed?.files]), [
    [1, 'failed', ['The product owner decides the receipt proof.'], undefined],
    [2, 'done', [], written],
  ])
  assert.deepEqual(host.git.engineCommits.map(({ paths }) => paths), [written])
  assert.deepEqual(await host.git.changedFiles('.', await host.git.head('.')), [])
})

test('the engine commits what an agent with no shell left in a neighbour repository in that repository, and nothing for a refused attempt', async () => {
  const WEB = { name: 'web', root: '../web', stack: 'react', mocking: { strategy: 'inprocess' }, paths: { src: ['src'], tests: ['src'] }, commands: { test: 'npx vitest run' } }
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' } }, '../web': { mergeBases: { main: 'up-web-0' } } } })
  const host = scripted({ components: [API, WEB], git, files: { '.skraft/pipeline.skraft.dot': BUILT_IN_WORKFLOW.replace('agent="solution-architect"', 'agent="solution-architect", writes="../web/docs"') } }, (it) => [
    agent()(it),
    agent({ work: ({ git: repos }) => repos.change('docs/architecture/context-map.md', '../web/docs/payment.md', 'src/Checkout.cs') })(it),
    agent({ work: ({ git: repos }) => repos.revert('src/Checkout.cs') })(it),
    unavailable,
  ])

  await host.start()

  assert.deepEqual(recorded(host, 'design').map((event) => [event.outcome, event.committed]), [
    ['failed', undefined],
    ['done', { subject: `docs(${SLUG}): design ${SLUG}`, files: ['docs/architecture/context-map.md', '../web/docs/payment.md'] }],
  ])
  assert.deepEqual(host.git.engineCommits.map(({ dir, paths }) => [dir, paths]), [['.', ['docs/architecture/context-map.md']], ['../web', ['docs/payment.md']]])
})

test('Git refusing the engine\'s commit of an architect\'s documents asks the human to fix the machine, with a message of its own and what Git printed, a hook\'s refusal included', async () => {
  const host = scripted({ git: new InMemoryGit({ commitFails: 'fatal: index.lock exists' }) }, (it) => [
    agent()(it),
    agent({ work: ({ git }) => git.change(...DESIGN_DOCUMENTS) })(it),
    unavailable,
  ])

  const outcome = await host.start()

  assert.deepEqual({ status: outcome.status, slug: outcome.slug, phase: outcome.phase, code: outcome.code }, { status: 'waiting', slug: SLUG, phase: 'DESIGN', code: 'environment' })
  assert.ok(outcome.reason.startsWith(waitingOnEnvironment('design', 'Git refused to commit what design wrote in .; check git status, then retry', 1, { log: `${TRACKING}/logs/commit-design.log` }).split('\nThe run so far')[0]))
  assert.match(outcome.reason, /Incidents: design signature .*1 occurrences; log .*commit-design\.log\./)
  assert.deepEqual(recorded(host, 'design'), [])
  assert.match(host.tracking.files.get(`${SLUG}/logs/commit-design.log`), /\n--- output\nfatal: index\.lock exists\nhusky - pre-commit script failed \(code 1\)\n/)
})

test('Git that cannot list what a repository holds uncommitted since the agent\'s last commit waits for a human', async () => {
  const notes = `.copilot-tracking/skraft-plans/${SLUG}/notes.md`
  const host = scripted({}, (it) => [agent({ work: ({ git }) => git.commit('docs(checkout): research notes', [notes]) })(it), unavailable])
  const listing = host.git.changedFiles.bind(host.git)
  host.git.changedFiles = async (dir, sha) => (sha === 'root-1' ? null : listing(dir, sha))

  const outcome = await host.start()

  assert.deepEqual({ status: outcome.status, slug: outcome.slug, phase: outcome.phase, code: outcome.code }, { status: 'waiting', slug: SLUG, phase: 'RESEARCH', code: 'environment' })
  assert.ok(outcome.reason.startsWith(waitingOnEnvironment('research', 'Git cannot list what changed in . since root-1').split('\nThe run so far')[0]))
})
