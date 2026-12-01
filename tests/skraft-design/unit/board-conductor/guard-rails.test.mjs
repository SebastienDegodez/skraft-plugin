import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conductor, refusedFor, would } from '../support/board-conductor.mjs'

const DELIVER = 'skraft-deliver.yml'
const DESIGN = 'skraft-design.yml'
const STORIES = { 42: {}, 43: {}, 44: {}, 45: {} }
const run = (created, running = false) => ({ created, running })

/** What the conductor would do of each card, in a line a person reads. @param {any} surveyed */
const decisions = (surveyed) => surveyed.cards.map(({ issue, decision, reason }) => `#${issue} ${decision}: ${reason}`)

test('once the day\'s launches reach the ceiling, the cards left are held, in the order of their numbers: a card that launches nothing takes no launch', async () => {
  const { survey, asked } = conductor({
    board: { 45: ['Ready'], 44: ['Ready'], 43: ['Ready'], 42: ['Ready'] },
    issues: { ...STORIES, 42: { state: 'closed' } },
    runs: { [DELIVER]: [run('2026-12-01T08:59:59Z'), run('2026-12-01T00:00:00Z'), run('2026-11-30T23:59:59Z')], [DESIGN]: [run('2026-12-01T01:00:00Z'), run('2026-12-01T02:00:00Z')] },
  })
  const surveyed = await survey()
  assert.deepEqual(decisions(surveyed), [
    '#42 nothing: nothing is left to do',
    '#43 deliver: it has no design: the delivery designs it lightly',
    '#44 held: it has no design: the delivery designs it lightly; held: 5 launches a day at most (SKRAFT_CONDUCTOR_DAILY_LAUNCHES)',
    '#45 held: it has no design: the delivery designs it lightly; held: 5 launches a day at most (SKRAFT_CONDUCTOR_DAILY_LAUNCHES)',
  ])
  assert.deepEqual([surveyed.ok, surveyed.launched, would(surveyed, 44).launch], [true, { today: 4, running: 0 }, null])
  assert.deepEqual(asked.runs, [[DESIGN, '2026-11-30'], [DELIVER, '2026-11-30']])
  assert.match(surveyed.summary, /\nLaunches: 4 today, 5 at most a day; 0 running, 2 at most at once\.\n[^]*\| #44 \| absent: [^|]* \| held \| it has no design: the delivery designs it lightly; held: 5 launches a day at most \(SKRAFT_CONDUCTOR_DAILY_LAUNCHES\) \|/)
})

test('a run still going counts against the runs at once, whenever it started', async () => {
  const { survey } = conductor({ board: { 42: ['Ready'], 43: ['Ready'] }, issues: STORIES, runs: { [DESIGN]: [run('2026-11-30T10:00:00Z', true)], [DELIVER]: [run('2026-12-01T08:00:00Z')] } })
  const surveyed = await survey()
  assert.deepEqual(decisions(surveyed), [
    '#42 deliver: it has no design: the delivery designs it lightly',
    '#43 held: it has no design: the delivery designs it lightly; held: 2 runs at once at most (SKRAFT_CONDUCTOR_RUNNING_RUNS)',
  ])
  assert.deepEqual(surveyed.launched, { today: 1, running: 1 })
})

test('a paused conductor would launch nothing, and still says what each card waits for', async () => {
  const { survey } = conductor({ board: { 42: ['Ready'], 43: ['Ready'] }, issues: { ...STORIES, 43: { state: 'closed' } } })
  const surveyed = await survey({ paused: 'true', dailyLaunches: '', runningRuns: '' })
  assert.deepEqual(decisions(surveyed), ['#42 held: it has no design: the delivery designs it lightly; held: the conductor is paused (SKRAFT_CONDUCTOR_PAUSED)', '#43 nothing: nothing is left to do'])
  assert.deepEqual(surveyed.rails, { paused: true, dailyLaunches: 5, runningRuns: 2 })
  assert.match(surveyed.summary, /\nLaunches: 0 today, 5 at most a day; 0 running, 2 at most at once\.\nPaused: nothing would be launched \(SKRAFT_CONDUCTOR_PAUSED\)\.\n/)
})

test('the ceilings a project sets in its variables replace the defaults; an empty variable keeps its default', async () => {
  const board = { 42: ['Ready'], 43: ['Ready'], 44: ['Ready'] }
  const oneADay = await conductor({ board, issues: STORIES }).survey({ paused: 'false', dailyLaunches: '1', runningRuns: '' })
  assert.deepEqual([oneADay.rails, oneADay.cards.map(({ decision }) => decision)], [{ paused: false, dailyLaunches: 1, runningRuns: 2 }, ['deliver', 'held', 'held']])
  // Both ceilings leave one launch: the day's, which lasts longer, is the one named.
  const both = await conductor({ board, issues: STORIES, runs: { [DELIVER]: [run('2026-12-01T08:00:00Z', true)] } }).survey({ dailyLaunches: '2' })
  assert.deepEqual(decisions(both).slice(1), ['#43 held: it has no design: the delivery designs it lightly; held: 2 launches a day at most (SKRAFT_CONDUCTOR_DAILY_LAUNCHES)', '#44 held: it has no design: the delivery designs it lightly; held: 2 launches a day at most (SKRAFT_CONDUCTOR_DAILY_LAUNCHES)'])
  const threeAtOnce = await conductor({ board, issues: STORIES }).survey({ paused: '', dailyLaunches: '', runningRuns: '3' })
  assert.deepEqual([threeAtOnce.rails, threeAtOnce.cards.map(({ decision }) => decision)], [{ paused: false, dailyLaunches: 5, runningRuns: 3 }, ['deliver', 'deliver', 'deliver']])
  assert.match(threeAtOnce.summary, /\nLaunches: 0 today, 5 at most a day; 0 running, 3 at most at once\.\n/)
})

test('a variable that sets no ceiling, or is no whole number, is no survey: nothing is read, and the value is not repeated', async () => {
  const DAILY = 'SKRAFT_CONDUCTOR_DAILY_LAUNCHES is a whole number from 1 to 100, or empty for 5.'
  const RUNNING = 'SKRAFT_CONDUCTOR_RUNNING_RUNS is a whole number from 1 to 100, or empty for 2.'
  const PAUSED = 'SKRAFT_CONDUCTOR_PAUSED is true, false or empty.'
  const asked = [
    [{ dailyLaunches: '0' }, DAILY], [{ dailyLaunches: '101' }, DAILY], [{ dailyLaunches: '1.5' }, DAILY], [{ dailyLaunches: 'ten' }, DAILY], [{ dailyLaunches: ' 3' }, DAILY], [{ dailyLaunches: 3 }, DAILY],
    [{ runningRuns: '-1' }, RUNNING], [{ runningRuns: '02' }, RUNNING],
    [{ paused: 'yes' }, PAUSED], [{ paused: 'TRUE' }, PAUSED],
    [{ dailyLaunches: '5', budget: '9' }, 'the conductor reads mode, paused, dailyLaunches and runningRuns, nothing else.'],
  ]
  for (const [request, reason] of asked) {
    const { survey, asked: read } = conductor()
    assert.deepEqual(await survey(request), refusedFor('invalid-request', reason), JSON.stringify(request))
    assert.deepEqual([read.board, read.runs], [0, []])
  }
  assert.equal((await conductor().survey({ dailyLaunches: '100', runningRuns: '1' })).ok, true)
})

test('runs that cannot be read are no survey: no ceiling is guessed', async () => {
  assert.deepEqual(await conductor({ runs: 'GitHub did not return the runs of skraft-design.yml.' }).survey(), refusedFor('runs-unreadable', 'GitHub did not return the runs of skraft-design.yml.'))
})
