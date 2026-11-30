import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps, InMemorySourceControl } from '../support/in-memory-host.mjs'
import { createCiRun } from '../../../../plugins/skraft-deliver/engine/application/architecture/ci-run.mjs'

const PLUGIN = '/opt/skraft/plugins/skraft-deliver/'
const ON_ITS_BRANCH = 'Keep every change on the delivery\'s branch: check it with git branch --show-current before you change a file. Delete a tracked file with git rm only, never with rm.'
const IN_CI = `The workspace is /work. ${ON_ITS_BRANCH} This is a CI run: never answer a question yourself. When the engine waits, report its result and stop. Run every agent in the foreground and wait for its final reply: never end your turn while an agent is still running.`
const RESUME = `Use the skraft-deliver skill to resume the active delivery: call skraft_deliver_next. ${IN_CI}`
const CLAUDE_TOOLS = 'mcp__plugin_skraft-deliver_skraft-deliver,Agent,Read,Write,Edit,Glob,Grep,Skill,Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(mkdir -p:*)'
const COPILOT_RULES = ['--no-ask-user', '--trust-folder', '--disable-builtin-mcps', '--allow-tool=skraft-deliver', '--allow-tool=write',
  '--allow-tool=shell(git status:*)', '--allow-tool=shell(git diff:*)', '--allow-tool=shell(git log:*)', '--allow-tool=shell(mkdir:*)',
  '--add-dir', PLUGIN, '--deny-tool=shell(rm:*)']

/** A runner's working copy on a branch, and the launch use case of the delivery plugin on it. */
const runner = ({ branch = 'main' } = {}) => {
  const deps = { ...inMemoryDeps(), sourceControl: new InMemorySourceControl({}, { branch }) }
  const launch = (request) => createCiRun(deps).launch({ host: 'claude', workspace: '/work', plugin: PLUGIN, ...request })
  return { deps, codeHost: deps.forges.github.codeHost, launch }
}

test('a story is delivered in CI on its own branch, whatever the design plugin runs for the same issue', async () => {
  const { codeHost, launch } = runner()
  codeHost.remote = { 'design/issue-42': 'a', 'deliver/issue-420': 'b' }
  const launched = await launch({ kind: 'start', issue: 42 })
  assert.deepEqual({ ok: launched.ok, program: launched.program, code: launched.code }, { ok: true, program: 'claude', code: null })
  assert.deepEqual(launched.args, ['-p', `Use the skraft-deliver skill to deliver issue #42 with mode ci. ${IN_CI}`,
    '--plugin-dir', PLUGIN, '--permission-mode', 'acceptEdits', '--allowedTools', CLAUDE_TOOLS])
  assert.deepEqual((await launch({ kind: 'start', host: 'copilot', issue: 42 })).args, ['-p', `Use the skraft-deliver skill to deliver issue #42 with mode ci. ${IN_CI}`, ...COPILOT_RULES])
  assert.deepEqual(codeHost.reads, ['ls-remote deliver/*', 'ls-remote deliver/*'])
})

test('a resumed delivery, on its branch, may delete tracked files with git rm, on either host', async () => {
  const { deps, launch } = runner({ branch: 'deliver/issue-42' })
  deps.files.activeSlug = 'issue-42'
  assert.deepEqual((await launch({ kind: 'resume', host: 'copilot' })).args, ['-p', RESUME, ...COPILOT_RULES, '--allow-tool=shell(git rm:*)'])
  assert.deepEqual((await launch({ kind: 'resume' })).args, ['-p', RESUME, '--plugin-dir', PLUGIN, '--permission-mode', 'acceptEdits', '--allowedTools', `${CLAUDE_TOOLS},Bash(git rm:*)`])
})

test('a delivery is not started for an epic, nor again while its branch is on the remote, nor resumed on a design branch', async () => {
  const { deps, codeHost, launch } = runner({ branch: 'design/issue-42' })
  const refusal = ({ ok, program, args, code, reason }) => ({ ok, program, args, code, reason })
  assert.deepEqual(refusal(await launch({ kind: 'start', epic: 7 })), { ok: false, program: null, args: [], code: 'invalid-request', reason: 'a delivery is started with one story issue, by its number' })
  assert.deepEqual(refusal(await launch({ kind: 'start', issue: 42, epic: 7 })), { ok: false, program: null, args: [], code: 'invalid-request', reason: 'a delivery is started with one story issue, by its number' })
  codeHost.remote = { 'deliver/issue-42': 'a' }
  assert.deepEqual(refusal(await launch({ kind: 'start', issue: 42 })), { ok: false, program: null, args: [], code: 'run-exists',
    reason: 'a skraft-deliver run of #42 is on deliver/issue-42: answer its question with /skraft-answer, or delete that branch on the remote to start again' })
  deps.files.activeSlug = 'issue-42'
  assert.deepEqual(refusal(await launch({ kind: 'resume' })), { ok: false, program: null, args: [], code: 'not-on-run-branch',
    reason: 'run issue-42 is resumed on deliver/issue-42, which is not the branch checked out' })
})
