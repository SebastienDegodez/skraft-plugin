import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, SETTLED_PUBLISH } from '../support/pipeline-host.mjs'
import { BUILT_IN_DESIGN, InMemoryCodeHost, InMemoryGit } from '../support/in-memory-host.mjs'
import { designHost, InMemoryArchitectureForge, InMemoryArchitectureRepository, story } from './support.mjs'

const PLANS = ['plans/architecture-scope.json', 'plans/architecture-pass.json', 'plans/prior-research.md', 'plans/components.json']

/** The files of the run's tracking folder a brief tells its agent to read first. @param {string} prompt */
const readFirst = (prompt) => prompt.split('- Read first:\n')[1].split('\n- Fill each output')[0].split('\n').map((line) => line.split('/skraft-plans/issue-42/')[1])

test('a story starts a design run of its own, on its branch, whose first agent is the researcher of the design workflow, handed the story and the research an earlier run left', async () => {
  const design = designHost({ forge: new InMemoryArchitectureForge({ research: 'Previous investigation.' }) })

  const started = await design.start({ issue: 42 })

  assert.deepEqual([started.status, started.slug], ['ready', 'issue-42'], started.reason)
  assert.deepEqual(design.repository.branches, [{ name: 'design/issue-42', existing: false, base: 'main' }])
  const [opened] = design.host.events()
  assert.deepEqual([opened.type, opened.kind, opened.story, opened.workflow], ['run.started', 'design', { issue: 42, title: 'Card checkout' }, 'skraft'])
  const pass = await design.plan('plans/architecture-pass.json')
  assert.deepEqual(pass.stories.map(({ number, repository }) => [number, repository]), [[42, 'shop/checkout']])
  assert.match(pass.stories[0].bodySha256, /^[0-9a-f]{64}$/)
  assert.equal(await design.host.tracking.read('issue-42', 'plans/prior-research.md'), 'Previous investigation.')
  assert.deepEqual(await design.plan('plans/components.json'), [{ name: 'api', root: '.', stack: 'dotnet' }])
  assert.deepEqual(design.host.events().find(({ type }) => type === 'architecture.bound').artifacts, PLANS)
  assert.equal(design.host.agentRunner.dispatches.length, 0)

  design.host.agentRunner.behaviours.push(agent()(design.host), agent({ result: { status: 'blocked', summary: 'stop here' } })(design.host))
  await design.run()

  assert.deepEqual(design.host.agentRunner.dispatches.map(({ agent: name }) => name), ['solution-researcher', 'solution-architect'])
  const researched = design.host.events().find(({ type, agent: name }) => type === 'step.started' && name)
  assert.deepEqual(readFirst(design.host.agentRunner.dispatches[0].prompt), ['plans/2026-10-11/issue-42.md', ...PLANS])
  assert.deepEqual([researched.step, design.host.codeHost.issuesRead], ['research', []])
  assert.deepEqual(design.host.types().filter((type) => type === 'run.started' || type.startsWith('architecture.')), ['run.started', 'architecture.scope', 'architecture.bound'])
})

test('a working copy with no skraft-config.json is designed all the same: its architect is handed the projects the working copy holds, and the run starts on the consent its developer keeps in skraft-config.local.json', async () => {
  const design = designHost({ files: {
    'Shop.slnx': '<Solution />', 'src/Shop/Shop.csproj': '<Project />', 'web/package.json': JSON.stringify({ dependencies: { react: '19.0.0' } }), 'AGENTS.md': 'Contracts: docs/contracts/\n',
    'skraft-config.local.json': JSON.stringify({ publish: { ...SETTLED_PUBLISH, pullRequest: true } }),
  } })
  design.host.workspace.files.delete('skraft-config.json')

  const started = await design.start({ issue: 42 })

  assert.equal(started.status, 'ready', started.reason)
  assert.deepEqual(await design.plan('plans/components.json'), [{ name: 'working-copy', root: '.', stack: 'dotnet' }, { name: 'web', root: 'web', stack: 'react' }])
  design.host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'stop here' } })(design.host))
  const outcome = await design.run()
  assert.deepEqual([outcome.status, outcome.code, design.host.agentRunner.dispatches.map(({ agent: name }) => name)], ['waiting', 'blocked', ['solution-researcher']], outcome.reason)
  assert.equal(design.host.workspace.files.has('skraft-config.json'), false)
})

test('a design with no skraft-config.json and no publication consent starts no agent, and says the consent alone is owed, in the developer\'s own file', async () => {
  const design = designHost({ files: { 'skraft-config.local.json': JSON.stringify({ assign: { default: 'standard' } }) } })
  design.host.workspace.files.delete('skraft-config.json')
  await design.start({ issue: 42 })

  const outcome = await design.run()

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['refused', 'configuration-incomplete',
    'a design needs no skraft-config.json, only the publication consent: run /skraft-init to keep it in skraft-config.local.json (publish.pullRequest is unanswered)'])
  assert.equal(design.host.agentRunner.dispatches.length, 0)
  const team = designHost({ config: { publish: {} } })
  await team.start({ issue: 42 })
  assert.equal((await team.run()).reason, 'skraft is not initialised: run /skraft-init (publish.pullRequest is unanswered)', 'a team file is settled by the team')
})

test('a working copy that ejected the design workflow follows its copy, whatever pipeline it ejected', async () => {
  const ejected = BUILT_IN_DESIGN.replaceAll(/\bresearch\b/g, 'investigate')
  const design = designHost({ files: { '.skraft/design.skraft.dot': ejected, '.skraft/pipeline.skraft.dot': 'digraph broken {' } })

  const started = await design.start({ issue: 42 })

  assert.deepEqual([started.status, design.host.events()[0].workflow], ['ready', '.skraft/design.skraft.dot'], started.reason)
  design.host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'stop here' } })(design.host))
  const outcome = await design.run()
  assert.deepEqual([outcome.status, outcome.code, design.host.events().find(({ type, agent: name }) => type === 'step.started' && name).step], ['waiting', 'blocked', 'investigate'], outcome.reason)
})

test('a design run started again goes on with the same run, and a finished one opens the next run of the issue', async () => {
  const design = designHost()
  await design.start({ issue: 42 })

  const again = await design.start({ issue: 42 })

  assert.deepEqual([again.status, again.slug], ['ready', 'issue-42'])
  assert.deepEqual(design.repository.branches.map(({ name, existing }) => [name, existing]), [['design/issue-42', false], ['design/issue-42', true]])
  assert.deepEqual(design.host.types(), ['run.started', 'architecture.scope', 'architecture.bound'])

  await design.finish()
  const next = await design.start({ issue: 42 })

  assert.deepEqual([next.status, next.slug], ['ready', 'issue-42-run-2'])
  assert.deepEqual(design.repository.branches.at(-1), { name: 'design/issue-42-run-2', existing: false, base: 'main' })
})

test('an epic is designed for its open stories, in one run that keeps the closed ones it left out, without asking', async () => {
  const forge = new InMemoryArchitectureForge({ issues: [story(40, { story: false })], children: [story(42), story(43, { state: 'closed', labels: ['status/ready'] }), story(44, { body: 'AC-1: a refund\r\nis shown.' })] })
  const design = designHost({ forge, slug: 'epic-40' })

  const started = await design.start({ epic: 40 })

  assert.deepEqual([started.status, started.slug], ['ready', 'epic-40'], started.reason)
  const scope = design.host.events().find(({ type }) => type === 'architecture.scope')
  assert.deepEqual([scope.root.number, scope.stories.map(({ number }) => number), scope.excluded], [40, [42, 44], [{ issue: 43, reason: 'Issue is not open; omit it.' }]])
  assert.deepEqual((await design.plan('plans/architecture-pass.json')).stories.map(({ number }) => number), [42, 44])
  assert.equal(scope.stories[1].bodySha256, (await designHost().deps.hasher.sha256('AC-1: a refund\nis shown.')))
  assert.equal(design.host.types().includes('question.asked'), false)
  assert.deepEqual(design.repository.branches, [{ name: 'design/epic-40', existing: false, base: 'main' }])
})

test('a scope with nothing to design starts no run and no branch: a closed issue, an epic given as a story, an epic whose stories are all closed, no number or two', async () => {
  const refusedBy = async (forge, request) => {
    const design = designHost({ forge })
    const outcome = await design.start(request)
    assert.deepEqual([design.repository.branches, design.host.tracking.journal('issue-42'), design.host.tracking.journal('epic-42')], [[], [], []])
    return [outcome.status, outcome.code, outcome.reason]
  }

  assert.deepEqual(await refusedBy(new InMemoryArchitectureForge({ issues: [story(42, { state: 'closed', labels: ['status/ready'] })] }), { issue: 42 }),
    ['refused', 'issue-not-open', 'The selected issue is not open.'])
  assert.deepEqual(await refusedBy(new InMemoryArchitectureForge({ issues: [story(42, { story: false })] }), { issue: 42 }),
    ['refused', 'issue-not-a-story', 'Choose a story issue, or use the epic input to discover stories.'])
  assert.deepEqual(await refusedBy(new InMemoryArchitectureForge({ issues: [story(42, { story: false })], children: [story(43, { state: 'closed' })] }), { epic: 42 }),
    ['refused', 'no-open-story', 'No open story is available for design.'])
  assert.deepEqual(await refusedBy(new InMemoryArchitectureForge({ unreadable: true }), { issue: 42 }), ['refused', 'forge-unreadable', 'Issue 42 could not be read.'])
  for (const request of [{}, { issue: 42, epic: 42 }, { issue: 0 }, { epic: -1 }, { issue: '42' }, { issue: 4.2 }]) {
    const forge = new InMemoryArchitectureForge()
    assert.deepEqual(await refusedBy(forge, request), ['refused', 'invalid-scope', 'Choose exactly one positive issue or epic number.'])
    assert.deepEqual(forge.reads, [])
  }
})

test('a design leaves from the base branch skraft-config.json names, the one its pull request merges into', async () => {
  const design = designHost({ config: { baseBranch: 'develop' }, git: new InMemoryGit({ repositories: { '.': { mergeBases: { develop: 'root-0' } } } }) })

  const started = await design.start({ issue: 42 })

  assert.equal(started.status, 'ready', started.reason)
  assert.deepEqual(design.repository.branches, [{ name: 'design/issue-42', existing: false, base: 'develop' }])
  assert.deepEqual(design.host.events()[0].base.map(({ ref }) => ref), ['develop', 'develop'])
})

test('a design reads its stories on the forge skraft-config.json names, else on the one of the Git remote; a forge this machine does not reach, or a configuration it cannot read, starts nothing', async () => {
  const startedOn = async (options) => {
    const design = designHost(options)
    const outcome = await design.start({ issue: 42 })
    return [outcome.status, outcome.code, outcome.reason, design.forge.reads, design.repository.branches.length]
  }
  const READY = ['ready', null, 'issue-42 is the active design run', [42], 1]

  assert.deepEqual(await startedOn({}), READY)
  assert.deepEqual(await startedOn({ on: 'azure-devops', config: { forge: 'azure-devops' } }), READY)
  assert.deepEqual(await startedOn({ config: { forge: 'azure-devops' } }),
    ['refused', 'forge-unreachable', 'skraft cannot reach the forge azure-devops yet (forge in skraft-config.json, else the host of the Git remote, chooses it). Fix it, then start the design again.', [], 0])
  assert.deepEqual(await startedOn({ on: 'azure-devops' }),
    ['refused', 'forge-unreachable', 'skraft cannot reach the forge github yet (forge in skraft-config.json, else the host of the Git remote, chooses it). Fix it, then start the design again.', [], 0])
  assert.deepEqual(await startedOn({ codeHost: new InMemoryCodeHost({ unavailable: 'gh is not signed in on github.com' }) }),
    ['refused', 'forge-unreachable', 'gh is not signed in on github.com. Fix it, then start the design again.', [], 0])
  const unread = await startedOn({ files: { 'skraft-config.json': '{' } })
  assert.deepEqual([unread[0], unread[1], unread[3], unread[4]], ['refused', 'config-invalid', [], 0])
})

test('a branch the repository refuses starts no run, and says why', async () => {
  const design = designHost({ repository: new InMemoryArchitectureRepository({ refuses: { code: 'working-copy-dirty', reason: 'Commit or stash the changes first.' } }) })

  const outcome = await design.start({ issue: 42 })

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['refused', 'working-copy-dirty', 'Commit or stash the changes first.'])
  assert.deepEqual(design.host.events(), [])
})

test('a forge that does not give the research an earlier run left blocks the run it opened, which a new start goes on with once the forge answers; an issue without one says so', async () => {
  const design = designHost()
  design.forge.unread = true

  const blocked = await design.start({ issue: 42 })

  assert.deepEqual([blocked.status, blocked.slug, blocked.code], ['blocked', 'issue-42', 'research-unreadable'])
  assert.deepEqual(design.host.types(), ['run.started', 'architecture.scope'])
  design.forge.unread = false
  const started = await design.start({ issue: 42 })

  assert.deepEqual([started.status, design.host.types()], ['ready', ['run.started', 'architecture.scope', 'architecture.bound']])
  assert.equal(await design.host.tracking.read('issue-42', 'plans/prior-research.md'), 'No previous research comment.')
})
