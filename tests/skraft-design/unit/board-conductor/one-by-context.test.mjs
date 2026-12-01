import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brief, markdown } from '../support/designed-repository.mjs'
import { conductor } from '../support/board-conductor.mjs'

/** The merged base of stories designed in bounded contexts: each brief cites a document of each of its contexts. */
const designedIn = (byIssue) => Object.fromEntries(Object.entries(byIssue).flatMap(([issue, contexts]) => {
  const documents = contexts.map((context) => `docs/architecture/contexts/${context}/tactical-design.md`)
  return [[`docs/architecture/runs/epic-7/${issue}-story.md`, markdown(brief(Number(issue), { documents }))], ...documents.map((path) => [path, '# Tactical design\n'])]
}))
const decisions = (surveyed) => surveyed.cards.map(({ issue, decision, reason }) => `#${issue} ${decision}: ${reason}`)
const STORIES = { 40: {}, 41: {}, 42: {}, 43: {}, 44: {}, 45: {} }

test('one delivery at a time in a bounded context: the card with the lower number goes first, the others in its contexts wait, a story in another context goes too', async () => {
  const { survey } = conductor({ board: { 42: ['Ready'], 43: ['Ready'], 44: ['Ready'], 45: ['Ready'] }, issues: STORIES, merged: designedIn({ 42: ['checkout'], 43: ['catalog', 'checkout'], 44: ['catalog'] }) })
  const surveyed = await survey({ dailyLaunches: '9', runningRuns: '9' })
  assert.deepEqual(decisions(surveyed), [
    '#42 deliver: its design is merged',
    '#43 wait: a delivery of #42 comes first in checkout',
    '#44 deliver: its design is merged',
    '#45 deliver: it has no design: the delivery designs it lightly',
  ])
  assert.deepEqual(surveyed.cards.map(({ contexts }) => contexts), [['checkout'], ['catalog', 'checkout'], ['catalog'], []])
})

test('a delivery on the way, on its branch or as a run still going, holds its contexts: a card in them waits', async () => {
  const merged = designedIn({ 40: ['checkout'], 41: ['catalog'], 42: ['checkout'], 43: ['catalog'] })
  const going = { 'skraft-deliver.yml': [{ created: '2026-12-01T08:00:00Z', running: true, title: 'skraft-deliver issue #41' }] }
  const surveyed = await conductor({ board: { 42: ['Ready'], 43: ['Ready'] }, issues: STORIES, merged, remote: ['deliver/issue-40'], runs: going }).survey({ dailyLaunches: '9', runningRuns: '9' })
  assert.deepEqual(decisions(surveyed), ['#42 wait: a delivery of #40 is on the way in checkout', '#43 wait: a delivery of #41 is on the way in catalog'])
  const closed = await conductor({ board: { 42: ['Ready'] }, issues: { ...STORIES, 40: { state: 'closed' } }, merged, remote: ['deliver/issue-40'] }).survey()
  assert.deepEqual(decisions(closed), ['#42 deliver: its design is merged'])
})

test('only a delivery holds a context: a design launched, or a design still going, holds none; the lowest delivery on the way is named', async () => {
  const merged = designedIn({ 39: ['checkout'], 40: ['checkout'], 41: ['checkout'], 42: ['checkout'], 43: ['checkout'] })
  const designing = { 'skraft-design.yml': [{ created: '2026-12-01T08:00:00Z', running: true, title: 'skraft-design issue #40' }] }
  const stale = { ...STORIES, 42: { body: 'Acceptance criteria (edited).' } }
  const surveyed = await conductor({ board: [{ issue: 42, statuses: ['Ready'], design: 'full' }, { issue: 43, statuses: ['Ready'], design: '' }], issues: stale, merged, runs: designing }).survey({ dailyLaunches: '9', runningRuns: '9' })
  assert.deepEqual(decisions(surveyed), ['#42 design: its Design field is full and its design is stale', '#43 deliver: its design is merged'])
  const twoOnTheWay = await conductor({ board: { 43: ['Ready'] }, issues: STORIES, merged, remote: ['deliver/issue-41', 'deliver/issue-40'] }).survey()
  assert.deepEqual(decisions(twoOnTheWay), ['#43 wait: a delivery of #40 is on the way in checkout'])
})
