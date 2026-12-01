import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brief, markdown } from '../support/designed-repository.mjs'
import { DESIGNED_42, conductor } from '../support/board-conductor.mjs'

const EPIC = { 7: { stories: [42, 43] }, 42: {}, 43: {} }
const card = (issue, design, statuses = ['Ready']) => ({ issue, statuses, design })
const decisions = (surveyed) => surveyed.cards.map(({ issue, decision, reason, launch }) => `#${issue} ${decision}: ${reason}${launch === null ? '' : ` -> ${launch.workflow} ${launch.input}`}`)

test('a story whose Design field is full is designed before it is delivered: no light design is paid for nothing', async () => {
  const absent = await conductor({ board: [card(42, 'full')] }).survey()
  assert.deepEqual(decisions(absent), ['#42 design: its Design field is full and it has no design -> skraft-design.yml issue=42'])
  const stale = await conductor({ board: [card(42, 'full')], issues: { 42: { body: 'Acceptance criteria (edited).' } }, merged: DESIGNED_42 }).survey()
  assert.deepEqual(decisions(stale), ['#42 design: its Design field is full and its design is stale -> skraft-design.yml issue=42'])
  const designed = await conductor({ board: [card(42, 'full')], merged: DESIGNED_42 }).survey()
  assert.deepEqual(decisions(designed), ['#42 deliver: its design is merged -> skraft-deliver.yml issue=42'])
  const left = await conductor({ board: [card(42, 'full')], remote: ['design/issue-42'], pulls: [{ number: 51, head: 'design/issue-42', state: 'merged' }] }).survey()
  assert.deepEqual(decisions(left), ['#42 blocked: a merged design run left design/issue-42 on the remote: delete that branch to design #42 again'])
})

test('an epic whose Design field is light is not designed: each of its stories is delivered from Ready with a light design', async () => {
  const surveyed = await conductor({ board: [card(7, 'light')], issues: EPIC }).survey()
  assert.deepEqual(decisions(surveyed), ['#7 nothing: its Design field is light: each open story is delivered from Ready, designed lightly'])
  const designing = await conductor({ board: [card(7, 'light')], issues: EPIC, parents: { 42: 7, 43: 7 }, remote: ['design/epic-7'], pulls: [{ number: 51, head: 'design/epic-7', state: 'open' }] }).survey()
  assert.deepEqual(decisions(designing), ['#7 wait: its design is on the way'])
})

test('a Design field that is empty, or auto, leaves the rules as they are; light on a story is a delivery, full on an epic a design', async () => {
  for (const design of ['', 'auto', 'light']) assert.deepEqual(decisions(await conductor({ board: [card(42, design)] }).survey()), ['#42 deliver: it has no design: the delivery designs it lightly -> skraft-deliver.yml issue=42'], design)
  for (const design of ['', 'auto', 'full']) assert.deepEqual(decisions(await conductor({ board: [card(7, design)], issues: EPIC }).survey()), ['#7 design: open stories of #7 have no design -> skraft-design.yml epic=7'], design)
})

test('a Design field the conductor does not know blocks the card until a person sets it, and says it in the summary', async () => {
  const surveyed = await conductor({ board: [card(42, 'Full'), card(43, 'complet')], issues: EPIC, merged: { ...DESIGNED_42, 'docs/architecture/runs/epic-7/43-pay.md': markdown(brief(43)) } }).survey()
  assert.deepEqual(decisions(surveyed), ['#42 blocked: its Design field is none of auto, full or light', '#43 blocked: its Design field is none of auto, full or light'])
  assert.match(surveyed.summary, /\| #42 \| designed: [^|]* \| blocked \| its Design field is none of auto, full or light \|/)
})

test('a card blocked by an issue still open waits until it is closed: only a card that would launch says so', async () => {
  const blocked = (issue, blockedBy, design = '') => ({ issue, statuses: ['Ready'], design, blockedBy })
  const surveyed = await conductor({ board: [blocked(42, [5, 3]), blocked(43, []), blocked(44, [5], ''), blocked(45, [5])], issues: { 42: {}, 43: {}, 44: { state: 'closed' }, 45: {} }, remote: ['deliver/issue-45'] }).survey()
  assert.deepEqual(decisions(surveyed), [
    '#42 wait: it is blocked by #3, #5, still open',
    '#43 deliver: it has no design: the delivery designs it lightly -> skraft-deliver.yml issue=43',
    '#44 nothing: nothing is left to do',
    '#45 wait: a delivery run of #45 is on deliver/issue-45',
  ])
})
