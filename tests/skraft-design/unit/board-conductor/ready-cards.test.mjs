import { test } from 'node:test'
import assert from 'node:assert/strict'
import { brief, markdown, repository } from '../support/designed-repository.mjs'
import { createConductor } from '../../../../plugins/skraft-design/engine/application/architecture/conduct.mjs'

const BRIEF_42 = 'docs/architecture/runs/epic-7/42-check-out.md'
const DESIGNED_42 = { [BRIEF_42]: markdown(brief(42)) }
const OPEN_PULL = { number: 51, head: 'design/epic-7', state: 'open' }
const MERGED_PULL = { number: 51, head: 'design/epic-7', state: 'merged' }

/**
 * A board over a repository (see designed-repository.mjs). board: each open issue's columns, by
 * number, an issue on no board having none and a card in no column an empty one; or the cards as the forge lists them; or a text, the
 * reason it cannot be read.
 */
const conductor = ({ board = { 42: ['Ready'] }, ...given } = {}) => {
  const { deps, codeHost, read } = repository(given)
  const asked = { board: 0 }
  const cards = async () => {
    asked.board += 1
    if (typeof board === 'string') return { ok: false, reason: board }
    return { ok: true, cards: Array.isArray(board) ? board : Object.entries(board).map(([issue, statuses]) => ({ issue: Number(issue), statuses })) }
  }
  return { codeHost, read, asked, survey: () => createConductor({ ...deps, board: { cards } }).survey() }
}

/** What the conductor would do of one card. @param {any} surveyed @param {number} issue */
/** A survey that could not be made: the job's summary says why. */
const refusedFor = (code, reason) => ({ ok: false, code, reason, summary: `## skraft conductor (shadow)\n\nNothing was surveyed: ${reason}\n` })

const would = (surveyed, issue) => {
  const { state, decision, reason, launch } = surveyed.cards.find((card) => card.issue === issue)
  return { state, decision, reason, launch }
}

test('only the cards in Ready are surveyed: a designed story would be delivered, and the summary says what was examined', async () => {
  const { survey, read } = conductor({ board: { 42: ['Ready'], 43: [''], 44: [], 45: ['In review', 'Done'] }, issues: { 42: {}, 43: {}, 44: {}, 45: {} }, merged: DESIGNED_42 })
  const surveyed = await survey()
  assert.deepEqual({ ...surveyed, summary: null }, { ok: true, examined: { issues: 4, onBoard: 3, ready: 1 }, summary: null, cards: [{ issue: 42, state: 'designed', design: `${BRIEF_42} is merged and reads #42 as it is now`,
    decision: 'deliver', reason: 'its design is merged', launch: { workflow: 'skraft-deliver.yml', input: 'issue=42' } }] })
  assert.deepEqual(read.issues, [42])
  assert.equal(surveyed.summary, [
    '## skraft conductor (shadow)',
    '',
    'Nothing was launched or moved: this is what the conductor would do.',
    '',
    'Examined: 4 open issues, 3 on a board, 1 in Ready.',
    '',
    '| Card | Design | Would | Why |',
    '| --- | --- | --- | --- |',
    `| #42 | designed: ${BRIEF_42} is merged and reads #42 as it is now | \`gh workflow run skraft-deliver.yml -f issue=42\` | its design is merged |`,
    '',
  ].join('\n'))
})

test('a card in Ready on one board of several is in Ready, each card surveyed in the order of its number', async () => {
  const { survey } = conductor({ board: [{ issue: 43, statuses: ['Backlog', 'Ready'] }, { issue: 42, statuses: ['Ready'] }], issues: { 42: {}, 43: {} } })
  assert.deepEqual((await survey()).cards.map(({ issue }) => issue), [42, 43])
})

test('a story in Ready with no design, or a stale one, would be delivered: the delivery designs it lightly, or asks', async () => {
  const absent = conductor()
  assert.deepEqual(would(await absent.survey(), 42), { state: 'absent', decision: 'deliver', reason: 'it has no design: the delivery designs it lightly', launch: { workflow: 'skraft-deliver.yml', input: 'issue=42' } })
  const stale = conductor({ issues: { 42: { body: 'Acceptance criteria (edited).' } }, merged: DESIGNED_42 })
  assert.deepEqual(would(await stale.survey(), 42), { state: 'stale', decision: 'deliver', reason: 'its design is stale: the delivery asks before it relies on it', launch: { workflow: 'skraft-deliver.yml', input: 'issue=42' } })
})

test('a story in Ready waits while its design, or its delivery, is on the way', async () => {
  const designing = conductor({ remote: ['design/epic-7'], parents: { 42: 7 }, pulls: [OPEN_PULL] })
  assert.deepEqual(would(await designing.survey(), 42), { state: 'in-progress', decision: 'wait', reason: 'its design is on the way', launch: null })
  const delivering = conductor({ merged: DESIGNED_42, remote: ['deliver/issue-42-run-2', 'deliver/issue-42', 'deliver/issue-421', 'deliver/issue-4-run-3'] })
  assert.deepEqual(would(await delivering.survey(), 42), { state: 'designed', decision: 'wait', reason: 'a delivery run of #42 is on deliver/issue-42-run-2', launch: null })
})

test('nothing is left to do of a closed card', async () => {
  const { survey } = conductor({ issues: { 42: { state: 'closed' } }, remote: ['deliver/issue-42'] })
  const surveyed = await survey()
  assert.deepEqual(would(surveyed, 42), { state: 'delivered', decision: 'nothing', reason: 'nothing is left to do', launch: null })
  assert.match(surveyed.summary, /Examined: 1 open issue, 1 on a board, 1 in Ready\.\n\n[^]*\| #42 \| delivered: #42 is closed \| nothing \| nothing is left to do \|\n$/)
})

const EPIC = { 7: { stories: [42, 43] }, 42: {}, 43: {} }

test('an epic in Ready would be designed while one of its open stories has no design or a stale one', async () => {
  const absent = conductor({ board: { 7: ['Ready'] }, issues: EPIC, merged: DESIGNED_42 })
  assert.deepEqual(would(await absent.survey(), 7), { state: 'absent', decision: 'design', reason: 'open stories of #7 have no design', launch: { workflow: 'skraft-design.yml', input: 'epic=7' } })
  const stale = conductor({ board: { 7: ['Ready'] }, issues: { ...EPIC, 42: { body: 'Acceptance criteria (edited).' } }, merged: { ...DESIGNED_42, 'docs/architecture/runs/epic-7/43-pay.md': markdown(brief(43)) } })
  assert.deepEqual(would(await stale.survey(), 7), { state: 'stale', decision: 'design', reason: 'the design of open stories of #7 is stale', launch: { workflow: 'skraft-design.yml', input: 'epic=7' } })
})

test('an epic in Ready waits while its design is on the way, and asks nothing once its open stories are designed', async () => {
  const designing = conductor({ board: { 7: ['Ready'] }, issues: EPIC, parents: { 42: 7, 43: 7 }, remote: ['design/epic-7'], pulls: [OPEN_PULL] })
  assert.deepEqual(would(await designing.survey(), 7), { state: 'in-progress', decision: 'wait', reason: 'its design is on the way', launch: null })
  const designed = conductor({ board: { 7: ['Ready'] }, issues: EPIC, merged: { ...DESIGNED_42, 'docs/architecture/runs/epic-7/43-pay.md': markdown(brief(43)) } })
  assert.deepEqual(would(await designed.survey(), 7), { state: 'designed', decision: 'nothing', reason: 'its open stories are designed: each one is delivered from Ready', launch: null })
})

test('an epic to design again is blocked by the branch its merged run left on the remote: a launch would be refused', async () => {
  const { survey } = conductor({ board: { 7: ['Ready'] }, issues: EPIC, parents: { 42: 7, 43: 7 }, merged: DESIGNED_42, remote: ['design/epic-7', 'design/epic-71'], pulls: [MERGED_PULL] })
  const surveyed = await survey()
  assert.deepEqual(would(surveyed, 7), { state: 'absent', decision: 'blocked', reason: 'a merged design run left design/epic-7 on the remote: delete that branch to design #7 again', launch: null })
  assert.match(surveyed.summary, /\| #7 \| absent: open stories of #7: #42 designed, #43 absent \| blocked \| a merged design run left design\/epic-7 on the remote: delete that branch to design #7 again \|/)
})

test('a board with no card in Ready is surveyed, and the summary says so', async () => {
  const { survey, read } = conductor({ board: { 42: ['Backlog'], 43: [] } })
  const surveyed = await survey()
  assert.deepEqual({ ...surveyed, summary: null }, { ok: true, examined: { issues: 2, onBoard: 1, ready: 0 }, cards: [], summary: null })
  assert.equal(surveyed.summary, '## skraft conductor (shadow)\n\nNothing was launched or moved: this is what the conductor would do.\n\nExamined: 2 open issues, 1 on a board, 0 in Ready.\n')
  assert.deepEqual(read.issues, [])
})

test('a card that cannot be read fails the survey without hiding the others', async () => {
  const { survey } = conductor({ board: { 42: ['Ready'], 99: ['Ready'] }, merged: DESIGNED_42 })
  const surveyed = await survey()
  assert.deepEqual([surveyed.ok, surveyed.code, surveyed.reason], [false, 'cards-unread', '1 of the 2 cards in Ready could not be read: #99'])
  assert.deepEqual(surveyed.cards.map(({ issue, state, decision, reason, launch }) => ({ issue, state, decision, reason, launch })), [
    { issue: 42, state: 'designed', decision: 'deliver', reason: 'its design is merged', launch: { workflow: 'skraft-deliver.yml', input: 'issue=42' } },
    { issue: 99, state: null, decision: 'unread', reason: 'GitHub did not return a readable issue.', launch: null },
  ])
  assert.match(surveyed.summary, /\| #99 \| not read \| nothing \| GitHub did not return a readable issue\. \|/)
})

test('a board, or the branches of the remote, that cannot be read is no survey', async () => {
  assert.deepEqual(await conductor({ board: 'GitHub did not return the board: the token may not read projects.' }).survey(), refusedFor('board-unreadable', 'GitHub did not return the board: the token may not read projects.'))
  assert.deepEqual(await conductor({ fails: { branches: 'git ls-remote of deliver/* on origin failed' } }).survey(), refusedFor('branches-unreadable', 'git ls-remote of deliver/* on origin failed'))
  const designOnly = conductor()
  const listed = designOnly.codeHost.remoteBranches.bind(designOnly.codeHost)
  designOnly.codeHost.remoteBranches = async (prefix) => (prefix === 'design/' ? { ok: false, reason: 'git ls-remote of design/* on origin failed' } : listed(prefix))
  assert.deepEqual(await designOnly.survey(), refusedFor('branches-unreadable', 'git ls-remote of design/* on origin failed'))
})

test('a forge the working copy does not reach is asked nothing, the board neither', async () => {
  const { survey, codeHost, asked } = conductor()
  codeHost.missing = 'gh is not signed in to github.com.'
  assert.deepEqual(await survey(), refusedFor('forge-unavailable', 'gh is not signed in to github.com.'))
  assert.equal(asked.board, 0)
})
