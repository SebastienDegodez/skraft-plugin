import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUILT_IN_DESIGN } from '../support/in-memory-host.mjs'
import { agent } from '../support/pipeline-host.mjs'
import { ACCEPTED_ADR, ADR_TEXT, ARCHITECTURE_LINES, bound, BRIEF, briefText, CONTEXT, contextOf, LIGHT_PLAN, delivered, deliveryHost, dispatched, headerOf, InMemoryArchitectureForge, InMemoryArchitectureRepository, ISSUE_FILE, MAP, merged, MERGED_MAP, pinnedHeader, readFirst, settled, snapshots, STORY, story } from './support.mjs'

const BOUND = 'The engine bound the architecture brief merged for this story.'
const NONE = 'No architecture brief is merged for this story.'

test('a story whose brief is merged on the base branch is delivered on it: its agents read the brief and what it cites as the base branch holds them, never as the working copy does', async () => {
  const delivery = await delivered(merged(), { files: { [MAP]: '# Context map\n\nA draft nobody merged.\n' }, tracked: [BRIEF], pending: [BRIEF] })
  const { host, repository } = delivery

  assert.deepEqual([repository.snapshots, repository.unmergedAsked], [[{ base: 'main' }], []])
  assert.deepEqual(settled(host, 'architecture_mode'), [['skipped', 'BRIEF', BOUND, 'distill']])
  assert.deepEqual(bound(host), [snapshots()])
  assert.equal(await host.tracking.read('issue-42', `architecture/${BRIEF}`), briefText(headerOf()))
  assert.equal(await host.tracking.read('issue-42', `architecture/${MAP}`), MERGED_MAP)
  assert.equal(await host.tracking.read('issue-42', `architecture/${ACCEPTED_ADR}`), ADR_TEXT)
  assert.equal(await host.tracking.read('issue-42', CONTEXT), `${JSON.stringify({
    version: 1, mode: 'merged', sha: 'main-2', brief: BRIEF, documents: [BRIEF, MAP, ACCEPTED_ADR].map((source) => ({ source, snapshot: `architecture/${source}` })),
  }, null, 2)}\n`)
  assert.deepEqual(dispatched(host), ['acceptance-designer'])
  assert.deepEqual(readFirst(host.agentRunner.dispatches[0].prompt), [ISSUE_FILE, ...snapshots()])
  // The agent is told where the context is, and how to read each mode of it, before what it reads first.
  assert.ok(host.agentRunner.dispatches[0].prompt.includes(['- Attempt: 1 of 3', ...ARCHITECTURE_LINES, '- Read first:'].join('\n')), host.agentRunner.dispatches[0].prompt)

  // The run goes on from what it bound: the base branch is read once.
  repository.merged = merged({ [MAP]: '# Context map\n\nMerged since.\n' })
  await delivery.run()

  assert.deepEqual([repository.snapshots.length, bound(host).length], [1, 1])
  assert.equal(await host.tracking.read('issue-42', `architecture/${MAP}`), MERGED_MAP)
})

test('a brief that cites a document twice, as a document and as an ADR, hands it to the agents once', async () => {
  const header = headerOf({ documents: [MAP, ACCEPTED_ADR] })
  const { host } = await delivered(merged({ [BRIEF]: briefText(header) }))

  assert.deepEqual(bound(host), [snapshots()])
})

test('a brief that pins the documents it cites is delivered on while the base branch holds each as its design pinned it, whatever line ends it has there', async () => {
  const windows = MERGED_MAP.replaceAll('\n', '\r\n')
  // The ADR the brief cites is no document it pins: a person amended it since, and it is still Accepted.
  const amended = `${ADR_TEXT}\nAmended since the design.\n`
  const { host } = await delivered(merged({ [BRIEF]: briefText(pinnedHeader()), [MAP]: windows, [ACCEPTED_ADR]: amended }))

  assert.deepEqual(settled(host, 'architecture_mode'), [['skipped', 'BRIEF', BOUND, 'distill']])
  assert.deepEqual(bound(host), [snapshots()])
  assert.deepEqual([await host.tracking.read('issue-42', `architecture/${MAP}`), await host.tracking.read('issue-42', `architecture/${ACCEPTED_ADR}`)], [windows, amended])
})

test('a contract its brief pins is handed to the agents while the base branch holds it as the design left it; one changed since makes the delivery wait for a new design', async () => {
  const contract = 'api/contracts/backend-a/openapi.yaml'
  const designed = { [MAP]: MERGED_MAP, [contract]: 'openapi: 3.1.0\n' }
  const same = await delivered(merged({ [BRIEF]: briefText(pinnedHeader(designed)), [contract]: designed[contract] }))

  assert.deepEqual(bound(same.host), [snapshots([BRIEF, MAP, contract, ACCEPTED_ADR])])

  const changed = await delivered(merged({ [BRIEF]: briefText(pinnedHeader(designed)), [contract]: 'openapi: 3.1.0\npaths: {}\n' }))

  assert.deepEqual(settled(changed.host, 'architecture_mode'), [['skipped', 'WAIT', `${contract} changed on the merged base since the design; design the story again before delivery.`, 'design_wait']])
  assert.deepEqual(bound(changed.host), [])
})

test('a story no brief of the base branch names is delivered without one, which the run tells its agents', async () => {
  const others = {
    [MAP]: MERGED_MAP,
    'docs/architecture/runs/epic-40/43-refund.md': briefText(headerOf({}, story(43))),
    'docs/architecture/runs/epic-40/420-card.md': briefText(headerOf()),
    'docs/architecture/runs/epic-40/notes/42-card.md': briefText(headerOf()),
    'docs/architecture/42-card.md': briefText(headerOf()),
    'docs/architecture/runs/epic-40/42.md': briefText(headerOf()),
    'docs/architecture/runs/epic-40/42-card.txt': briefText(headerOf()),
    'docs/architecture/runs/epic-40/42-card-md': briefText(headerOf()),
    'docs/architecture/runs/epic-40/42-card.md.orig': briefText(headerOf()),
    'archive/docs/architecture/runs/epic-40/42-card.md': briefText(headerOf()),
  }
  const elsewhere = Object.keys(others).filter((path) => path !== MAP)
  const { host, repository } = await delivered(others, { config: { baseBranch: 'develop' }, tracked: elsewhere, pending: elsewhere })

  assert.deepEqual([repository.snapshots, repository.unmergedAsked], [[{ base: 'develop' }], [{ sha: 'main-2' }]])
  assert.deepEqual(settled(host, 'architecture_mode'), [['skipped', 'ABSENT', NONE, 'light_design']])
  assert.deepEqual(bound(host), [[CONTEXT, LIGHT_PLAN]])
  assert.equal(await host.tracking.read('issue-42', CONTEXT), `${JSON.stringify({ version: 1, mode: 'absent', sha: null, brief: null, documents: [] }, null, 2)}\n`)
  assert.deepEqual(dispatched(host), ['light-designer'])
  assert.deepEqual(readFirst(host.agentRunner.dispatches[0].prompt), [ISSUE_FILE, CONTEXT, LIGHT_PLAN])
})

test('a base branch Git cannot read binds nothing: a person fixes the machine, and the delivery reads it again, with a brief or without one', async () => {
  for (const [base, answer, reason, mode, next] of [[merged(), 'BRIEF', BOUND, 'merged', ['distill', 'acceptance-designer']], [{ [MAP]: MERGED_MAP }, 'ABSENT', NONE, 'absent', ['light_design', 'light-designer']]]) {
    const delivery = await delivered(base, { unread: { code: 'architecture-repository-unavailable', reason: 'The base branch could not be fetched from origin.' } })
    const { host, repository } = delivery

    const question = host.events().findLast(({ type }) => type === 'question.asked')
    assert.deepEqual([delivery.outcome.status, delivery.outcome.code, question.kind, question.step], ['waiting', 'environment', 'environment', 'architecture_mode'])
    assert.equal(question.text.split('\n')[0], 'architecture_mode cannot run on this machine: The base branch could not be fetched from origin.')
    assert.deepEqual([bound(host), dispatched(host), await host.tracking.read('issue-42', CONTEXT)], [[], [], null])

    repository.unread = null
    assert.equal((await delivery.decide({ key: question.key, answer: 'RETRY' })).ok, true)
    await delivery.run()

    assert.deepEqual(settled(host, 'architecture_mode'), [['skipped', answer, reason, next[0]]])
    assert.deepEqual([repository.snapshots.length, (await contextOf(delivery)).mode, dispatched(host)], [2, mode, [next[1]]])
  }
})

test('a design run reads no merged architecture, whatever its ejected workflow asks: it says so, and reads nothing of the base branch', async () => {
  const ejected = BUILT_IN_DESIGN.replace('start -> contracts_location', 'start -> architecture_mode\n  architecture_mode -> contracts_location')
    .replace('blocked_stories [shape=hexagon', 'architecture_mode [shape=hexagon, question="architecture-mode", phase="RESEARCH"]\n  blocked_stories [shape=hexagon')
  const design = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: merged() }), files: { '.skraft/design.skraft.dot': ejected } })
  const started = await design.design({ issue: 42 })
  assert.equal(started.status, 'ready', started.reason)
  design.host.agentRunner.behaviours.push(agent({ result: { status: 'blocked', summary: 'stop here' } })(design.host))

  const outcome = await design.run()

  const question = design.host.events().findLast(({ type }) => type === 'question.asked')
  assert.deepEqual([outcome.status, outcome.code, question?.step], ['waiting', 'environment', 'architecture_mode'], outcome.reason)
  assert.equal(question.text.split('\n')[0], 'architecture_mode cannot run on this machine: this run delivers no story; only a delivery run reads the architecture merged for its story.')
  assert.deepEqual([design.repository.snapshots, bound(design.host).flat().filter((path) => path.startsWith('architecture/'))], [[], []])
})
