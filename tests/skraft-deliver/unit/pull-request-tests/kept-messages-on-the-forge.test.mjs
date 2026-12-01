import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createKeptMessages } from '../../../../plugins/skraft-deliver/engine/application/review/kept-messages.mjs'
import { createMergeMessages } from '../../../../plugins/skraft-deliver/engine/infrastructure/review/merge-messages.mjs'

const REPOSITORY = { squashMergeAllowed: true, mergeCommitAllowed: false, rebaseMergeAllowed: true, squashMergeCommitTitle: 'COMMIT_OR_PR_TITLE', squashMergeCommitMessage: 'COMMIT_MESSAGES', mergeCommitTitle: 'MERGE_MESSAGE', mergeCommitMessage: 'PR_TITLE' }
const node = (oid, message, parents = 1) => ({ commit: { oid, message, parents: { totalCount: parents } } })
const page = (title, ...nodes) => ({ data: { repository: { ...REPOSITORY, pullRequest: { title, body: 'Refs #9', commits: { pageInfo: { hasNextPage: false, endCursor: 'c' }, nodes } } } } })
const UNREAD = { ok: false, code: 'pull-request-unreadable', reason: 'GitHub did not return pull request #57 with its commits and its repository\'s merge settings.' }

/** The check, the pull request read by the real adapter through a gh that prints `answer` (pages as JSON, or a text as it is) and fails when `failing`. */
const conductor = ({ answer, failing = false, forge = 'github', where = { host: 'github.com', repository: 'acme/shop' } } = {}) => {
  const calls = []
  const commandRunner = { run: async ({ argv, timeoutMs }) => {
    calls.push(argv)
    assert.ok(timeoutMs > 0)
    return { started: true, exitCode: failing ? 1 : 0, stdout: typeof answer === 'string' ? answer : JSON.stringify(answer), stderr: failing ? 'gh: SECRET' : '' }
  } }
  const mergeMessages = createMergeMessages({ commandRunner, codeHost: { repository: async () => where }, forge })
  return { calls, check: () => createKeptMessages({ ...inMemoryDeps(), mergeMessages }).check({ pullRequest: 57 }) }
}

test('a pull request is read with its commits, page after page, and its repository\'s merge settings: a commit\'s subject is its message\'s first line', async () => {
  const sha = (n) => `${n}`.repeat(40)
  const { calls, check } = conductor({ answer: [page('feat: pay', node(sha(1), 'test: a basket\n\nRefs: #9')), page('feat: pay', node(sha(2), 'Merge branch main', 2), node(sha(3), 'feat: pay a basket with a very long subject that GitHub would cut in a headline of its own\n\nRefs #9'))], where: { host: 'git.acme.test', repository: 'acme/shop' } })
  const outcome = await check()
  assert.deepEqual(outcome.messages.map(({ from, subject, body, verdict }) => [from, subject, body, verdict]), [
    ['the title of the pull request', 'feat: pay', 'test: a basket\n\nRefs: #9\n\nMerge branch main\n\nfeat: pay a basket with a very long subject that GitHub would cut in a headline of its own\n\nRefs #9', 'ok'],
    ['commit 1111111', 'test: a basket', 'Refs: #9', 'ok'],
    ['commit 3333333', 'feat: pay a basket with a very long subject that GitHub would cut in a headline of its own', 'Refs #9', 'ok'],
  ])
  assert.equal(calls.length, 1)
  const [program, ...args] = calls[0]
  assert.deepEqual([program, ...args.slice(0, 5)], ['gh', 'api', 'graphql', '--hostname=git.acme.test', '--paginate', '--slurp'])
  assert.deepEqual([args.includes('owner=acme'), args.includes('name=shop'), args.includes('number=57'), args[args.indexOf('number=57') - 1]], [true, true, true, '-F'])
  const query = args.find((arg) => arg.startsWith('query='))
  for (const asked of ['after: $endCursor', 'pageInfo { hasNextPage endCursor }', 'squashMergeCommitTitle', 'squashMergeCommitMessage', 'mergeCommitTitle', 'mergeCommitMessage', 'parents { totalCount }', 'message']) assert.ok(query.includes(asked), asked)
})

test('a pull request the forge does not give is no check, with none of what gh printed', async () => {
  const missing = [{ data: { repository: { ...REPOSITORY, pullRequest: null } }, errors: [{ type: 'NOT_FOUND', message: 'SECRET' }] }]
  assert.deepEqual(await conductor({ answer: missing, failing: true }).check(), UNREAD)
  assert.deepEqual(await conductor({ answer: [page('feat: pay (#9)')], failing: true }).check(), UNREAD)
  for (const answer of ['not JSON', [], [{ data: { repository: { ...REPOSITORY, squashMergeAllowed: 'yes', pullRequest: page('x').data.repository.pullRequest } } }], [page('x'), { data: null }]]) assert.deepEqual(await conductor({ answer }).check(), UNREAD, JSON.stringify(answer))
})

test('a pull request is read on GitHub only, and of a remote that names a repository', async () => {
  const azure = conductor({ forge: 'azure-devops' })
  assert.deepEqual(await azure.check(), { ...UNREAD, reason: 'The messages a merge keeps are read on GitHub only.' })
  const nowhere = conductor({ where: null })
  assert.deepEqual(await nowhere.check(), { ...UNREAD, reason: 'The configured forge names no repository.' })
  assert.deepEqual([azure.calls, nowhere.calls], [[], []])
})

test('the description of a pull request is read, for a squash that keeps it', async () => {
  const described = [{ data: { repository: { ...REPOSITORY, squashMergeCommitMessage: 'PR_BODY', pullRequest: { title: 'feat: pay', body: 'Refs #9', commits: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node('1'.repeat(40), 'test: x'), node('2'.repeat(40), 'docs: y')] } } } } }]
  const outcome = await conductor({ answer: described }).check()
  assert.deepEqual(outcome.messages.map(({ from, body, verdict }) => [from, body, verdict]), [['the title of the pull request', 'Refs #9', 'ok'], ['commit 1111111', '', 'ok'], ['commit 2222222', '', 'ok']])
})
