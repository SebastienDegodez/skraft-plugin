import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createCiScope } from '../../../../plugins/skraft-design/engine/application/architecture/ci-scope.mjs'

/** A repository whose forge knows one maintainer and one reader, and the scope use case on it. */
const repository = () => {
  const deps = inMemoryDeps()
  const { codeHost } = deps.forges.github
  codeHost.permissions = { maintainer: 'maintain', reader: 'read' }
  const comment = (request) => createCiScope(deps).scope({ event: 'issue_comment', author: 'maintainer', number: 51, pullRequest: true, ...request })
  return { deps, codeHost, comment }
}

test('a comment that is no reply starts nothing and fails no job, the forge not even asked', async () => {
  const { codeHost, comment } = repository()
  const scope = await comment({ body: 'Looks good to me' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, kind: scope.kind, branch: scope.branch, code: scope.code }, { ok: true, run: false, kind: null, branch: null, code: 'not-an-answer' })
  assert.deepEqual(codeHost.calls, [])
})

test('a reply from someone without write access starts nothing, and nothing else is read', async () => {
  const { codeHost, comment } = repository()
  codeHost.pullRequests.push({ number: 51, head: 'design/issue-42', state: 'open', body: '', url: 'https://github.com/acme/shop/pull/51' })
  const scope = await comment({ author: 'reader', body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, branch: scope.branch, code: scope.code }, { ok: true, run: false, branch: null, code: 'not-a-writer' })
  assert.match(scope.reason, /reader has no write access/)
  assert.deepEqual(codeHost.calls, [])
})

test('a reply whose author the forge cannot vouch for fails the job, so that someone sees it', async () => {
  const { codeHost, comment } = repository()
  codeHost.permissionOf = async () => null
  const scope = await comment({ body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, code: scope.code }, { ok: false, run: false, code: 'writer-unverifiable' })
})

test('a working copy that cannot reach its forge fails the job, naming what it misses', async () => {
  const { codeHost, comment } = repository()
  codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  const scope = await comment({ body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, code: scope.code, reason: scope.reason }, { ok: false, run: false, code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
})

/** A pull request of the repository, as the forge holds it. */
const pullRequest = (number, head, more = {}) => ({ number, head, state: 'open', body: '', url: `https://github.com/acme/shop/pull/${number}`, ...more })

test('a reply on the pull request of a design run resumes that run on its branch', async () => {
  const { codeHost, comment } = repository()
  codeHost.pullRequests.push(pullRequest(50, 'design/issue-7'), pullRequest(51, 'design/epic-42-run-2'))
  const scope = await comment({ body: '/skraft-answer\nQ1: B' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, kind: scope.kind, branch: scope.branch, lane: scope.lane, code: scope.code }, { ok: true, run: true, kind: 'resume', branch: 'design/epic-42-run-2', lane: 'design/epic-42-run-2', code: null })
})

test('a reply on a pull request that is no design run is another workflow\'s: nothing starts and no job fails', async () => {
  const { codeHost, comment } = repository()
  codeHost.pullRequests.push(pullRequest(51, 'deliver/issue-42'), pullRequest(52, 'design/try-something'))
  for (const number of [51, 52]) {
    const scope = await comment({ number, body: '/skraft-answer design CONTINUE' })
    assert.deepEqual({ ok: scope.ok, run: scope.run, branch: scope.branch, code: scope.code }, { ok: true, run: false, branch: null, code: 'other-workflow' })
  }
})

test('a reply on a pull request that comes from a fork starts nothing, whatever its branch is named', async () => {
  const { codeHost, comment } = repository()
  codeHost.pullRequests.push(pullRequest(51, 'design/issue-42', { fork: true }))
  const scope = await comment({ body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, branch: scope.branch, code: scope.code }, { ok: true, run: false, branch: null, code: 'from-fork' })
})

test('a pull request the forge cannot read fails the job, naming why', async () => {
  const { codeHost, comment } = repository()
  codeHost.fails.view = 'gh could not read pull request #51 of github.com/acme/shop'
  const scope = await comment({ body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, code: scope.code, reason: scope.reason }, { ok: false, run: false, code: 'pull-request-unreadable', reason: 'gh could not read pull request #51 of github.com/acme/shop' })
  codeHost.fails.view = null
  const missing = await comment({ number: 77, body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: missing.ok, run: missing.run, code: missing.code, reason: missing.reason }, { ok: false, run: false, code: 'pull-request-unreadable', reason: 'pull request #77 is not found on the forge' })
})

/** A comment of an issue, as the forge holds it. */
const said = (number, body) => ({ number, body, bodies: [body], edits: 0, url: `https://github.com/acme/shop/issues/${number}#issuecomment-1` })
const DESIGN_QUESTION = '<!-- skraft-design:question:v1 key=research-1 -->\n\n### The run needs your instruction'
const DELIVERY_QUESTION = '<!-- skraft-deliver:question:v1 key=design_wait-1 -->\n\n### The delivery waits'

test('a reply on an issue resumes the latest design run of that issue, when the last question asked there is a design question', async () => {
  const { codeHost, comment } = repository()
  codeHost.comments.push(said(42, DELIVERY_QUESTION), said(42, DESIGN_QUESTION), said(42, 'I would take B'), said(7, DELIVERY_QUESTION))
  codeHost.remote = { 'design/issue-42': 'a1', 'design/issue-42-run-2': 'a2', 'design/issue-42-run-10': 'a3', 'design/issue-421-run-30': 'a4', 'design/issue-42-notes': 'a5', 'deliver/issue-42-run-11': 'a6' }
  const scope = await comment({ number: 42, pullRequest: false, body: '/skraft-answer B everywhere' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, kind: scope.kind, branch: scope.branch, code: scope.code }, { ok: true, run: true, kind: 'resume', branch: 'design/issue-42-run-10', code: null })
})

test('a reply on an epic resumes the design run of that epic', async () => {
  const { codeHost, comment } = repository()
  codeHost.comments.push(said(42, DESIGN_QUESTION))
  codeHost.remote = { 'design/epic-42': 'a1' }
  const scope = await comment({ number: 42, pullRequest: false, body: '/skraft-answer B everywhere' })
  assert.deepEqual({ run: scope.run, branch: scope.branch }, { run: true, branch: 'design/epic-42' })
})

test('a reply on an issue whose last question is another plugin\'s starts nothing, and no branch is looked for', async () => {
  const { codeHost, comment } = repository()
  codeHost.comments.push(said(42, DESIGN_QUESTION), said(42, DELIVERY_QUESTION))
  codeHost.remote = { 'design/issue-42': 'a1' }
  const scope = await comment({ number: 42, pullRequest: false, body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, branch: scope.branch, code: scope.code }, { ok: true, run: false, branch: null, code: 'other-workflow' })
  assert.deepEqual(codeHost.reads, [])
})

test('a reply on an issue where no run asked anything starts nothing, a quoted question being no question', async () => {
  const { codeHost, comment } = repository()
  codeHost.comments.push(said(42, `> ${DESIGN_QUESTION}`), said(7, DESIGN_QUESTION))
  codeHost.remote = { 'design/issue-42': 'a1' }
  const scope = await comment({ number: 42, pullRequest: false, body: '/skraft-answer CONTINUE' })
  assert.deepEqual({ ok: scope.ok, run: scope.run, branch: scope.branch, code: scope.code }, { ok: true, run: false, branch: null, code: 'no-question' })
})

test('a design question whose run has no branch left, or a forge that cannot be read, fails the job', async () => {
  const { codeHost, comment } = repository()
  codeHost.comments.push(said(42, DESIGN_QUESTION))
  const reply = () => comment({ number: 42, pullRequest: false, body: '/skraft-answer CONTINUE' })
  const failed = (scope) => ({ ok: scope.ok, run: scope.run, code: scope.code, reason: scope.reason })
  assert.deepEqual(failed(await reply()), { ok: false, run: false, code: 'run-branch-missing', reason: 'issue #42 holds a skraft-design question, but the remote has no branch of a skraft-design run of #42' })
  codeHost.fails.lsRemote = 'git ls-remote of design/ on origin failed'
  assert.deepEqual(failed(await reply()), { ok: false, run: false, code: 'branches-unreadable', reason: 'git ls-remote of design/ on origin failed' })
  codeHost.fails.comments = 'gh could not list the comments of issue #42 of github.com/acme/shop'
  assert.deepEqual(failed(await reply()), { ok: false, run: false, code: 'comments-unreadable', reason: 'gh could not list the comments of issue #42 of github.com/acme/shop' })
})

/** What the workflow's next job reads of a scope. @param {any} scope */
const handed = ({ ok, run, kind, branch, lane, code }) => ({ ok, run, kind, branch, lane, code })

test('a launch by hand starts a run of the issue or the epic it names: no branch to check out, and the lane of the run it will open, the forge not asked', async () => {
  const { deps, codeHost } = repository()
  const launch = (request) => createCiScope(deps).scope({ event: 'workflow_dispatch', ...request })
  const story = await launch({ issue: 42 })
  assert.deepEqual(handed(story), { ok: true, run: true, kind: 'start', branch: null, lane: 'design/issue-42', code: null })
  assert.equal(story.reason, 'a launch by hand starts a skraft-design run of issue #42')
  assert.deepEqual(handed(await launch({ epic: 7 })), { ok: true, run: true, kind: 'start', branch: null, lane: 'design/epic-7', code: null })
  assert.deepEqual([codeHost.calls, codeHost.reads], [[], []])
})

test('a launch by hand that names no issue, two of them or no number fails the job before anything is installed', async () => {
  const { deps, codeHost } = repository()
  for (const request of [{}, { issue: 42, epic: 7 }, { issue: 0 }, { epic: 1.5 }, { issue: '42' }]) {
    const scope = await createCiScope(deps).scope({ event: 'workflow_dispatch', ...request })
    assert.deepEqual(handed(scope), { ok: false, run: false, kind: null, branch: null, lane: null, code: 'invalid-request' }, JSON.stringify(request))
    assert.equal(scope.reason, 'a design is started with one issue or one epic, by its number')
  }
  assert.deepEqual([codeHost.calls, codeHost.reads], [[], []])
})

test('an event the workflow is not made for, or a reply on no numbered issue, fails the job', async () => {
  const { deps, codeHost, comment } = repository()
  const pushed = await createCiScope(deps).scope({ event: 'push', body: '/skraft-answer CONTINUE', author: 'maintainer', number: 51, pullRequest: true })
  assert.deepEqual({ ok: pushed.ok, run: pushed.run, code: pushed.code }, { ok: false, run: false, code: 'unknown-event' })
  for (const number of [0, 1.5, Number.NaN, '51', undefined]) {
    const scope = await comment({ number, body: '/skraft-answer CONTINUE' })
    assert.deepEqual({ ok: scope.ok, run: scope.run, code: scope.code }, { ok: false, run: false, code: 'invalid-request' })
  }
  assert.deepEqual(codeHost.calls, [])
})
