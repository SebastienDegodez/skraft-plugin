import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUILT_IN_DELIVERY } from '../support/in-memory-host.mjs'
import { bound, BRIEF, briefText, delivered, dispatched, headerOf, ISSUE_FILE, MAP, merged, readFirst, settled, snapshots, story, waitQuestion } from './support.mjs'

/** Story 42 as its issue read when a design run wrote its brief, before someone changed its body. */
const BEFORE = story(42, { body: 'AC-1: the receipt is visible.' })
const CHANGED = `The issue changed since its brief ${BRIEF} was designed.`
const BOUND = 'The engine bound the architecture brief merged for this story.'
const REDESIGNED = 'A person asked to design the story again: its issue changed since its brief.'

/** What the delivery asks when its issue changed since its brief. @param {string} why */
const refreshOf = (why) => `Delivery of #42: ${why} KEEP delivers on the merged brief as it is; REDESIGN waits for a new design of the story.`

/** The questions the delivery asked of a kind. @param {any} host @param {string} kind */
const asked = (host, kind) => host.events().filter((event) => event.type === 'question.asked' && event.kind === kind)

/** A person answers the last question the delivery asked, and the delivery runs on. @param {any} delivery @param {string} answer */
const answered = async (delivery, answer) => {
  const question = delivery.host.events().findLast(({ type }) => type === 'question.asked')
  assert.equal((await delivery.decide({ key: question.key, answer })).ok, true)
  return delivery.run()
}

test('a brief designed before its issue changed binds nothing until a person answers; KEEP delivers on it', async () => {
  const delivery = await delivered(merged({ [BRIEF]: briefText(headerOf({}, BEFORE)) }))
  const { host, repository, outcome } = delivery

  const [question] = asked(host, 'architecture-refresh')
  assert.deepEqual(settled(host, 'architecture_mode'), [['skipped', 'CHANGED', CHANGED, 'architecture_refresh']])
  assert.deepEqual([question.text, question.options, question.step, question.visit], [refreshOf(CHANGED), ['KEEP', 'REDESIGN'], 'architecture_refresh', 1])
  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['waiting', 'architecture-refresh', `${refreshOf(CHANGED)} Answer with skraft decide ${question.key} KEEP|REDESIGN.`])
  assert.deepEqual([bound(host), dispatched(host)], [[], []])

  await answered(delivery, 'KEEP')

  assert.deepEqual(settled(host, 'architecture_refresh'), [['answered', 'KEEP', null, 'architecture_mode']])
  assert.deepEqual(settled(host, 'architecture_mode').map(([, answer, reason, next]) => [answer, reason, next]), [['CHANGED', CHANGED, 'architecture_refresh'], ['BRIEF', BOUND, 'distill']])
  assert.deepEqual([bound(host), repository.snapshots.length], [[snapshots()], 2])
  assert.deepEqual(readFirst(host.agentRunner.dispatches[0].prompt), [ISSUE_FILE, ...snapshots()])
})

test('a brief the delivery cannot rely on is told before its issue changed', async () => {
  const { host } = await delivered(merged({ [BRIEF]: briefText(headerOf({}, BEFORE)), [MAP]: null }))

  assert.deepEqual(settled(host, 'architecture_mode').map(([, answer, reason]) => [answer, reason]), [['WAIT', 'An architecture document cited by the brief is missing from the merged base.']])
  assert.deepEqual(asked(host, 'architecture-refresh'), [])
})

test('REDESIGN waits for a new design and says why; a KEEP holds for the reading of the base branch that follows it only', async () => {
  const before = merged({ [BRIEF]: briefText(headerOf({}, BEFORE)) })
  const delivery = await delivered(before)
  const { host, repository } = delivery

  // The base branch changed between the question and its answer: what the person kept is not what it holds.
  repository.merged = merged({ [BRIEF]: briefText('{') })
  const invalid = await answered(delivery, 'KEEP')

  assert.deepEqual([invalid.code, asked(host, 'architecture-wait').at(-1).text], ['architecture-wait', waitQuestion('The merged architecture brief has an invalid v1 header.')])

  repository.merged = before
  const again = await answered(delivery, 'RESUME')

  assert.deepEqual([again.code, asked(host, 'architecture-refresh').map(({ text, visit }) => [text, visit])], ['architecture-refresh', [[refreshOf(CHANGED), 1], [refreshOf(CHANGED), 2]]])

  const redesign = await answered(delivery, 'REDESIGN')

  assert.deepEqual([redesign.code, asked(host, 'architecture-wait').at(-1).text], ['architecture-wait', waitQuestion(REDESIGNED)])
  assert.deepEqual([bound(host), dispatched(host)], [[], []])

  // The story designed again on its new issue: the delivery goes on without asking.
  repository.merged = merged()
  await answered(delivery, 'RESUME')

  assert.deepEqual(settled(host, 'architecture_mode').map(([, answer]) => answer), ['CHANGED', 'WAIT', 'CHANGED', 'BRIEF'])
  assert.deepEqual(settled(host, 'architecture_refresh').map(([, answer, , next]) => [answer, next]), [['KEEP', 'architecture_mode'], ['REDESIGN', 'design_wait']])
  assert.deepEqual(bound(host), [snapshots()])
})

test('an ejected delivery that asks whether its issue changed before it read the base branch says so, and KEEP reads it', async () => {
  const ejected = BUILT_IN_DELIVERY.replace('start -> architecture_mode', 'start -> architecture_refresh').replace('question="architecture-refresh"', 'question="architecture-refresh", phase="DESIGN"')
  const delivery = await delivered(merged(), { files: { '.skraft/delivery.skraft.dot': ejected } })
  const { host, repository } = delivery

  assert.deepEqual([asked(host, 'architecture-refresh').map(({ text }) => text), repository.snapshots], [[refreshOf('The delivery read nothing of the base branch yet.')], []])

  await answered(delivery, 'KEEP')

  assert.deepEqual([settled(host, 'architecture_mode').map(([, answer]) => answer), bound(host)], [['BRIEF'], [snapshots()]])
})
