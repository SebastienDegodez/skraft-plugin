import { test } from 'node:test'
import assert from 'node:assert/strict'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { agent } from '../support/pipeline-host.mjs'
import { architect, designHost, InMemoryArchitectureRepository, PUBLISHING } from './support.mjs'

const tactical = (/** @type {string} */ context) => `docs/architecture/contexts/${context}/tactical-design.md`
const slice = (/** @type {string} */ context, /** @type {string} */ name) => `docs/architecture/contexts/${context}/event-model/${name}.md`

/** What the architect of story 42 leaves beside its brief: the contexts checkout, billing and catalog. */
const OWN = { [tactical('checkout')]: '# Checkout\n', [slice('billing', 'invoice')]: '# Invoice\n', [tactical('catalog')]: '# Catalog\n' }
/** The other open design branches of origin: two change contexts story 42's design changes, one does not. */
const OTHERS = [
  { branch: 'design/epic-7', paths: [slice('checkout', 'pay'), tactical('billing'), slice('checkout', 'refund'), 'docs/architecture/context-map.md'] },
  { branch: 'design/issue-8', paths: [tactical('shipping'), 'docs/architecture/runs/issue-8/8-ship.md'] },
  { branch: 'design/issue-9`x', paths: [tactical('billing')] },
]
const QUESTION = [
  'Other open design branches of origin change bounded contexts this design changes:',
  '- `design/epic-7`: `checkout`, `billing`',
  '- `` design/issue-9`x ``: `billing`',
  'CONTINUE publishes this design beside them; STOP ends this run, to design again once they are merged.',
].join('\n')

const asked = (host) => host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-concurrent')
const dispatched = (host) => host.agentRunner.dispatches.map(({ agent: name }) => name)
/** What the engine recorded of the node that compares the design with the others. @param {any} host */
const compared = (host) => host.events().filter((event) => event.type === 'step.recorded' && event.step === 'concurrent_designs').map(({ outcome, answer, reason, next }) => [outcome, answer, reason, next])

/**
 * The design of story 42 run until it stops, its architect leaving the given documents beside its brief.
 * @param {{ others?: ConstructorParameters<typeof InMemoryArchitectureRepository>[0]['others'], also?: Record<string, string> } & Parameters<typeof designHost>[0]} [options]
 */
const designedBeside = async ({ others = OTHERS, also = OWN, ...options } = {}) => {
  const design = designHost({ ...PUBLISHING, repository: new InMemoryArchitectureRepository({ others }), ...options })
  await design.start({ issue: 42 })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect({ also })(design.host))
  return { ...design, outcome: await design.run() }
}

test('a design that changes a bounded context another open design branch of origin changes too asks a person before its pull request; CONTINUE publishes it', async () => {
  const design = await designedBeside()
  const { host, repository, outcome: waiting } = design

  const [question] = asked(host)
  assert.deepEqual([question.text, question.options, question.step, question.visit], [QUESTION, ['CONTINUE', 'STOP'], 'concurrent_designs', 1])
  assert.deepEqual([waiting.status, waiting.code, waiting.reason], ['waiting', 'architecture-concurrent', `${QUESTION} Answer with skraft decide ${question.key} CONTINUE|STOP.`])
  // The engine compared the run's own branch with the others once every story was designed and accounted for, before anyone wrote the pull request.
  assert.deepEqual(repository.compared, [{ own: 'design/issue-42', base: 'main' }])
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect'])
  assert.deepEqual(host.codeHost.pullRequests, [])

  assert.equal((await design.decide({ key: question.key, answer: 'CONTINUE' })).ok, true)
  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(compared(host), [['answered', 'CONTINUE', null, 'pr_writer']])
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect', 'pr-writer'])
  assert.equal(host.codeHost.pullRequests.length, 1)
  // The person answered what was compared then: origin is not asked again.
  assert.equal(repository.compared.length, 1)
  assert.equal(asked(host).length, 1)
})

test('STOP ends the design before its pull request, compared with the base branch skraft-config.json names', async () => {
  const { host, repository, outcome } = await designedBeside({ config: { ...PUBLISHING.config, baseBranch: 'develop' }, git: new InMemoryGit({ repositories: { '.': { mergeBases: { develop: 'root-0' } } } }), answers: [{ answer: 'STOP' }] })

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['blocked', 'stopped', 'A person stopped the design beside the open design branches that change its bounded contexts.'])
  assert.deepEqual(repository.compared, [{ own: 'design/issue-42', base: 'develop' }])
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect'])
  assert.deepEqual(host.codeHost.pullRequests, [])
})

test('open design branches that change other bounded contexts ask no one, and a design that changes none asks origin nothing', async () => {
  const elsewhere = await designedBeside({ others: [OTHERS[1], { branch: 'design/issue-10', paths: [] }] })
  assert.equal(elsewhere.outcome.status, 'done', elsewhere.outcome.reason)
  assert.deepEqual(asked(elsewhere.host), [])
  assert.deepEqual(compared(elsewhere.host), [['skipped', 'CONTINUE', 'No other open design branch of origin changes a bounded context of this design.', 'pr_writer']])
  assert.equal(elsewhere.repository.compared.length, 1)

  // A brief, the context map and a document an earlier run left out of the layout belong to no bounded context.
  const briefs = await designedBeside({ also: { 'docs/architecture/context-map.md': '# Context map\n\n## Glossary\n\n| Term | Context | Meaning |\n| --- | --- | --- |\n| Receipt | Checkout | What is kept |\n' } })
  assert.equal(briefs.outcome.status, 'done', briefs.outcome.reason)
  assert.deepEqual(asked(briefs.host), [])
  assert.deepEqual(compared(briefs.host), [['skipped', 'CONTINUE', 'This design changes no bounded context.', 'pr_writer']])
  assert.deepEqual(briefs.repository.compared, [])
})

test('a design Git cannot compare with the others waits for a person to fix the machine, then compares again', async () => {
  const unlisted = { code: 'architecture-repository-unavailable', reason: 'The open design branches of origin could not be listed.' }
  const design = await designedBeside({ others: unlisted })
  const { host, repository } = design

  const question = host.events().findLast(({ type }) => type === 'question.asked')
  assert.deepEqual([design.outcome.status, design.outcome.code, question.kind, question.step], ['waiting', 'environment', 'environment', 'concurrent_designs'])
  assert.equal(question.text.split('\n')[0], 'concurrent_designs cannot run on this machine: The open design branches of origin could not be listed.')
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect'])

  repository.others = [OTHERS[1]]
  assert.equal((await design.decide({ key: question.key, answer: 'RETRY' })).ok, true)
  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(repository.compared.length, 2)
  assert.equal(host.codeHost.pullRequests.length, 1)
})

test('a design whose own changes Git no longer lists compares nothing and waits for a person', async () => {
  const design = designHost({ ...PUBLISHING, repository: new InMemoryArchitectureRepository({ others: OTHERS }) })
  const { host, deps, repository } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect({ also: OWN })(host))
  // Git answers until the stories of the last pass are accounted for, then no more.
  const changedFiles = deps.sourceControl.changedFiles.bind(deps.sourceControl)
  deps.sourceControl.changedFiles = async (...args) => (host.events().some(({ type }) => type === 'architecture.pass-completed') ? null : changedFiles(...args))

  const outcome = await design.run()

  const question = host.events().findLast(({ type }) => type === 'question.asked')
  assert.deepEqual([outcome.status, outcome.code, question.step], ['waiting', 'environment', 'concurrent_designs'])
  assert.match(question.text.split('\n')[0], /^concurrent_designs cannot run on this machine: Git cannot list what changed in \. since [0-9a-z-]+\.$/)
  assert.deepEqual(repository.compared, [])
})
