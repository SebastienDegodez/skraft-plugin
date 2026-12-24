import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGhCodeHost } from '../../../../plugins/skraft-framework/engine/infrastructure/code-host/gh-code-host.mjs'
import { createAzCodeHost } from '../../../../plugins/skraft-framework/engine/infrastructure/code-host/az-code-host.mjs'
import { createNodeCommandRunner } from '../../../../plugins/skraft-framework/engine/infrastructure/process/node-processes.mjs'
import { commitAll, envWithPath, git, tempFolder, toolFolders } from '../support/workspace.mjs'

// gh stands for the forge, which no test reaches: a script that keeps each argv it is given and
// prints, for what it is asked, the answer of gh-answers.json (pages as JSON, a text as it is),
// failing with SECRET-STDERR when that answer says so. git is real.
const FAKE_GH = [
  "import { appendFileSync, readFileSync } from 'node:fs'",
  "import { dirname, join } from 'node:path'",
  "import { fileURLToPath } from 'node:url'",
  'const here = dirname(fileURLToPath(import.meta.url))',
  'const args = process.argv.slice(2)',
  "appendFileSync(join(here, 'gh-calls.jsonl'), `${JSON.stringify(args)}\\n`)",
  "const answers = JSON.parse(readFileSync(join(here, 'gh-answers.json'), 'utf8'))",
  "const query = args.find((arg) => arg.startsWith('query=')) ?? ''",
  "const asked = args[0] === 'workflow' ? `run ${args.at(-1)}` : query.includes('projectItems') ? 'board' : query.includes('labels(') ? 'issues' : query.includes('pullRequest(') ? 'messages' : query.includes('parent {') ? 'parents' : /workflows\\/([^/]+)\\/runs/.exec(args.at(-1))?.[1]",
  "const { answer = '', failing = false } = answers[asked] ?? {}",
  "process.stdout.write(typeof answer === 'string' ? answer : JSON.stringify(answer))",
  "if (failing) process.stderr.write('SECRET-STDERR\\n')",
  'process.exit(failing ? 1 : 0)',
  '',
].join('\n')

/**
 * The code host of a working copy whose origin is `origin` (none when null), and the fake gh that
 * answers it: `answers` gives, for each thing asked (board, issues, parents, messages, a workflow file,
 * `run <input>`), `{ answer, failing }`.
 * @param {import('node:test').TestContext} t @param {Record<string, { answer?: unknown, failing?: boolean }>} answers @param {string | null} [origin]
 */
const github = (t, answers, origin = 'https://git.acme.test/acme/shop.git') => {
  const root = tempFolder(t, 'skraft gh reads ')
  const cwd = join(root, 'shop')
  mkdirSync(cwd)
  writeFileSync(join(cwd, 'README.md'), '# shop\n')
  commitAll(cwd)
  if (origin !== null) git(cwd, 'remote', 'add', 'origin', origin)
  const bin = join(root, 'bin')
  mkdirSync(bin)
  writeFileSync(join(bin, 'gh.mjs'), FAKE_GH)
  writeFileSync(join(bin, 'gh-calls.jsonl'), '')
  writeFileSync(join(bin, 'gh-answers.json'), JSON.stringify(answers))
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  const commandRunner = createNodeCommandRunner({ root: cwd, env: envWithPath([bin, ...toolFolders()]) })
  return {
    codeHost: createGhCodeHost({ commandRunner }),
    /** Every argv gh was started with, in order. @returns {string[][]} */
    calls: () => readFileSync(join(bin, 'gh-calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)),
  }
}

/** The fields of a `gh api graphql` call, by name, and the flag before each. @param {string[]} args */
const fieldsOf = (args) => Object.fromEntries(args.flatMap((arg, at) => (/^[a-z]+=/i.test(arg) ? [[arg.slice(0, arg.indexOf('=')), { flag: args[at - 1], value: arg.slice(arg.indexOf('=') + 1) }]] : [])))

const card = (status, { archived = false, design = null } = {}) => ({ isArchived: archived, status: status === null ? null : { name: status }, design: design === null ? null : { name: design } })
const issuesPage = (...issues) => ({ data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: 'c' }, nodes: issues.map(({ number, cards = [], blockedBy = [] }) => ({ number, projectItems: { nodes: cards }, blockedBy: { nodes: blockedBy } })) } } } })
const BOARD_UNREAD = { ok: false, reason: 'GitHub did not return the boards of the open issues: the token gh uses must read projects (scope read:project).' }

test('the open issues are read page after page, each with its parent, its labels and its open blockers; a forge that does not answer gives a fixed reason', async (t) => {
  const page = (...nodes) => ({ data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: 'c' }, nodes } } } })
  const { codeHost, calls } = github(t, { issues: { answer: [
    page({ number: 7, parent: null, labels: { nodes: [] }, blockedBy: { nodes: [{ number: 9, state: 'OPEN' }, { number: 8, state: 'CLOSED' }] } }),
    page({ number: 42, parent: { number: 7 }, labels: { nodes: [{ name: 'type/story' }, { name: 'skraft/ready' }] }, blockedBy: { nodes: [] } }),
  ] } })
  assert.deepEqual(await codeHost.openIssues(), { ok: true, issues: [{ issue: 7, parent: null, labels: [], blockedBy: [9] }, { issue: 42, parent: 7, labels: ['type/story', 'skraft/ready'], blockedBy: [] }] })
  const [call] = calls().filter((args) => args[1] === 'graphql')
  assert.deepEqual(call.slice(0, 5), ['api', 'graphql', '--hostname=git.acme.test', '--paginate', '--slurp'])
  const unread = { ok: false, reason: 'GitHub did not return the open issues.' }
  assert.deepEqual(await github(t, { issues: { answer: [], failing: true } }).codeHost.openIssues(), unread)
  assert.deepEqual(await github(t, {}, null).codeHost.openIssues(), { ok: false, reason: 'The configured forge names no repository.' })
})

test('the boards are read from the open issues of the remote, page after page: an archived card is no card, a card in no column is on a board, the Design field is the one of a card in Ready, and only the open blockers are kept', async (t) => {
  const pages = [
    issuesPage({ number: 41, cards: [card('Backlog')] }, { number: 42, cards: [card('Backlog', { design: 'light' }), card('Ready', { archived: true, design: 'light' }), card('Ready', { design: 'full' })] }),
    issuesPage({ number: 43, blockedBy: [{ number: 9, state: 'OPEN' }, { number: 8, state: 'CLOSED' }] }, { number: 44, cards: [card(null)] }, { number: 45, cards: [card('Ready', { archived: true })] }),
  ]
  const { codeHost, calls } = github(t, { board: { answer: pages } })

  assert.deepEqual(await codeHost.boardCards(), { ok: true, cards: [
    { issue: 41, statuses: ['Backlog'], design: '', blockedBy: [] },
    { issue: 42, statuses: ['Backlog', 'Ready'], design: 'full', blockedBy: [] },
    { issue: 43, statuses: [], design: '', blockedBy: [9] },
    { issue: 44, statuses: [''], design: '', blockedBy: [] },
    { issue: 45, statuses: [], design: '', blockedBy: [] },
  ] })
  const [[, ...args]] = calls().filter(([command]) => command === 'api')
  assert.deepEqual(args.slice(0, 4), ['graphql', '--hostname=git.acme.test', '--paginate', '--slurp'])
  const fields = fieldsOf(args)
  assert.deepEqual([fields.owner, fields.name], [{ flag: '-f', value: 'acme' }, { flag: '-f', value: 'shop' }])
  // gh.cmd, a gh started through cmd.exe, gets an argument cut at its first line break.
  assert.doesNotMatch(fields.query.value, /[\r\n]/)
  for (const part of ['states: OPEN', 'after: $endCursor', 'pageInfo { hasNextPage endCursor }', 'isArchived', 'status: fieldValueByName(name: "Status")', 'design: fieldValueByName(name: "Design")', 'blockedBy(first: 20) { nodes { number state } }']) assert.ok(fields.query.value.includes(part), part)
})

test('boards the forge does not give are no boards read, with none of what gh printed: a gh that fails is not believed, even when what it printed reads as a board', async (t) => {
  const answers = [{ answer: '[{"errors":[{"type":"INSUFFICIENT_SCOPES","message":"SECRET"}]}]', failing: true }, { answer: [issuesPage({ number: 42, cards: [card('Ready')] })], failing: true }, { answer: 'not JSON' }, { answer: [] }, { answer: {} }, { answer: [issuesPage({ number: 42 }), { data: { repository: null } }] }]
  for (const board of answers) assert.deepEqual(await github(t, { board }).codeHost.boardCards(), BOARD_UNREAD, JSON.stringify(board))
})

const run = (created_at, status = 'completed', display_title = 'skraft-design') => ({ created_at, status, display_title })
const runsPage = (...runs) => ({ total_count: runs.length, workflow_runs: runs })
const NOT_HELD = { message: 'Not Found', documentation_url: 'https://docs.github.com/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow', status: '404' }

test('the runs of a workflow created on a day or after are read page after page, each with its title and whether it is still going; a workflow the repository does not hold has none', async (t) => {
  const { codeHost, calls } = github(t, {
    'skraft-design.yml': { answer: [runsPage(run('2026-12-01T08:00:00Z', 'in_progress'), run('2026-11-30T22:00:00Z', 'queued', 'skraft-design issue #43')), runsPage(run('2026-11-30T10:00:00Z'))] },
    'skraft-deliver.yml': { answer: [NOT_HELD], failing: true },
  })

  assert.deepEqual(await codeHost.workflowRunsSince('skraft-design.yml', '2026-11-30'), { ok: true, runs: [
    { created: '2026-12-01T08:00:00Z', running: true, title: 'skraft-design' },
    { created: '2026-11-30T22:00:00Z', running: true, title: 'skraft-design issue #43' },
    { created: '2026-11-30T10:00:00Z', running: false, title: 'skraft-design' },
  ] })
  assert.deepEqual(await codeHost.workflowRunsSince('skraft-deliver.yml', '2026-11-30'), { ok: true, runs: [] })
  assert.deepEqual(calls().filter(([command]) => command === 'api'), ['skraft-design.yml', 'skraft-deliver.yml'].map((workflow) => ['api', '--hostname=git.acme.test', '--paginate', '--slurp', `repos/acme/shop/actions/workflows/${workflow}/runs?per_page=100&created=>=2026-11-30`]))
})

test('runs the forge does not give are no runs read, with none of what gh printed: a gh that fails is not believed, even when what it printed reads as runs', async (t) => {
  const unread = { ok: false, reason: 'GitHub did not return the runs of skraft-design.yml.' }
  const answers = [{ answer: [{ message: 'Bad credentials', status: '401' }], failing: true }, { answer: [runsPage(run('2026-12-01T08:00:00Z'))], failing: true }, { answer: [NOT_HELD, runsPage()], failing: true }, { answer: 'not JSON' }, { answer: [] }, { answer: {} }, { answer: [runsPage(), { workflow_runs: null }] }]
  for (const answer of answers) assert.deepEqual(await github(t, { 'skraft-design.yml': answer }).codeHost.workflowRunsSince('skraft-design.yml', '2026-11-30'), unread, JSON.stringify(answer))
})

test('a workflow is started with one input on the repository the remote names; a start gh refuses is said with what was asked, none of what gh printed', async (t) => {
  const { codeHost, calls } = github(t, { 'run issue=44': { failing: true } })

  assert.deepEqual([await codeHost.startWorkflow('skraft-deliver.yml', 'issue=42'), await codeHost.startWorkflow('skraft-deliver.yml', 'issue=44')], [{ ok: true }, { ok: false, reason: 'GitHub did not start skraft-deliver.yml with issue=44.' }])
  assert.deepEqual(calls().filter(([command]) => command === 'workflow'), [42, 44].map((issue) => ['workflow', 'run', 'skraft-deliver.yml', '--repo=git.acme.test/acme/shop', '-f', `issue=${issue}`]))
})

const UNDER_7_UNDER_3 = { data: { repository: { issue: { number: 42, parent: { number: 7, parent: { number: 3, parent: null } } } } } }

test('the parents of an issue are asked in one call, the number as a number, as deep as GitHub nests sub-issues, and listed nearest first; an issue at the top has none', async (t) => {
  const { codeHost, calls } = github(t, { parents: { answer: UNDER_7_UNDER_3 } })

  assert.deepEqual(await codeHost.ancestors(42), { ok: true, ancestors: [7, 3] })
  const [[, ...args]] = calls().filter(([command]) => command === 'api')
  assert.deepEqual(args.slice(0, 2), ['graphql', '--hostname=git.acme.test'])
  const fields = fieldsOf(args)
  assert.deepEqual([fields.owner, fields.name, fields.number], [{ flag: '-f', value: 'acme' }, { flag: '-f', value: 'shop' }, { flag: '-F', value: '42' }])
  assert.equal(fields.query.value.split('parent { number').length - 1, 8)

  const top = github(t, { parents: { answer: { data: { repository: { issue: { number: 42, parent: null } } } } } })
  assert.deepEqual(await top.codeHost.ancestors(42), { ok: true, ancestors: [] })
})

test('parents the forge does not give are no parents read, with none of what gh printed: another issue, no issue, or a gh that fails', async (t) => {
  const unread = { ok: false, reason: 'GitHub did not return the parents of issue #42.' }
  const answers = [{ answer: 'not JSON' }, { answer: { data: { repository: { issue: { number: 43, parent: { number: 7, parent: null } } } } } }, { answer: { data: { repository: { issue: null } } } }, { answer: {} }, { answer: UNDER_7_UNDER_3, failing: true }]
  for (const parents of answers) assert.deepEqual(await github(t, { parents }).codeHost.ancestors(42), unread, JSON.stringify(parents))
})

const SETTINGS = { squashMergeAllowed: true, mergeCommitAllowed: false, rebaseMergeAllowed: true, squashMergeCommitTitle: 'COMMIT_OR_PR_TITLE', squashMergeCommitMessage: 'COMMIT_MESSAGES', mergeCommitTitle: 'MERGE_MESSAGE', mergeCommitMessage: 'PR_TITLE' }
const commit = (oid, message, parents = 1) => ({ commit: { oid, message, parents: { totalCount: parents } } })
const pullPage = (...nodes) => ({ data: { repository: { ...SETTINGS, pullRequest: { title: 'feat: pay', body: 'Refs #9', commits: { pageInfo: { hasNextPage: false, endCursor: 'c' }, nodes } } } } })

test('a pull request is read with its commits, page after page, and its repository\'s merge settings: a commit\'s subject is its message\'s first line, its body the rest', async (t) => {
  const sha = (/** @type {number} */ n) => `${n}`.repeat(40)
  const { codeHost, calls } = github(t, { messages: { answer: [pullPage(commit(sha(1), 'test: a basket\n\nRefs: #9')), pullPage(commit(sha(2), 'Merge branch main', 2), commit(sha(3), 'feat: pay a basket\n\nRefs #9\n'))] } })

  assert.deepEqual(await codeHost.mergeMessages(57), {
    ok: true, title: 'feat: pay', body: 'Refs #9',
    settings: { squash: true, merge: false, rebase: true, squashTitle: 'COMMIT_OR_PR_TITLE', squashMessage: 'COMMIT_MESSAGES', mergeTitle: 'MERGE_MESSAGE', mergeMessage: 'PR_TITLE' },
    commits: [{ sha: sha(1), subject: 'test: a basket', body: 'Refs: #9', parents: 1 }, { sha: sha(2), subject: 'Merge branch main', body: '', parents: 2 }, { sha: sha(3), subject: 'feat: pay a basket', body: 'Refs #9', parents: 1 }],
  })
  const [[, ...args]] = calls().filter(([command]) => command === 'api')
  assert.deepEqual(args.slice(0, 4), ['graphql', '--hostname=git.acme.test', '--paginate', '--slurp'])
  const fields = fieldsOf(args)
  assert.deepEqual([fields.owner, fields.name, fields.number], [{ flag: '-f', value: 'acme' }, { flag: '-f', value: 'shop' }, { flag: '-F', value: '57' }])
  // gh.cmd, a gh started through cmd.exe, gets an argument cut at its first line break.
  assert.doesNotMatch(fields.query.value, /[\r\n]/)
  for (const part of ['after: $endCursor', 'pageInfo { hasNextPage endCursor }', 'squashMergeCommitTitle', 'squashMergeCommitMessage', 'mergeCommitTitle', 'mergeCommitMessage', 'parents { totalCount }', 'message']) assert.ok(fields.query.value.includes(part), part)
})

test('a pull request the forge does not give is no pull request read, with none of what gh printed: a gh that fails, or settings GitHub does not name so', async (t) => {
  const unread = { ok: false, reason: 'GitHub did not return pull request #57 with its commits and its repository\'s merge settings.' }
  const answers = [{ answer: [{ data: { repository: { ...SETTINGS, pullRequest: null } }, errors: [{ type: 'NOT_FOUND', message: 'SECRET' }] }], failing: true }, { answer: [pullPage()], failing: true }, { answer: 'not JSON' }, { answer: [] }, { answer: [{ data: { repository: { ...pullPage().data.repository, squashMergeAllowed: 'yes' } } }] }, { answer: [pullPage(), { data: null }] }]
  for (const messages of answers) assert.deepEqual(await github(t, { messages }).codeHost.mergeMessages(57), unread, JSON.stringify(messages))
})

test('without a remote that names a repository, nothing is asked of gh; on Azure DevOps, the board, the open issues, the runs, the parents and the kept messages are refused as GitHub\'s alone', async (t) => {
  const { codeHost, calls } = github(t, {}, null)
  const none = { ok: false, reason: 'The configured forge names no repository.' }
  assert.deepEqual([await codeHost.boardCards(), await codeHost.ancestors(42), await codeHost.mergeMessages(57)], [none, none, none])
  assert.deepEqual([await codeHost.workflowRunsSince('skraft-design.yml', '2026-11-30'), await codeHost.startWorkflow('skraft-deliver.yml', 'issue=42')], [{ ok: false, reason: 'GitHub did not return the runs of skraft-design.yml.' }, { ok: false, reason: 'GitHub did not start skraft-deliver.yml with issue=42.' }])
  assert.deepEqual(calls(), [])

  const azure = createAzCodeHost({ commandRunner: { run: async () => assert.fail('nothing is run') } })
  assert.deepEqual([await azure.mergeMessages(57), await azure.boardCards(), await azure.openIssues(), await azure.ancestors(42), await azure.workflowRunsSince('skraft-design.yml', '2026-11-30'), await azure.startWorkflow('skraft-deliver.yml', 'issue=42')].map(({ ok, reason }) => [ok, reason]), [
    [false, 'The messages a merge keeps are read on GitHub only.'],
    [false, 'A board is read on GitHub only.'],
    [false, 'The open issues are listed on GitHub only.'],
    [false, 'The parents of an issue are read on GitHub only.'],
    [false, 'The runs of a workflow are read on GitHub only.'],
    [false, 'A workflow is started on GitHub only.'],
  ])
})
