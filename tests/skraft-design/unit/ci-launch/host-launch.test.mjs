import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps, InMemorySourceControl } from '../support/in-memory-host.mjs'
import { createCiRun } from '../../../../plugins/skraft-design/engine/application/architecture/ci-run.mjs'

const PLUGIN = '/opt/skraft plugins/skraft-design/'
const IN_CI = 'The workspace is /work. This is a CI run: never answer a question yourself. When the engine waits, report its result and stop. Run every agent in the foreground and wait for its final reply: never end your turn while an agent is still running.'
const CLAUDE_TOOLS = 'mcp__plugin_skraft-design_skraft-design,Agent,Read,Write,Edit,Glob,Grep,Skill,Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(mkdir -p:*)'
const COPILOT_TOOLS = ['--no-ask-user', '--trust-folder', '--disable-builtin-mcps', '--allow-tool=skraft-design', '--allow-tool=write',
  '--allow-tool=shell(git status:*)', '--allow-tool=shell(git diff:*)', '--allow-tool=shell(git log:*)', '--allow-tool=shell(mkdir:*)']

/** A runner's working copy on a branch, and the launch use case on it. */
const runner = ({ branch = 'main' } = {}) => {
  const deps = { ...inMemoryDeps(), sourceControl: new InMemorySourceControl({}, { branch }) }
  const launch = (request) => createCiRun(deps).launch({ host: 'claude', workspace: '/work', plugin: PLUGIN, ...request })
  return { deps, codeHost: deps.forges.github.codeHost, launch }
}

/** What a refused launch answers: nothing to start. @param {any} launched */
const refusal = ({ ok, program, install, args, code }) => ({ ok, program, install, args, code })

test('a launch by hand has Claude Code design the issue in CI, with the plugin and its own list of tools', async () => {
  const { launch } = runner()
  const launched = await launch({ kind: 'start', issue: 42 })
  assert.deepEqual({ ok: launched.ok, program: launched.program, install: launched.install, code: launched.code }, { ok: true, program: 'claude', install: '@anthropic-ai/claude-code@2.1.332', code: null })
  assert.deepEqual(launched.args, ['-p', `Use the skraft-design skill to design the architecture of issue #42 with mode ci. ${IN_CI}`,
    '--plugin-dir', PLUGIN, '--permission-mode', 'acceptEdits', '--allowedTools', CLAUDE_TOOLS])
  assert.equal(launched.reason, 'claude starts a skraft-design run of issue #42')
})

test('an epic launched on Copilot gets Copilot\'s own arguments, and other issues\' runs do not stand in its way', async () => {
  const { codeHost, launch } = runner()
  codeHost.remote = { 'design/epic-70': 'a', 'design/issue-17': 'b', 'deliver/issue-7': 'c' }
  const launched = await launch({ kind: 'start', host: 'copilot', epic: 7 })
  assert.deepEqual({ ok: launched.ok, program: launched.program, install: launched.install, code: launched.code }, { ok: true, program: 'copilot', install: '@github/copilot@1.0.115', code: null })
  assert.deepEqual(launched.args, ['-p', `Use the skraft-design skill to design the architecture of epic #7 with mode ci. ${IN_CI}`, ...COPILOT_TOOLS])
  assert.deepEqual(codeHost.reads, ['ls-remote design/*'])
})

test('a reply has the host resume the run restored on its branch, the forge not asked', async () => {
  const { deps, codeHost, launch } = runner({ branch: 'design/epic-42-run-2' })
  deps.files.activeSlug = 'epic-42-run-2'
  const launched = await launch({ kind: 'resume', host: 'copilot' })
  assert.deepEqual({ ok: launched.ok, program: launched.program, install: launched.install, code: launched.code }, { ok: true, program: 'copilot', install: '@github/copilot@1.0.115', code: null })
  assert.deepEqual(launched.args, ['-p', `Use the skraft-design skill to resume the active architecture run: call skraft_design_next. ${IN_CI}`, ...COPILOT_TOOLS])
  assert.equal(launched.reason, 'copilot resumes run epic-42-run-2')
  assert.deepEqual(codeHost.reads, [])
})

test('nothing is resumed where no run is restored, nor on another branch than the run\'s', async () => {
  const { deps, launch } = runner({ branch: 'design/epic-42' })
  assert.deepEqual(refusal(await launch({ kind: 'resume' })), { ok: false, program: null, install: null, args: [], code: 'no-active-run' })
  deps.files.activeSlug = 'epic-42-run-2'
  const elsewhere = await launch({ kind: 'resume' })
  assert.deepEqual(refusal(elsewhere), { ok: false, program: null, install: null, args: [], code: 'not-on-run-branch' })
  assert.equal(elsewhere.reason, 'run epic-42-run-2 is resumed on design/epic-42-run-2, which is not the branch checked out')
})

test('a run whose branch the remote still holds is not started again: the refusal says how to go on', async () => {
  const { codeHost, launch } = runner()
  codeHost.remote = { 'design/issue-42': 'a', 'design/issue-42-run-2': 'b' }
  const launched = await launch({ kind: 'start', issue: 42 })
  assert.deepEqual(refusal(launched), { ok: false, program: null, install: null, args: [], code: 'run-exists' })
  assert.equal(launched.reason, 'a skraft-design run of #42 is on design/issue-42-run-2: answer its question with /skraft-answer, or delete that branch on the remote to start again')
})

test('a host skraft does not launch is refused without being named back, before anything is read', async () => {
  const { codeHost, launch } = runner()
  const launched = await launch({ kind: 'start', host: 'gemini --yolo', issue: 42 })
  assert.deepEqual(refusal(launched), { ok: false, program: null, install: null, args: [], code: 'unknown-host' })
  assert.doesNotMatch(launched.reason, /gemini|yolo/)
  assert.match(launched.reason, /claude or copilot/)
  assert.deepEqual(codeHost.reads, [])
})

test('a launch that names no issue, two of them, or something that is no number starts nothing', async () => {
  const { codeHost, launch } = runner()
  for (const scope of [{}, { issue: 42, epic: 7 }, { issue: Number.NaN }, { epic: 0 }, { issue: 4.2 }, { issue: Number.NaN, epic: 7 }]) {
    const launched = await launch({ kind: 'start', ...scope })
    assert.deepEqual(refusal(launched), { ok: false, program: null, install: null, args: [], code: 'invalid-request' }, JSON.stringify(scope))
    assert.equal(launched.reason, 'a design is started with one issue or one epic, by its number')
  }
  assert.deepEqual(codeHost.reads, [])
})

test('a launch that is neither a start nor a resume, or whose paths cannot be written on one line, starts nothing', async () => {
  const { launch } = runner()
  assert.deepEqual(refusal(await launch({ kind: 'restart', issue: 42 })), { ok: false, program: null, install: null, args: [], code: 'invalid-request' })
  assert.deepEqual(refusal(await launch({ kind: 'start', issue: 42, workspace: '/work\n--allow-all' })), { ok: false, program: null, install: null, args: [], code: 'invalid-request' })
  assert.deepEqual(refusal(await launch({ kind: 'start', issue: 42, plugin: '' })), { ok: false, program: null, install: null, args: [], code: 'invalid-request' })
})

test('a remote that cannot be read, or a forge that cannot be reached, starts nothing and fails the job', async () => {
  const { codeHost, launch } = runner()
  codeHost.fails.lsRemote = 'git ls-remote of design/ on origin failed'
  const unread = await launch({ kind: 'start', issue: 42 })
  assert.deepEqual({ ...refusal(unread), reason: unread.reason }, { ok: false, program: null, install: null, args: [], code: 'branches-unreadable', reason: 'git ls-remote of design/ on origin failed' })
  codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  const unreached = await launch({ kind: 'start', issue: 42 })
  assert.deepEqual({ ...refusal(unreached), reason: unreached.reason }, { ok: false, program: null, install: null, args: [], code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
})
