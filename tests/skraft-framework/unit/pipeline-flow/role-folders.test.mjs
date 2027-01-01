import { test } from 'node:test'
import assert from 'node:assert/strict'
import { InMemoryGit, ScriptedMachine } from '../support/in-memory-host.mjs'
import { agent, API, DOCS_FOLDERS, nominal, REFS_42, scripted, SLUG } from '../support/pipeline-host.mjs'
import { UNLISTABLE_ADRS, waitingOnEnvironment } from '../support/decisions.mjs'
import { ACCEPTED_ADR, architect, designHost, InMemoryArchitectureForge, InMemoryArchitectureRepository, PUBLISHING } from '../design-run/support.mjs'
import { deliveryHost, lightDesigner, MAP, STORY } from '../delivery-run/support.mjs'

// On a repository with no docs folders, the agent's tools may only create files in existing
// folders, so the engine creates the folders of the agent's role before dispatching it.

/** A host on a repository that has none of the docs folders the plugin's agents write in. */
/** The paths of each commit the engine made to create a role's folders, its own commits for an agent with no shell left out. */
const folderCommits = (host) => host.git.engineCommits.filter(({ message }) => message.startsWith('chore: create the folders ')).map(({ paths }) => paths)

const withoutDocsFolders = (options, script) => {
  const host = scripted(options, script)
  for (const path of Object.keys(DOCS_FOLDERS)) host.workspace.files.delete(path)
  return host
}

test('the engine creates the docs folders of a role that the repository does not have yet, each with an empty .gitkeep it commits alone before the agent starts, and leaves existing ones alone; the designer, whose scenarios sit beside their tests, asks for none', async () => {
  const host = withoutDocsFolders({ components: [API] }, (it) => nominal(it, REFS_42))

  const outcome = await host.start({ story: { issue: 42, title: 'Pay by card' } })

  assert.equal(outcome.status, 'done')
  const kept = [...host.workspace.files.keys()].filter((path) => path.endsWith('/.gitkeep')).sort()
  assert.deepEqual(kept, ['docs/adr/.gitkeep', 'docs/domain/event-model/.gitkeep'])
  assert.equal(host.workspace.files.get('docs/adr/.gitkeep'), '')
  assert.equal(host.workspace.files.get('docs/architecture/context-map.md'), '# Context map\n')
  assert.deepEqual(host.git.engineCommits, [
    { dir: '.', paths: ['docs/adr/.gitkeep', 'docs/domain/event-model/.gitkeep'], message: 'chore: create the folders solution-architect writes in\n\nRefs: #42' },
    { dir: '.', paths: ['docs/adr/adr-001-card-payment.md'], message: `docs(${SLUG}): design ${SLUG}\n\nRefs: #42` },
  ])
  const started = host.events().filter((event) => event.type === 'step.started' && event.agent !== undefined)
  assert.deepEqual(started.map(({ step, heads }) => [step, heads]), [
    ['research', [{ repository: '.', sha: 'root-0', dirty: [] }]],
    ['design', [{ repository: '.', sha: 'root-1', dirty: [] }]],
    ['distill', [{ repository: '.', sha: 'root-2', dirty: [] }]],
    ['deliver', [{ repository: '.', sha: 'root-3', dirty: [] }]],
    ['pr_writer', [{ repository: '.', sha: 'root-4', dirty: [] }]],
  ])
})

test('a folder of the role the machine cannot list gets no .gitkeep: the run asks a human to fix it once it needs that folder', async () => {
  const host = withoutDocsFolders({}, nominal)
  host.workspace.unlistable.set('docs/adr', 'EACCES: permission denied')

  const outcome = await host.start()

  assert.deepEqual({ status: outcome.status, slug: outcome.slug, phase: outcome.phase, code: outcome.code }, { status: 'waiting', slug: SLUG, phase: 'DESIGN', code: 'environment' })
  assert.ok(outcome.reason.startsWith(waitingOnEnvironment('adr', UNLISTABLE_ADRS).split('\nThe run so far')[0]))
  assert.equal(host.workspace.files.has('docs/adr/.gitkeep'), false)
  assert.deepEqual(folderCommits(host), [['docs/domain/event-model/.gitkeep']])
})

/** The docs folders and files of a working copy that has every folder the agents write in, so that the engine creates none. */
const EVERY_FOLDER = { ...DOCS_FOLDERS, [MAP]: '# Context map\n', 'docs/architecture/runs/issue-42/.gitkeep': '' }

/**
 * The design of story 42, on a working copy that holds the given docs files and no other, its architect proposing no ADR.
 * @param {Record<string, string>} docs
 */
const designedOn = async (docs) => {
  const design = designHost({ config: PUBLISHING.config, files: docs })
  for (const path of [...Object.keys(DOCS_FOLDERS), MAP, ACCEPTED_ADR]) if (!(path in docs)) design.host.workspace.files.delete(path)
  await design.start({ issue: 42 })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect({ adrs: [] })(design.host))
  return { ...design, outcome: await design.run() }
}

/**
 * The delivery of story 42 with no brief merged, on a working copy that holds the given docs files and no other: its light designer writes the brief, then the run stops.
 * @param {Record<string, string>} docs
 */
const deliveredOn = async (docs) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0', develop: 'root-0' }, tracked: [] } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: { [MAP]: '# Context map\n' } }), git, files: docs })
  for (const path of [...Object.keys(DOCS_FOLDERS), MAP]) if (!(path in docs)) delivery.host.workspace.files.delete(path)
  await delivery.start({ issue: 42 })
  delivery.host.agentRunner.behaviours.push(lightDesigner()(delivery.host), agent({ result: { status: 'blocked', summary: 'stop here' } })(delivery.host))
  return { ...delivery, outcome: await delivery.run() }
}

test('a design run creates the folders its architect writes in before the architect starts, and none the working copy already has; the architect, who has a shell, creates the folder of the run\'s briefs', async () => {
  // The test architect cites the context map without writing it: the working copy holds it, and no folder of docs/ but its own.
  const fresh = await designedOn({ [MAP]: '# Context map\n' })

  assert.equal(fresh.outcome.status, 'done', fresh.outcome.reason)
  assert.deepEqual(folderCommits(fresh.host), [['docs/adr/.gitkeep', 'docs/domain/event-model/.gitkeep', 'docs/contracts/.gitkeep']])

  const established = await designedOn(EVERY_FOLDER)

  assert.equal(established.outcome.status, 'done', established.outcome.reason)
  assert.deepEqual(folderCommits(established.host), [])
})

test('a delivery creates the folder of the light brief and the ADR folder before its light designer starts, and none the working copy already has', async () => {
  const fresh = await deliveredOn({ [MAP]: '# Context map\n' })

  assert.deepEqual(fresh.host.agentRunner.dispatches.map(({ agent: name }) => name), ['light-designer', 'acceptance-designer'], fresh.outcome.reason)
  assert.deepEqual(folderCommits(fresh.host), [['docs/adr/.gitkeep', 'docs/architecture/runs/issue-42/.gitkeep']])

  const established = await deliveredOn(EVERY_FOLDER)

  assert.deepEqual(established.host.agentRunner.dispatches.map(({ agent: name }) => name), ['light-designer', 'acceptance-designer'], established.outcome.reason)
  assert.deepEqual(folderCommits(established.host), [])
})
