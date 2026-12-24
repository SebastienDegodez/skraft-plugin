// The epic gate: an epic is designed once every open story under it carries `skraft/ready`, the
// label skraft-refine sets. The conductor reads the labels instead of a board (readyBy: labels).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { READY_LABEL as WRITTEN } from '../../../../plugins/skraft-backlog/skills/refinement-proposal/scripts/refine-marker.mjs'
import { READY_LABEL as READ } from '../../../../plugins/skraft-framework/engine/domain/architecture/epic-gate.mjs'
import { conductor, refusedFor } from './support.mjs'

const BY_LABELS = { readyBy: 'labels' }
const ISSUES = { 7: { stories: [42, 43, 44] }, 42: {}, 43: {}, 44: {} }
const DESIGN = 'skraft-design.yml'
const decisions = (surveyed) => surveyed.cards.map(({ issue, decision, reason }) => `#${issue} ${decision}: ${reason}`)

/** Epic 7 and its stories 42, 43 and 44, those given carrying the label. */
const epic = (ready, more = {}) => [{ issue: 7, parent: null, labels: ['type/epic'], blockedBy: [], ...more },
  ...[42, 43, 44].map((issue) => ({ issue, parent: 7, labels: ready.includes(issue) ? ['type/story', 'skraft/ready'] : ['type/story'], blockedBy: [] }))]

test('the label the conductor reads is the one the refinement writes', () => {
  assert.equal(READ, WRITTEN)
})

test('an epic with a story not ready yet waits, and says which one', async () => {
  const { survey, asked } = conductor({ issues: ISSUES, open: epic([42, 43]) })
  const surveyed = await survey({ ...BY_LABELS, mode: 'act' })
  assert.deepEqual(decisions(surveyed), ['#7 wait: 2 of its 3 open stories are ready, not #44'])
  assert.deepEqual(asked.launched, [])
  assert.match(surveyed.summary, /\nExamined: 4 open issues, 1 epic with a story labelled skraft\/ready, 0 complete\.\n/)
})

test('once its last story is ready, the epic would be designed, once, for the whole epic', async () => {
  const { survey, asked } = conductor({ issues: ISSUES, open: epic([42, 43, 44]) })
  const surveyed = await survey(BY_LABELS)
  assert.deepEqual(surveyed.cards.map(({ decision, launch }) => [decision, launch]), [['design', { workflow: DESIGN, input: 'epic=7' }]])
  assert.deepEqual(asked.launched, [], 'shadow launches nothing')
  assert.match(surveyed.summary, /\| #7 \| absent: [^|]* \| `gh workflow run skraft-design\.yml -f epic=7` \| open stories of #7 have no design \|/)
})

test('two last stories ready at once start one design: the survey after sees it going', async () => {
  const running = [{ created: '2026-12-01T08:59:59Z', running: true, title: 'skraft-design epic #7' }]
  const { survey, asked } = conductor({ issues: ISSUES, open: epic([42, 43, 44]), runs: { [DESIGN]: running } })
  assert.deepEqual(decisions(await survey({ ...BY_LABELS, mode: 'act' })), ['#7 wait: a run of #7 is queued or going: skraft-design epic #7'])
  assert.deepEqual(asked.launched, [])
})

test('a paused conductor launches nothing for a complete epic, and says why', async () => {
  const { survey, asked } = conductor({ issues: ISSUES, open: epic([42, 43, 44]) })
  assert.deepEqual(decisions(await survey({ ...BY_LABELS, mode: 'act', paused: 'true' })), ['#7 held: open stories of #7 have no design; held: the conductor is paused (SKRAFT_CONDUCTOR_PAUSED)'])
  assert.deepEqual(asked.launched, [])
})

test('acting, a complete epic is designed; one blocked by an open issue waits', async () => {
  const acting = conductor({ issues: ISSUES, open: epic([42, 43, 44]) })
  const surveyed = await acting.survey({ ...BY_LABELS, mode: 'act' })
  assert.deepEqual(acting.asked.launched, [[DESIGN, 'epic=7']])
  assert.match(surveyed.summary, /\nWhat the epics whose stories are all ready asked was launched; nothing was moved\.\n/)
  const blocked = conductor({ issues: ISSUES, open: epic([42, 43, 44], { blockedBy: [9] }) })
  assert.deepEqual(decisions(await blocked.survey(BY_LABELS)), ['#7 wait: it is blocked by #9, still open'])
})

test('an epic with no story ready, a closed epic and a ready issue under none ask nothing; status/ready is not the label', async () => {
  const open = [...epic([]), { issue: 50, parent: 8, labels: ['skraft/ready'], blockedBy: [] }, { issue: 51, parent: null, labels: ['skraft/ready'], blockedBy: [] },
    { issue: 9, parent: null, labels: [], blockedBy: [] }, { issue: 52, parent: 9, labels: ['status/ready'], blockedBy: [] }]
  const surveyed = await conductor({ issues: ISSUES, open }).survey(BY_LABELS)
  assert.deepEqual([surveyed.ok, surveyed.cards, surveyed.examined], [true, [], { issues: 8, epics: 0, complete: 0 }])
})

test('epics come in the order of their numbers, and only the complete ones take a launch', async () => {
  const story = (issue, parent, ready) => ({ issue, parent, labels: ready ? ['skraft/ready'] : [], blockedBy: [] })
  const top = (issue) => ({ issue, parent: null, labels: [], blockedBy: [] })
  const open = [top(30), story(31, 30, true), top(20), story(21, 20, true), story(23, 20, false), story(22, 20, false), top(10), story(11, 10, true)]
  const issues = { 10: { stories: [11] }, 11: {}, 30: { stories: [31] }, 31: {} }
  assert.deepEqual(decisions(await conductor({ issues, open }).survey({ ...BY_LABELS, dailyLaunches: '1' })), [
    '#10 design: open stories of #10 have no design',
    '#20 wait: 1 of its 3 open stories is ready, not #22, #23',
    '#30 held: open stories of #30 have no design; held: 1 launches a day at most (SKRAFT_CONDUCTOR_DAILY_LAUNCHES)',
  ])
})

test('reading the labels asks no board, reading the board no label; an unknown source is no survey', async () => {
  const byLabels = conductor({ issues: ISSUES, open: epic([42]), board: 'no board' })
  assert.equal((await byLabels.survey(BY_LABELS)).ok, true)
  assert.deepEqual([byLabels.asked.board, byLabels.asked.issues], [0, 1])
  for (const readyBy of ['', 'board', undefined]) {
    const byBoard = conductor({ open: 'no issue' })
    assert.equal((await byBoard.survey({ readyBy })).ok, true)
    assert.deepEqual([byBoard.asked.board, byBoard.asked.issues], [1, 0])
  }
  assert.deepEqual(await conductor().survey({ readyBy: 'column' }), refusedFor('invalid-request', 'SKRAFT_CONDUCTOR_READY_BY is board, labels or empty.'))
})

test('open issues that cannot be read are no survey; an epic that cannot be read fails it by name', async () => {
  assert.deepEqual(await conductor({ open: 'GitHub did not return the open issues.' }).survey(BY_LABELS), refusedFor('issues-unreadable', 'GitHub did not return the open issues.'))
  const surveyed = await conductor({ issues: ISSUES, open: epic([42, 43, 44]), fails: { issue: 'gone' } }).survey(BY_LABELS)
  assert.deepEqual([surveyed.ok, surveyed.code, surveyed.reason], [false, 'cards-unread', '1 of the 1 epics with a ready story could not be read: #7'])
})
