import { test } from 'node:test'
import assert from 'node:assert/strict'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { API, agent } from '../support/pipeline-host.mjs'
import { architect, designAttempts, designed, InMemoryArchitectureRepository, PUBLISHING } from './support.mjs'

const SLUG = 'issue-42'
const NO_COMPONENT = 'No component of this working copy carries the stories.'
const stuck = agent({ result: { status: 'blocked', summary: NO_COMPONENT } })
const unavailable = () => ({ ok: false, unavailable: true, text: '' })
/** A front end the base branch gained while the run was blocked. */
const WEB = Object.freeze({ name: 'web', root: 'web', stack: 'react', mocking: { strategy: 'inprocess' }, paths: { src: ['src'], tests: ['src'] }, commands: { lint: 'npx eslint .', mutation: 'npx stryker run' } })
/** A component the working copy names in the repository next to it. */
const NEIGHBOUR = Object.freeze({ ...WEB, name: 'mobile', root: '../mobile' })
/** A document an earlier design left outside a bounded context, which reaches the base branch while the run is blocked. */
const EARLIER = 'docs/domain/event-model/payment.md'
const REFRESH_SENTENCE = ' REFRESH takes the base branch as origin has it now, reads the components again and designs again from its first step, in this run.'
const CONFLICT = "REFRESH could not take the base branch into this run's branch: Git stopped on a conflict and undid the merge. Merge the base branch into the run's branch yourself, then answer REFRESH again. An instruction runs design again on a new pass; STOP ends the run."
/** What the environment question says of a merge Git could not finish. */
const CONFLICT_CAUSE = "REFRESH could not take the base branch into this run's branch: Git stopped on a conflict and undid the merge; merge the base branch into the run's branch yourself"
const UNDECIDED = 'No component of the base branch takes the payment yet.'
const NOT_FETCHED = { code: 'architecture-repository-unavailable', reason: 'The base branch could not be fetched from origin.' }

/** skraft-config.json as the base branch a run takes brings it. @param {any} host @param {(config: any) => object} change */
const brings = async (host, change) => host.workspace.write('skraft-config.json', JSON.stringify(change(JSON.parse(await host.workspace.read('skraft-config.json')))))
const eventsOf = (host, type) => host.events().filter((event) => event.type === type)
const labels = (host) => host.agentRunner.dispatches.map((dispatch) => dispatch.label)
/** A design of story 42 its architect blocks. @param {ConstructorParameters<typeof InMemoryArchitectureRepository>[0]} [repository] @param {object} [options] */
const blocked = (repository, options = {}) => designed([stuck], { ...PUBLISHING, ...options, files: { ...PUBLISHING.files, 'AGENTS.md': 'Contracts: docs/contracts/\n', ...options.files }, repository: new InMemoryArchitectureRepository(repository) })
/** A working copy whose stories leave from develop, with a component in the repository next to it. */
const onDevelop = () => ({
  config: { ...PUBLISHING.config, baseBranch: 'develop' }, components: [NEIGHBOUR, API],
  git: new InMemoryGit({ repositories: { '.': { mergeBases: { develop: 'root-0' } }, '../mobile': { mergeBases: { develop: 'up-mobile-0' } } } }),
})

test('a design run its architect blocks offers REFRESH, which takes the base branch again and designs again from research, in the same run', async () => {
  const design = await blocked()
  const { host } = design
  const [question] = eventsOf(host, 'question.asked')
  // The base branch brings a component, a model assignment and a document of an earlier design, in one commit.
  design.repository.brings = async () => {
    await brings(host, (config) => ({ ...config, components: [...config.components, WEB], assign: { agents: { 'solution-researcher': 'economy' } } }))
    await host.workspace.write(EARLIER, '# Payment\n')
    return host.git.commit('docs: lay the payment events out', ['skraft-config.json', EARLIER])
  }

  const decided = await design.decide({ key: 'design-1', answer: ' refresh ' })
  host.agentRunner.behaviours.push(agent()(host), architect({ also: { [EARLIER]: '# Payment\n\nA refund is an event of its own.\n' } })(host))
  const outcome = await design.run()

  assert.deepEqual([design.outcome.status, design.outcome.phase, design.outcome.code], ['waiting', 'DESIGN', 'blocked'])
  assert.ok(design.outcome.reason.endsWith(' Answer with skraft decide design-1 REFRESH|"<instruction>"|STOP.'), design.outcome.reason)
  assert.deepEqual([question.key, question.kind, question.step, question.visit, question.options], ['design-1', 'blocked', 'design', 1, ['REFRESH', 'STOP']])
  assert.ok(question.text.includes(`\n An instruction runs design again on a new pass with what is left above and the instruction; STOP ends the run.${REFRESH_SENTENCE}\nCommits: none.\n`), question.text)
  assert.deepEqual(decided, { ok: true, slug: SLUG, key: 'design-1', code: null, reason: `${SLUG}: design-1 answered REFRESH; run the pipeline again to go on` })
  assert.deepEqual(design.repository.taken, [{ own: 'design/issue-42', base: 'main', message: `chore(${SLUG}): take the base branch as it is now\n\nRefs: #42` }])
  assert.deepEqual(eventsOf(design.host, 'run.refreshed').map(({ key, from, to, base }) => [key, from, to, base.map(({ component, sha }) => [component, sha])]), [['design-1', 'root-0', 'root-1', [[null, 'root-1'], ['api', 'root-1']]]])
  assert.deepEqual(await design.plan('plans/components.json'), [{ name: 'api', root: '.', stack: 'dotnet' }, { name: 'web', root: 'web', stack: 'react' }])
  // The document the base branch brought is no document this run created: the architect changes it where it is.
  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host), [[1, 'failed', 'agent-blocked', [NO_COMPONENT]], [1, 'done', null, []]])
  assert.deepEqual(labels(design.host).slice(0, 4), [`skraft ${SLUG} · research · attempt 1`, `skraft ${SLUG} · design · attempt 1`, `skraft ${SLUG} · research · pass 2 · attempt 1`, `skraft ${SLUG} · design · pass 2 · attempt 1`])
  assert.deepEqual(design.host.agentRunner.dispatches.filter(({ agent: id }) => id === 'solution-researcher').map(({ model }) => model), ['researcher', 'economy'])
  assert.deepEqual(eventsOf(design.host, 'step.started').filter(({ step }) => step === 'research').map(({ visit, attempt, feedback, instruction, sentBy }) => [visit, attempt, feedback, instruction, sentBy]), [[1, 1, [], undefined, undefined], [2, 1, [], undefined, undefined]])
  assert.equal(eventsOf(design.host, 'run.started').length, 1)
  assert.equal(eventsOf(design.host, 'question.asked').length, 1)
})

test('a base branch Git cannot merge asks the person to merge it themselves, and their next REFRESH takes it', async () => {
  const design = await blocked({ takes: 'conflict' }, onDevelop())
  await design.decide({ answer: 'REFRESH' })

  const conflicted = await design.run()
  const again = await design.run()
  design.repository.takes = null
  await design.decide({ key: 'design-2', answer: 'REFRESH' })
  design.host.agentRunner.behaviours.push(unavailable)
  const outcome = await design.run()

  assert.deepEqual(conflicted, { status: 'waiting', slug: SLUG, phase: 'DESIGN', code: 'blocked', reason: `${CONFLICT} Answer with skraft decide design-2 REFRESH|"<instruction>"|STOP.` })
  assert.deepEqual(again, conflicted)
  assert.deepEqual(eventsOf(design.host, 'question.asked').map(({ key, kind, step, visit, options }) => [key, kind, step, visit, options]), [['design-1', 'blocked', 'design', 1, ['REFRESH', 'STOP']], ['design-2', 'blocked', 'design', 1, ['REFRESH', 'STOP']]])
  // The component of the repository next to the working copy keeps its base: only the working copy took a branch.
  assert.deepEqual(eventsOf(design.host, 'run.refreshed').map(({ key, from, to, base }) => [key, from, to, base.map(({ component, sha }) => [component, sha])]), [['design-2', 'root-0', 'main-2', [[null, 'main-2'], ['mobile', 'up-mobile-0'], ['api', 'main-2']]]])
  // The question answered REFRESH waits no more, though no step ended since.
  assert.deepEqual(await design.decide({ answer: 'STOP' }), { ok: false, slug: SLUG, key: null, code: 'no-question', reason: 'no question to answer; no question is waiting' })
  assert.deepEqual(design.repository.taken.map(({ base }) => base), ['develop', 'develop'])
  assert.deepEqual([outcome.status, outcome.phase, outcome.code], ['blocked', 'RESEARCH', 'agent-unavailable'])
  assert.deepEqual(labels(design.host).slice(2), [`skraft ${SLUG} · research · pass 2 · attempt 1`])
})

test('after a conflict, an instruction runs the blocked step again and STOP ends the run, the base branch left where it was', async () => {
  const instructed = await blocked({ takes: 'conflict' })
  await instructed.decide({ answer: 'REFRESH' })
  await instructed.run()
  await instructed.decide({ answer: 'Design it for the api component' })
  instructed.host.agentRunner.behaviours.push(unavailable)
  await instructed.run()
  const stopped = await blocked({ takes: 'conflict' })
  await stopped.decide({ answer: 'REFRESH' })
  await stopped.run()
  await stopped.decide({ answer: 'STOP' })

  const outcome = await stopped.run()

  assert.deepEqual(labels(instructed.host).slice(2), [`skraft ${SLUG} · design · pass 2 · attempt 1`])
  assert.deepEqual(eventsOf(instructed.host, 'step.started').at(-1).instruction, 'Design it for the api component')
  assert.deepEqual(eventsOf(instructed.host, 'step.started').at(-1).feedback, [NO_COMPONENT])
  assert.deepEqual(outcome, { status: 'blocked', slug: SLUG, phase: 'DESIGN', code: 'agent-blocked', reason: `solution-architect is blocked: ${NO_COMPONENT}` })
  for (const design of [instructed, stopped]) {
    assert.deepEqual(eventsOf(design.host, 'run.refreshed'), [])
    assert.equal(design.repository.taken.length, 1)
  }
})

test('a base branch origin does not give, or a configuration it brings that cannot be read, ends the call with nothing journaled; the next call takes it', async () => {
  const design = await blocked({ takes: NOT_FETCHED })
  await design.decide({ answer: 'REFRESH' })
  const before = design.host.events().length

  const unfetched = await design.run()
  design.repository.takes = null
  const valid = await design.host.workspace.read('skraft-config.json')
  const merged = design.repository.brings
  design.repository.brings = async () => { await design.host.workspace.write('skraft-config.json', '{'); return merged() }
  const unread = await design.run()
  const journaled = design.host.events().length
  design.repository.brings = merged
  await design.host.workspace.write('skraft-config.json', valid)
  design.host.agentRunner.behaviours.push(unavailable)
  const outcome = await design.run()

  assert.deepEqual(unfetched, { status: 'blocked', slug: SLUG, phase: 'DESIGN', ...NOT_FETCHED })
  assert.deepEqual(unread, { status: 'blocked', slug: SLUG, phase: 'DESIGN', code: 'config-invalid', reason: 'skraft-config.json is invalid: skraft-config.json is not JSON' })
  assert.equal(journaled, before)
  assert.deepEqual(eventsOf(design.host, 'run.refreshed').map(({ key }) => key), ['design-1'])
  assert.deepEqual([outcome.status, outcome.phase, outcome.code], ['blocked', 'RESEARCH', 'agent-unavailable'])
  assert.equal((await design.plan('plans/components.json')).length, 1)
})

test('the stories an architect cannot design wait for the base branch too: REFRESH ends the step of their question, takes the base branch and designs again; a conflict is the machine\'s to fix before RETRY', async () => {
  const design = await designed([architect({ blocked: { 42: UNDECIDED } })], { ...PUBLISHING, repository: new InMemoryArchitectureRepository({ takes: 'conflict' }) })
  const { host } = design
  const [question] = eventsOf(host, 'question.asked')
  await design.decide({ answer: 'REFRESH' })

  const conflicted = await design.run()
  const machine = eventsOf(host, 'question.asked').at(-1)
  design.repository.takes = NOT_FETCHED
  await design.decide({ key: machine.key, answer: 'RETRY' })
  const before = host.events().length
  const unfetched = await design.run()
  const journaled = host.events().length
  design.repository.takes = null
  design.repository.brings = async () => { await host.workspace.write(EARLIER, '# Payment\n'); return host.git.commit('docs: lay the payment events out', [EARLIER]) }
  // What the run shows of the question's step while the new pass researches.
  const shown = []
  const linesOf = async (file) => (await host.tracking.read(SLUG, file)).split('\n').filter((line) => /^(- \[.\] blocked_stories —|\| (design|blocked_stories) \| DESIGN)/.test(line))
  const researcher = async () => { shown.push(...await linesOf('WORKFLOW.md'), ...await linesOf('run-report.md')); return agent()(host)() }
  host.agentRunner.behaviours.push(researcher, architect()(host))
  const outcome = await design.run()

  assert.deepEqual([question.key, question.kind, question.step, question.visit, question.options], ['blocked_stories-1', 'architecture-blocked', 'blocked_stories', 1, ['CONTINUE', 'REFRESH', 'STOP']])
  assert.ok(question.text.endsWith(`STOP ends this run.${REFRESH_SENTENCE}`), question.text)
  assert.deepEqual([conflicted.status, conflicted.phase, conflicted.code], ['waiting', 'DESIGN', 'environment'])
  assert.deepEqual([machine.key, machine.kind, machine.step, machine.visit, machine.text.split('\n')[0]], ['blocked_stories-2', 'environment', 'blocked_stories', 1, `blocked_stories cannot run on this machine: ${CONFLICT_CAUSE}.`])
  assert.deepEqual(unfetched, { status: 'blocked', slug: SLUG, phase: 'DESIGN', ...NOT_FETCHED })
  assert.equal(journaled, before)
  assert.equal(outcome.status, 'done', outcome.reason)
  // The run starts over in one journal line, which ends the step of the question too: the architect of the new pass lists no story, and no one is asked again.
  const story = host.events().filter(({ type, step }) => type === 'run.refreshed' || (type === 'step.recorded' && step === 'blocked_stories'))
  assert.deepEqual(story.map(({ type, key, visit, outcome: ended, answer, next }) => (type === 'run.refreshed' ? [type, key] : [visit, ended, answer, next])), [['run.refreshed', 'blocked_stories-1'], [2, 'skipped', 'CONTINUE', 'open_questions']])
  assert.equal(eventsOf(host, 'question.asked').length, 2)
  assert.deepEqual(shown, ['- [ ] blocked_stories — architecture-blocked', '| design | DESIGN | 1 | 1 | 0 | 0 s | - | done |', '| blocked_stories | DESIGN | 1 | 1 | 0 | 0 s | - | refreshed |'])
  assert.deepEqual(eventsOf(host, 'architecture.excluded'), [])
  assert.deepEqual(designAttempts(host), [[1, 'done', null, []], [1, 'done', null, []]])
  assert.deepEqual(labels(host).slice(2, 4), [`skraft ${SLUG} · research · pass 2 · attempt 1`, `skraft ${SLUG} · design · pass 2 · attempt 1`])
  assert.equal(design.repository.taken.length, 3)
})
