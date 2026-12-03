import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUILT_IN_DELIVERY } from '../support/in-memory-host.mjs'
import { ACCEPTED_ADR, ADR_TEXT, bound, BRIEF, briefText, CONTEXT, contextOf, delivered, dispatched, headerOf, ISSUE_FILE, MAP, merged, MERGED_MAP, pinnedHeader, readFirst, settled, snapshots } from './support.mjs'

const INVALID = 'The merged architecture brief has an invalid v1 header.'
const FOREIGN = 'The architecture brief belongs to another issue, repository or forge.'
const MISSING = 'An architecture document cited by the brief is missing from the merged base.'
const NOT_ACCEPTED = `ADR ${ACCEPTED_ADR} is not Accepted on the merged base; refresh and merge the architecture before delivery.`
const UNMERGED = 'An architecture brief of this story is not merged in the base branch yet.'
const changed = (/** @type {string} */ path) => `${path} changed on the merged base since the design; design the story again before delivery.`
const NONE_YET = 'No architecture brief is merged for this story.'

/** What the delivery asks while it waits. @param {string} why */
const questionOf = (why) => `Delivery of #42 waits for a design: ${why} Design the story and merge its pull request, start the delivery again on its branch deliver/issue-42, then answer RESUME: `
  + 'the delivery reads the base branch again. CONTINUE delivers without a design; STOP ends the delivery.'

/** The questions the delivery asked while it waited for a design. @param {any} host */
const asked = (host) => host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-wait')

/** A person answers the last question the delivery waits on, and the delivery runs on. @param {any} delivery @param {string} answer */
const answered = async (delivery, answer) => {
  const question = asked(delivery.host).at(-1)
  assert.ok(question, 'the delivery asked no one while it had no brief to rely on')
  assert.equal((await delivery.decide({ key: question.key, answer })).ok, true)
  return delivery.run()
}

test('a brief of the base branch a delivery cannot rely on binds nothing: the delivery waits for a design, and says why', async () => {
  const unreliable = /** @type {Array<[Record<string, string>, string]>} */ ([
    [merged({ 'docs/architecture/stories/42-checkout.md': briefText(headerOf()) }), 'Several merged architecture briefs name this story.'],
    [merged({ [BRIEF]: briefText('{') }), INVALID],
    [merged({ [BRIEF]: briefText(headerOf({ version: 3 })) }), INVALID],
    [merged({ [BRIEF]: briefText(headerOf({ issue: 43 })) }), FOREIGN],
    [merged({ [BRIEF]: briefText(headerOf({ repository: 'shop/refunds' })) }), FOREIGN],
    [merged({ [BRIEF]: briefText(headerOf({ forge: 'azure-devops' })) }), FOREIGN],
    [merged({ [MAP]: null }), MISSING],
    [merged({ [ACCEPTED_ADR]: null }), MISSING],
    [merged({ [ACCEPTED_ADR]: ADR_TEXT.replace('Accepted', 'Proposed') }), NOT_ACCEPTED],
    // A document changed on the base branch since the design pinned it; one missing, or an ADR no longer Accepted, is told as such first.
    [merged({ [BRIEF]: briefText(pinnedHeader()), [MAP]: `${MERGED_MAP}Checkout owns refunds too.\n` }), changed(MAP)],
    [merged({ [BRIEF]: briefText(pinnedHeader({ [MAP]: MERGED_MAP, [ACCEPTED_ADR]: ADR_TEXT })), [ACCEPTED_ADR]: `${ADR_TEXT}\nAmended since the design.\n` }), changed(ACCEPTED_ADR)],
    [merged({ [BRIEF]: briefText(pinnedHeader({ [MAP]: MERGED_MAP, [ACCEPTED_ADR]: ADR_TEXT })), [ACCEPTED_ADR]: ADR_TEXT.replace('Accepted', 'Proposed') }), NOT_ACCEPTED],
    [merged({ [BRIEF]: briefText(pinnedHeader()), [MAP]: null }), MISSING],
  ])
  for (const [base, why] of unreliable) {
    const { host, outcome } = await delivered(base)

    const [question] = asked(host)
    assert.deepEqual(settled(host, 'architecture_mode'), [['skipped', 'WAIT', why, 'design_wait']])
    assert.deepEqual([question.text, question.options, question.step, question.visit], [questionOf(why), ['RESUME', 'CONTINUE', 'STOP'], 'design_wait', 1])
    assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['waiting', 'architecture-wait', `${questionOf(why)} Answer with skraft decide ${question.key} RESUME|CONTINUE|STOP.`])
    assert.deepEqual([bound(host), dispatched(host), await host.tracking.read('issue-42', CONTEXT)], [[], [], null])
  }
})

test('a brief of the story no one merged yet, in the working copy or on a design branch, binds nothing: the delivery waits for its pull request', async () => {
  const older = 'docs/architecture/stories/42-checkout.md'
  for (const [open, asked] of /** @type {Array<[object, object[]]>} */ ([[{ tracked: ['README.md', BRIEF] }, []], [{ pending: ['src/pay.mjs', older] }, [{ sha: 'main-2' }]]])) {
    const delivery = await delivered({ [MAP]: MERGED_MAP }, open)
    const { host, repository, outcome } = delivery

    assert.deepEqual(settled(host, 'architecture_mode'), [['skipped', 'WAIT', UNMERGED, 'design_wait']])
    assert.deepEqual([outcome.status, outcome.code, repository.unmergedAsked], ['waiting', 'architecture-wait', asked])
    assert.deepEqual([bound(host), dispatched(host)], [[], []])

    // Its pull request merged, the base branch holds the brief: the delivery asks nothing more of the design branches.
    repository.merged = merged()
    await answered(delivery, 'RESUME')

    assert.deepEqual([settled(host, 'architecture_mode').map(([, answer]) => answer), bound(host), repository.unmergedAsked], [['WAIT', 'BRIEF'], [snapshots()], asked])
  }
})

test('a working copy or design branches Git cannot list bind nothing: a person fixes the machine, and the delivery reads them again', async () => {
  const unlisted = { code: 'architecture-repository-unavailable', reason: 'The open design branches of origin could not be listed.' }
  const cases = /** @type {Array<[object, string]>} */ ([
    [{ tracked: null }, 'The working copy could not be searched for an architecture brief no one merged.'],
    [{ pending: unlisted }, unlisted.reason],
  ])
  for (const [broken, why] of cases) {
    const delivery = await delivered({ [MAP]: MERGED_MAP }, broken)
    const { host, repository, outcome } = delivery

    const question = host.events().findLast(({ type }) => type === 'question.asked')
    assert.deepEqual([outcome.status, outcome.code, question?.step], ['waiting', 'environment', 'architecture_mode'], outcome.reason)
    assert.equal(question.text.split('\n')[0], `architecture_mode cannot run on this machine: ${why}`)
    assert.deepEqual([bound(host), dispatched(host)], [[], []])

    host.git.repositories.get('').tracked = []
    repository.pending = []
    assert.equal((await delivery.decide({ key: question.key, answer: 'RETRY' })).ok, true)
    await delivery.run()

    assert.deepEqual([settled(host, 'architecture_mode').map(([, answer]) => answer), (await contextOf(delivery)).mode], [['ABSENT'], 'absent'])
  }
})

test('RESUME reads the base branch again: the delivery goes on with the brief merged since, and waits again without one it can rely on', async () => {
  const delivery = await delivered(merged({ [MAP]: null }))
  const { host, repository } = delivery

  const still = await answered(delivery, 'RESUME')

  assert.deepEqual([still.status, still.code, repository.snapshots.length], ['waiting', 'architecture-wait', 2])
  assert.deepEqual(asked(host).map(({ text, visit }) => [text, visit]), [[questionOf(MISSING), 1], [questionOf(MISSING), 2]])

  // The design a person merged since left the story without a brief: the delivery does not go on without one unasked.
  repository.merged = merged({ [BRIEF]: null })
  const none = await answered(delivery, 'RESUME')

  assert.deepEqual([none.status, none.code, asked(host).at(-1).text], ['waiting', 'architecture-wait', questionOf(NONE_YET)])
  assert.deepEqual([bound(host), dispatched(host)], [[], []])

  repository.merged = merged()
  await answered(delivery, 'RESUME')

  assert.deepEqual(settled(host, 'architecture_mode').map(([, answer, , next]) => [answer, next]), [['WAIT', 'design_wait'], ['WAIT', 'design_wait'], ['WAIT', 'design_wait'], ['BRIEF', 'distill']])
  assert.deepEqual(settled(host, 'design_wait').map(([outcome, answer, , next]) => [outcome, answer, next]), Array(3).fill(['answered', 'RESUME', 'architecture_mode']))
  assert.deepEqual([bound(host), (await contextOf(delivery)).mode, repository.snapshots.length], [[snapshots()], 'merged', 4])
  assert.deepEqual(readFirst(host.agentRunner.dispatches[0].prompt), [ISSUE_FILE, ...snapshots()])
})

test('an ejected delivery that waits before it read the base branch says so, and RESUME reads it', async () => {
  const ejected = BUILT_IN_DELIVERY.replace('start -> architecture_mode', 'start -> design_wait').replace('question="architecture-wait"', 'question="architecture-wait", phase="DESIGN"')
  const delivery = await delivered(merged(), { files: { '.skraft/delivery.skraft.dot': ejected } })
  const { host, repository } = delivery

  assert.deepEqual([asked(host).map(({ text }) => text), repository.snapshots], [[questionOf('The delivery read nothing of the base branch yet.')], []])

  await answered(delivery, 'RESUME')

  assert.deepEqual([settled(host, 'architecture_mode').map(([, answer]) => answer), bound(host)], [['BRIEF'], [snapshots()]])
})

test('CONTINUE delivers the story without a design, which the run tells its agents', async () => {
  const delivery = await delivered(merged({ [BRIEF]: briefText('{') }))
  const { host, repository } = delivery

  await answered(delivery, 'CONTINUE')

  assert.deepEqual(settled(host, 'design_wait'), [['answered', 'CONTINUE', null, 'distill']])
  assert.deepEqual([bound(host), repository.snapshots.length], [[[CONTEXT]], 1])
  assert.deepEqual(await contextOf(delivery), { version: 1, mode: 'absent', sha: null, brief: null, documents: [] })
  assert.deepEqual(readFirst(host.agentRunner.dispatches[0].prompt), [ISSUE_FILE, CONTEXT])
})

test('STOP ends the delivery while it waits for a design', async () => {
  const delivery = await delivered(merged({ [BRIEF]: briefText('{') }))

  const outcome = await answered(delivery, 'STOP')

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['blocked', 'stopped', 'A person stopped the delivery while it waited for a design.'])
  assert.deepEqual([bound(delivery.host), dispatched(delivery.host)], [[], []])
})
