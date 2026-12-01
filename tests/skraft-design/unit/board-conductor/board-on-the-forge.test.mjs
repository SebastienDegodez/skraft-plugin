import { test } from 'node:test'
import assert from 'node:assert/strict'
import { repository } from '../support/designed-repository.mjs'
import { createConductor } from '../../../../plugins/skraft-design/engine/application/architecture/conduct.mjs'
import { createBoard } from '../../../../plugins/skraft-design/engine/infrastructure/architecture/board.mjs'

const card = (status, isArchived = false, design = null) => ({ isArchived, status: status === null ? null : { name: status }, design: design === null ? null : { name: design } })
const page = (...issues) => ({ data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: 'c' }, nodes: issues.map(([number, ...items]) => ({ number, projectItems: { nodes: items }, blockedBy: { nodes: BLOCKERS[number] ?? [] } })) } } } })
/** The issues each one is blocked by, as GitHub gives them. */
const BLOCKERS = { 43: [{ number: 9, state: 'OPEN' }, { number: 8, state: 'CLOSED' }] }
const refusedFor = (reason) => ({ ok: false, code: 'board-unreadable', reason, summary: `## skraft conductor (shadow)\n\nNothing was surveyed: ${reason}\n` })
const UNREAD = refusedFor('GitHub did not return the boards of the open issues: the token gh uses must read projects (scope read:project).')

/**
 * A survey whose board is read by the real adapter through a gh that prints `answer` (pages as
 * JSON, or a text as it is) and fails when `failing`. where: what the remote names, null for nothing.
 */
const conductor = ({ answer, failing = false, forge = 'github', where = { host: 'github.com', repository: 'acme/shop' }, issues = { 42: {} } } = {}) => {
  const { deps } = repository({ issues })
  const calls = []
  const commandRunner = { run: async ({ argv, timeoutMs }) => {
    calls.push(argv)
    assert.ok(timeoutMs > 0)
    return { started: true, exitCode: failing ? 1 : 0, stdout: typeof answer === 'string' ? answer : JSON.stringify(answer), stderr: failing ? 'gh: SECRET' : '' }
  } }
  const board = createBoard({ commandRunner, codeHost: { repository: async () => where }, forge })
  const workflowRuns = { since: async () => ({ ok: true, runs: [] }) }
  return { calls, survey: () => createConductor({ ...deps, board, workflowRuns, clock: { now: () => new Date('2026-12-01T09:00:00Z') } }).survey() }
}

test('the boards are read from the open issues of the remote, page after page: an archived card is no card, a card in no column is on a board', async () => {
  const pages = [page([41, card('Backlog')], [42, card('Done', true), card('Ready')]), page([43], [44, card(null)], [45, card('Ready', true)])]
  const { calls, survey } = conductor({ answer: pages, where: { host: 'git.acme.test', repository: 'acme/shop' } })
  const surveyed = await survey()
  assert.deepEqual([surveyed.examined, surveyed.cards.map(({ issue }) => issue)], [{ issues: 5, onBoard: 3, ready: 1 }, [42]])
  assert.equal(calls.length, 1)
  const [program, ...args] = calls[0]
  assert.deepEqual([program, ...args.slice(0, 5)], ['gh', 'api', 'graphql', '--hostname=git.acme.test', '--paginate', '--slurp'])
  assert.deepEqual([args.includes('owner=acme'), args.includes('name=shop')], [true, true])
  const query = args.find((arg) => arg.startsWith('query='))
  for (const asked of ['states: OPEN', 'after: $endCursor', 'pageInfo { hasNextPage endCursor }', 'isArchived', 'status: fieldValueByName(name: "Status")', 'design: fieldValueByName(name: "Design")', 'blockedBy(first: 20) { nodes { number state } }']) assert.ok(query.includes(asked), asked)
})

test('a card\'s Design field is read on the board where it is in Ready', async () => {
  const pages = [page([42, card('Backlog', false, 'light'), card('Ready', false, 'full')], [43, card('Ready', true, 'light'), card('Ready')], [44, card('Ready', false, 'light')])]
  const { survey } = conductor({ answer: pages, issues: { 42: {}, 43: {}, 44: { stories: [42] } } })
  const surveyed = await survey()
  assert.deepEqual(surveyed.cards.map(({ issue, decision, reason }) => `#${issue} ${decision}: ${reason}`), [
    '#42 design: its Design field is full and it has no design',
    '#43 wait: it is blocked by #9, still open',
    '#44 nothing: its Design field is light: each open story is delivered from Ready, designed lightly',
  ])
})

test('boards the forge does not give are no board read: the survey is refused, with none of what gh printed', async () => {
  const scopes = '[{"errors":[{"type":"INSUFFICIENT_SCOPES","message":"SECRET"}]}]'
  assert.deepEqual(await conductor({ answer: scopes, failing: true }).survey(), UNREAD)
  // A gh that fails is not believed, even when what it printed reads as a board.
  assert.deepEqual(await conductor({ answer: [page([42, card('Ready')])], failing: true }).survey(), UNREAD)
  for (const answer of ['not JSON', [], {}, [page([42, card('Ready')]), { data: { repository: null } }]]) assert.deepEqual(await conductor({ answer }).survey(), UNREAD)
})

test('a board is read on GitHub only, and of a remote that names a repository: no gh call otherwise', async () => {
  const azure = conductor({ forge: 'azure-devops' })
  assert.deepEqual(await azure.survey(), refusedFor('A board is read on GitHub only.'))
  const nowhere = conductor({ where: null })
  assert.deepEqual(await nowhere.survey(), refusedFor('The configured forge names no repository.'))
  assert.deepEqual([azure.calls, nowhere.calls], [[], []])
})
