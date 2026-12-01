import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conductor, refusedFor } from '../support/board-conductor.mjs'

const ACT = { mode: 'act' }
const EPIC = { 7: { stories: [42, 43] }, 42: {}, 43: {}, 44: {}, 45: { state: 'closed' } }
const decisions = (surveyed) => surveyed.cards.map(({ issue, decision, reason }) => `#${issue} ${decision}: ${reason}`)

test('acting, the conductor launches what each card in Ready asks, in the order of their numbers, and says what it launched', async () => {
  const { survey, asked } = conductor({ board: { 45: ['Ready'], 44: ['Ready'], 7: ['Ready'] }, issues: EPIC })
  const surveyed = await survey(ACT)
  assert.deepEqual(asked.launched, [['skraft-design.yml', 'epic=7'], ['skraft-deliver.yml', 'issue=44']])
  assert.deepEqual(decisions(surveyed), ['#7 launched: open stories of #7 have no design', '#44 launched: it has no design: the delivery designs it lightly', '#45 nothing: nothing is left to do'])
  assert.deepEqual([surveyed.ok, surveyed.mode, surveyed.cards[0].launch], [true, 'act', { workflow: 'skraft-design.yml', input: 'epic=7' }])
  assert.match(surveyed.summary, /^## skraft conductor\n\nWhat the cards in Ready asked was launched; nothing was moved\.\n\n/)
  assert.match(surveyed.summary, /\n\| Card \| Design \| Did \| Why \|\n[^]*\| #7 \| absent: [^|]* \| `gh workflow run skraft-design\.yml -f epic=7` \| open stories of #7 have no design \|\n/)
})

test('in shadow, the default, nothing is launched', async () => {
  for (const request of [undefined, {}, { mode: '' }, { mode: 'shadow' }]) {
    const { survey, asked } = conductor()
    const surveyed = await survey(request)
    assert.deepEqual([surveyed.mode, surveyed.cards[0].decision, asked.launched], ['shadow', 'deliver', []], JSON.stringify(request))
    assert.match(surveyed.summary, /^## skraft conductor \(shadow\)\n\nNothing was launched or moved: this is what the conductor would do\.\n/)
  }
})

test('acting, a launch past a guard rail is held, and not launched', async () => {
  const { survey, asked } = conductor({ board: { 42: ['Ready'], 43: ['Ready'] }, issues: EPIC })
  const surveyed = await survey({ ...ACT, dailyLaunches: '1' })
  assert.deepEqual([asked.launched, surveyed.cards.map(({ decision }) => decision)], [[['skraft-deliver.yml', 'issue=42']], ['launched', 'held']])
  const paused = conductor()
  assert.deepEqual([(await paused.survey({ ...ACT, paused: 'true' })).cards[0].decision, paused.asked.launched], ['held', []])
})

test('a card whose issue a run still going names waits, in shadow as acting: a finished run, one of another issue, or a title the workflows do not give, does not', async () => {
  const running = (title, going = true) => ({ created: '2026-12-01T08:00:00Z', running: going, title })
  const { survey, asked } = conductor({ board: { 42: ['Ready'], 43: ['Ready'], 44: ['Ready'], 45: ['Ready'] }, issues: EPIC, runs: { 'skraft-deliver.yml': [running('skraft-deliver issue #42'), running('skraft-deliver issue #43', false), running('skraft-deliver issue #440'), running('retry skraft-deliver issue #44'), running('skraft-deliver issue #45')], 'skraft-design.yml': [running('skraft-design epic #7')] } })
  const surveyed = await survey({ ...ACT, runningRuns: '9', dailyLaunches: '9' })
  assert.deepEqual(decisions(surveyed), ['#42 wait: a run of #42 is queued or going: skraft-deliver issue #42', '#43 launched: it has no design: the delivery designs it lightly', '#44 launched: it has no design: the delivery designs it lightly', '#45 nothing: nothing is left to do'])
  assert.deepEqual(asked.launched.map(([, input]) => input), ['issue=43', 'issue=44'])
  const epic = await conductor({ board: { 7: ['Ready'] }, issues: EPIC, runs: { 'skraft-design.yml': [running('skraft-design epic #7')] } }).survey()
  assert.deepEqual(decisions(epic), ['#7 wait: a run of #7 is queued or going: skraft-design epic #7'])
})

test('a launch GitHub refuses fails the survey without stopping the others', async () => {
  const { survey, asked } = conductor({ board: { 7: ['Ready'], 44: ['Ready'], 45: ['Ready'] }, issues: EPIC, refused: ['epic=7'] })
  const surveyed = await survey(ACT)
  assert.deepEqual(asked.launched.length, 2)
  assert.deepEqual([surveyed.ok, surveyed.code, surveyed.reason], [false, 'launches-failed', '1 of the 2 launches failed: #7'])
  assert.deepEqual(decisions(surveyed), ['#7 launch-failed: GitHub did not start skraft-design.yml with epic=7.', '#44 launched: it has no design: the delivery designs it lightly', '#45 nothing: nothing is left to do'])
  assert.match(surveyed.summary, /\| #7 \| absent: [^|]* \| launch failed \| GitHub did not start skraft-design\.yml with epic=7\. \|/)
})

test('a mode the conductor does not know is no survey', async () => {
  const { survey, asked } = conductor()
  assert.deepEqual(await survey({ mode: 'ACT' }), refusedFor('invalid-request', 'SKRAFT_CONDUCTOR_MODE is shadow, act or empty.'))
  assert.deepEqual([asked.board, asked.launched], [0, []])
})
