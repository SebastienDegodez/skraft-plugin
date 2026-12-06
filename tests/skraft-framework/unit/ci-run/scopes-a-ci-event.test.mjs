import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designHost, PUBLISHING } from '../design-run/support.mjs'
import { createCiScope } from '../../../../plugins/skraft-framework/engine/application/publish/ci-scope-usecase.mjs'
import { runCli } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'

/** A repository where maintainer may write and reader may only read. */
const repository = () => {
  const { host, deps } = designHost(PUBLISHING)
  host.codeHost.permissions = { maintainer: 'write', reader: 'read' }
  return { host, scope: (request) => createCiScope(deps).scope(request) }
}

const start = (lane, reason) => ({ ok: true, run: true, kind: 'start', branch: null, lane, code: null, reason })
const resume = (branch) => ({ ok: true, run: true, kind: 'resume', branch, lane: branch, code: null, reason: `the reply resumes the run on ${branch}` })
const nothing = (code, reason) => ({ ok: true, run: false, kind: null, branch: null, lane: null, code, reason })
const undecided = (code, reason) => ({ ok: false, run: false, kind: null, branch: null, lane: null, code, reason })

const LAUNCH = 'a launch by hand names one issue, or for a design one epic, by its number'

test('a launch by hand starts a run of what it names, in the lane of the branch the run opens, the forge not asked', async () => {
  const { host, scope } = repository()

  assert.deepEqual(await scope({ workflow: 'design', event: 'workflow_dispatch', issue: '42' }), start('design/issue-42', 'a launch by hand starts the design of #42'))
  assert.deepEqual(await scope({ workflow: 'design', event: 'workflow_dispatch', epic: '40' }), start('design/epic-40', 'a launch by hand starts the design of epic #40'))
  assert.deepEqual(await scope({ workflow: 'delivery', event: 'workflow_dispatch', issue: '42' }), start('deliver/issue-42', 'a launch by hand starts the delivery of #42'))
  for (const [workflow, launch] of [['delivery', { epic: '40' }], ['design', {}], ['design', { issue: '42', epic: '40' }], ['design', { issue: '4.2' }], ['delivery', { issue: '0' }]]) {
    assert.deepEqual(await scope({ workflow, event: 'workflow_dispatch', ...launch }), undecided('invalid-request', LAUNCH), JSON.stringify(launch))
  }
  assert.deepEqual(host.codeHost.calls, [])
})

test('a reply on a pull request resumes the run whose branch it brings, in the workflow of that run alone; a pull request the forge cannot read fails the job', async () => {
  const { host, scope } = repository()
  host.codeHost.pullRequests.push({ number: 7, head: 'design/epic-40-run-2' }, { number: 8, head: 'feat/checkout' }, { number: 9, head: 'deliver/issue-42', fork: true })
  const reply = (workflow, number) => scope({ workflow, event: 'issue_comment', author: 'maintainer', number, pullRequest: true, body: '/skraft-answer CONTINUE' })

  assert.deepEqual(await reply('design', 7), resume('design/epic-40-run-2'))
  assert.deepEqual(await reply('delivery', 7), nothing('other-workflow', 'pull request #7 is a design run: the reply is for the design workflow'))
  assert.deepEqual(await reply('design', 8), nothing('other-workflow', 'pull request #8 is no run of skraft: the reply is for no skraft workflow'))
  assert.deepEqual(await reply('delivery', 9), nothing('from-fork', 'pull request #9 comes from a fork, where no run of this repository is'))
  assert.deepEqual(await reply('design', 10), undecided('pull-request-unreadable', 'pull request #10 is not found on the forge'))
  host.codeHost.fails = { view: 'gh pr view 7 failed' }
  assert.deepEqual(await reply('design', 7), undecided('pull-request-unreadable', 'gh pr view 7 failed'))
})

test('a reply on an issue resumes the run that asked the last question there, in that run\'s workflow alone; a question quoted in a reply is none; comments the forge cannot list fail the job', async () => {
  const { host, scope } = repository()
  const question = (branch, key) => `<!-- skraft:question:v1 branch=${branch} key=${key} -->\n\n### A decision waits on you\n`
  host.codeHost.comments.push({ number: 42, body: question('design/issue-42', 'blocked-1') }, { number: 42, body: question('deliver/issue-42', 'design_wait-1') }, { number: 42, foreign: true, body: question('design/issue-42', 'blocked-2') }, { number: 43, body: `> ${question('deliver/issue-43', 'design_wait-1')}` })
  const reply = (workflow, number) => scope({ workflow, event: 'issue_comment', author: 'maintainer', number, body: '/skraft-answer CONTINUE' })

  assert.deepEqual(await reply('delivery', 42), resume('deliver/issue-42'))
  assert.deepEqual(await reply('design', 42), nothing('other-workflow', 'the last question on issue #42 is a delivery run\'s: the reply is for the delivery workflow'))
  assert.deepEqual(await reply('delivery', 43), nothing('no-question', 'no run of skraft asked a question on issue #43'))
  host.codeHost.fails = { comments: 'gh api of the comments of #42 failed' }
  assert.deepEqual(await reply('delivery', 42), undecided('comments-unreadable', 'gh api of the comments of #42 failed'))
})

test('a comment that is no reply, or a reply from someone who may not write to the repository, starts nothing and fails no job; a forge that cannot tell, or that the job cannot reach, fails it', async () => {
  const { host, scope } = repository()
  const reply = (author, body = '/skraft-answer CONTINUE') => scope({ workflow: 'design', event: 'issue_comment', author, number: 42, body })

  assert.deepEqual(await reply('maintainer', 'Thanks!'), nothing('not-an-answer', 'a reply is /skraft-answer, then one option, or one JSON object such as {"key":"…","answer":"…"}'))
  assert.deepEqual(host.codeHost.calls, [])
  assert.deepEqual(await reply('reader'), nothing('not-a-writer', 'reader has no write access to the repository, so the reply is not recorded'))
  assert.deepEqual(await reply('stranger'), undecided('writer-unverifiable', 'the forge cannot tell whether stranger has write access, so the reply is not recorded'))
  host.codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  assert.deepEqual(await reply('maintainer'), undecided('forge-unavailable', 'gh is not signed in to github.com; run gh auth login --hostname github.com'))
  host.codeHost.missing = null
  assert.deepEqual(await scope({ workflow: 'design', event: 'issue_comment', author: '', number: 42, body: '/skraft-answer CONTINUE' }), undecided('invalid-request', 'a reply is scoped with its author and the number of the issue or pull request it is on'))
  assert.deepEqual(await scope({ workflow: 'design', event: 'push' }), undecided('unknown-event', 'a skraft workflow starts a run by hand and resumes one on a comment: it knows no other event'))
  assert.deepEqual(await scope({ workflow: 'review', event: 'workflow_dispatch', issue: '42' }), undecided('unknown-workflow', 'the workflow is design or delivery'))
})

test('skraft ci scope prints the step\'s outputs alone on stdout, the reason on stderr, and fails a job it cannot decide', async () => {
  const { host, deps } = designHost(PUBLISHING)
  host.codeHost.permissions = { maintainer: 'write' }
  host.codeHost.pullRequests.push({ number: 7, head: 'design/issue-42' })
  const scoped = async (args) => {
    const out = []
    const err = []
    const services = { pluginVersion: () => '2.0.0', workingCopyName: () => 'work', adapters: () => deps, command: () => 'skraft', confirm: async () => null, readFile: async (path) => (path === '/tmp/comment.md' ? '/skraft-answer CONTINUE' : null) }
    return { code: await runCli(['ci', 'scope', ...args], /** @type {any} */ (services), { out: (line) => out.push(line), err: (line) => err.push(line) }), out, err }
  }

  assert.deepEqual(await scoped(['--workflow', 'design', '--event', 'issue_comment', '--author', 'maintainer', '--number', '7', '--comment-file', '/tmp/comment.md', '--pull-request']),
    { code: 0, out: ['run=true', 'kind=resume', 'branch=design/issue-42', 'lane=design/issue-42'], err: ['skraft ci scope: run — the reply resumes the run on design/issue-42'] })
  assert.deepEqual(await scoped(['--workflow', 'design', '--event', 'workflow_dispatch', '--epic', '40']),
    { code: 0, out: ['run=true', 'kind=start', 'branch=', 'lane=design/epic-40'], err: ['skraft ci scope: run — a launch by hand starts the design of epic #40'] })
  assert.deepEqual(await scoped(['--workflow', 'design', '--event', 'issue_comment', '--author', 'maintainer', '--number', '7', '--comment-file', '/tmp/missing.md']),
    { code: 0, out: ['run=false', 'kind=', 'branch=', 'lane='], err: ['skraft ci scope: not-an-answer — a reply is /skraft-answer, then one option, or one JSON object such as {"key":"…","answer":"…"}'] })
  assert.equal((await scoped(['--workflow', 'delivery', '--event', 'workflow_dispatch'])).code, 1)
})
