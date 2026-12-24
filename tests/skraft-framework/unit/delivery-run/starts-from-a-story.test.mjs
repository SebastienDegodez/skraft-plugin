import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { agent } from '../support/pipeline-host.mjs'
import { BUILT_IN_DELIVERY, InMemoryCodeHost, InMemoryGit } from '../support/in-memory-host.mjs'
import { deliveryHost, InMemoryArchitectureForge, InMemoryArchitectureRepository, readFirst, story } from './support.mjs'

/** The nodes the run started, in order. @param {any} host */
const started = (host) => host.events().filter(({ type }) => type === 'step.started').map(({ step }) => step)

const STOPS = { result: { status: 'blocked', summary: 'stop here' } }

test('a story starts a delivery run of its own, on its branch, which keeps the story as the forge gave it once, and whose first agent is the light designer of the delivery workflow when the base branch holds no brief', async () => {
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [story(42, { body: 'AC-1: the receipt is visible.\r\nAC-2: the card is charged once.' })] }) })

  const begun = await delivery.start({ issue: 42 })

  assert.deepEqual([begun.status, begun.slug, begun.code, begun.reason], ['ready', 'issue-42', null, 'issue-42 is the active delivery run'])
  assert.deepEqual(delivery.repository.branches, [{ name: 'deliver/issue-42', existing: false, base: 'main' }])
  const [opened, kept] = delivery.host.events()
  assert.deepEqual([opened.type, opened.kind, opened.story, opened.workflow], ['run.started', 'delivery', { issue: 42, title: 'Card checkout' }, 'skraft'])
  // The story as the delivery read it: a brief names the body it was designed for by this SHA-256, whatever line ends the forge gives.
  const read = createHash('sha256').update('AC-1: the receipt is visible.\nAC-2: the card is charged once.').digest('hex')
  assert.deepEqual([kept.type, kept.root.number, kept.excluded, kept.stories.map(({ number, forge, repository, bodySha256 }) => [number, forge, repository, bodySha256])],
    ['architecture.scope', 42, [], [[42, 'github', 'shop/checkout', read]]])
  assert.match(await delivery.host.tracking.read('issue-42', 'plans/2026-10-11/issue-42.md'), /AC-1: the receipt is visible\./)
  assert.equal(delivery.host.agentRunner.dispatches.length, 0)

  delivery.host.agentRunner.behaviours.push(agent(STOPS)(delivery.host))
  const outcome = await delivery.run()

  assert.deepEqual([outcome.status, outcome.code], ['waiting', 'blocked'], outcome.reason)
  assert.deepEqual(delivery.host.agentRunner.dispatches.map(({ agent: name }) => name), ['light-designer'])
  assert.deepEqual(readFirst(delivery.host.agentRunner.dispatches[0].prompt), ['plans/2026-10-11/issue-42.md', 'architecture/context.json', 'plans/light-design.json'])
  assert.deepEqual([started(delivery.host), delivery.forge.reads, delivery.host.codeHost.issuesRead], [['architecture_mode', 'light_design'], [42], []])
})

test('a working copy that ejected the delivery workflow follows its copy, whatever pipeline it ejected', async () => {
  const ejected = BUILT_IN_DELIVERY.replaceAll(/\bdistill\b/g, 'specify').replaceAll(/\barchitecture_mode\b/g, 'architecture')
  const delivery = deliveryHost({ files: { '.skraft/delivery.skraft.dot': ejected, '.skraft/pipeline.skraft.dot': 'digraph broken {' } })

  const outcome = await delivery.start({ issue: 42 })

  assert.deepEqual([outcome.status, delivery.host.events()[0].workflow], ['ready', '.skraft/delivery.skraft.dot'], outcome.reason)
  delivery.host.agentRunner.behaviours.push(agent(STOPS)(delivery.host))
  await delivery.run()
  assert.deepEqual(started(delivery.host), ['architecture', 'light_design'])
})

test('a delivery run started again goes on with the same run, and a finished one opens the next run of the story', async () => {
  const delivery = deliveryHost()
  await delivery.start({ issue: 42 })

  const again = await delivery.start({ issue: 42 })

  assert.deepEqual([again.status, again.slug], ['ready', 'issue-42'])
  assert.deepEqual(delivery.repository.branches.map(({ name, existing }) => [name, existing]), [['deliver/issue-42', false], ['deliver/issue-42', true]])
  assert.deepEqual(delivery.host.types(), ['run.started', 'architecture.scope'])

  await delivery.finish()
  const next = await delivery.start({ issue: 42 })

  assert.deepEqual([next.status, next.slug], ['ready', 'issue-42-run-2'])
  assert.deepEqual(delivery.repository.branches.at(-1), { name: 'deliver/issue-42-run-2', existing: false, base: 'main' })
})

test('a story whose design run is still open is delivered by a run of its own, and each start goes on with the run of its kind', async () => {
  const delivery = deliveryHost()
  await delivery.design({ issue: 42 })

  const started = await delivery.start({ issue: 42 })

  assert.deepEqual([started.status, started.slug], ['ready', 'issue-42-run-2'], started.reason)
  assert.deepEqual(delivery.repository.branches.at(-1), { name: 'deliver/issue-42-run-2', existing: false, base: 'main' })
  assert.deepEqual(delivery.host.tracking.journal('issue-42-run-2').map(({ type, kind }) => [type, kind]), [['run.started', 'delivery'], ['architecture.scope', undefined]])

  const designed = await delivery.design({ issue: 42 })
  const again = await delivery.start({ issue: 42 })

  assert.deepEqual([designed.slug, again.slug], ['issue-42', 'issue-42-run-2'])
  assert.deepEqual(delivery.repository.branches.slice(-2), [{ name: 'design/issue-42', existing: true, base: 'main' }, { name: 'deliver/issue-42-run-2', existing: true, base: 'main' }])
  assert.equal(delivery.host.tracking.journal('issue-42')[0].kind, 'design')
})

test('a design started while the delivery of its story is open is a run of its own too', async () => {
  const delivery = deliveryHost()
  await delivery.start({ issue: 42 })

  const designed = await delivery.design({ issue: 42 })

  assert.deepEqual([designed.status, designed.slug], ['ready', 'issue-42-run-2'], designed.reason)
  assert.deepEqual(delivery.host.types(), ['run.started', 'architecture.scope'])
})

test('what is no story to deliver starts no run and no branch: an epic or a feature, an issue the forge does not give, anything else than one positive number', async () => {
  const refusedBy = async (forge, request) => {
    const delivery = deliveryHost({ forge })
    const outcome = await delivery.start(request)
    assert.deepEqual([delivery.repository.branches, delivery.host.tracking.journal('issue-42')], [[], []])
    return [outcome.status, outcome.slug, outcome.code, outcome.reason]
  }

  assert.deepEqual(await refusedBy(new InMemoryArchitectureForge({ issues: [story(42, { story: false })] }), { issue: 42 }),
    ['refused', null, 'issue-not-a-story', 'Delivery accepts a story, not an epic or feature.'])
  assert.deepEqual(await refusedBy(new InMemoryArchitectureForge({ unreadable: true }), { issue: 42 }), ['refused', null, 'forge-unreadable', 'Issue 42 could not be read.'])
  for (const request of [{}, { issue: 0 }, { issue: -1 }, { issue: '42' }, { issue: 4.2 }]) {
    const forge = new InMemoryArchitectureForge()
    assert.deepEqual(await refusedBy(forge, request), ['refused', null, 'invalid-issue', 'Choose a positive story issue number.'])
    assert.deepEqual(forge.reads, [])
  }
})

test('a delivery leaves from the base branch skraft-config.json names, the one its pull request merges into', async () => {
  const delivery = deliveryHost({ config: { baseBranch: 'develop' }, git: new InMemoryGit({ repositories: { '.': { mergeBases: { develop: 'root-0' } } } }) })

  const started = await delivery.start({ issue: 42 })

  assert.equal(started.status, 'ready', started.reason)
  assert.deepEqual(delivery.repository.branches, [{ name: 'deliver/issue-42', existing: false, base: 'develop' }])
  assert.deepEqual(delivery.host.events()[0].base.map(({ ref }) => ref), ['develop', 'develop'])
})

test('a delivery reads its story on the forge skraft-config.json names, else on the one of the Git remote; a forge this machine does not reach, or a configuration it cannot read, starts nothing', async () => {
  const startedOn = async (options) => {
    const delivery = deliveryHost(options)
    const outcome = await delivery.start({ issue: 42 })
    return [outcome.status, outcome.code, outcome.reason, delivery.forge.reads, delivery.repository.branches.length]
  }
  const READY = ['ready', null, 'issue-42 is the active delivery run', [42], 1]

  assert.deepEqual(await startedOn({}), READY)
  assert.deepEqual(await startedOn({ on: 'azure-devops', config: { forge: 'azure-devops' } }), READY)
  assert.deepEqual(await startedOn({ config: { forge: 'azure-devops' } }),
    ['refused', 'forge-unreachable', 'skraft cannot reach the forge azure-devops yet (forge in skraft-config.json, else the host of the Git remote, chooses it). Fix it, then start the delivery again.', [], 0])
  assert.deepEqual(await startedOn({ codeHost: new InMemoryCodeHost({ unavailable: 'gh is not signed in on github.com' }) }),
    ['refused', 'forge-unreachable', 'gh is not signed in on github.com. Fix it, then start the delivery again.', [], 0])
  const unread = await startedOn({ files: { 'skraft-config.json': '{' } })
  assert.deepEqual([unread[0], unread[1], unread[3], unread[4]], ['refused', 'config-invalid', [], 0])
})

test('a branch the repository refuses starts no run, and says why', async () => {
  const delivery = deliveryHost({ repository: new InMemoryArchitectureRepository({ refuses: { code: 'working-copy-dirty', reason: 'Commit or stash the changes first.' } }) })

  const outcome = await delivery.start({ issue: 42 })

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['refused', 'working-copy-dirty', 'Commit or stash the changes first.'])
  assert.deepEqual(delivery.host.events(), [])
})
