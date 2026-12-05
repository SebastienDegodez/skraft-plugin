import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { designHost, PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, delivered, MAP, MERGED_MAP } from '../delivery-run/support.mjs'
import { createCiLaunch } from '../../../../plugins/skraft-framework/engine/application/publish/ci-launch-usecase.mjs'
import { createCiConsent } from '../../../../plugins/skraft-framework/engine/application/config/ci-consent-usecase.mjs'
import { runCli } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'

const PLUGIN = '/opt/skraft plugin/plugins/skraft-framework'
const IN_CI = 'The workspace is /work. This is a CI run: never answer a question yourself. When the engine waits, report its result and stop. Run every agent in the foreground and wait for its final reply: never end your turn while an agent is still running.'
const MANIFEST = JSON.parse(readFileSync(new URL('../../../../plugins/skraft-framework/.claude-plugin/plugin.json', import.meta.url), 'utf8'))
/** Claude Code names a plugin's MCP tools mcp__plugin_<plugin>_<server>__<tool> (measured on 2.1.319 and 2.1.325). */
const SKRAFT_SERVER = `mcp__plugin_${MANIFEST.name}_${Object.keys(MANIFEST.mcpServers)[0]}`
const CLAUDE_TOOLS = `${SKRAFT_SERVER},Agent,Read,Write,Edit,Glob,Grep,Skill,Bash(git status:*),Bash(git diff:*),Bash(git log:*),Bash(mkdir -p:*)`
const COPILOT_TOOLS = ['--no-ask-user', '--trust-folder', '--disable-builtin-mcps', '--allow-tool=skraft', '--allow-tool=write',
  '--allow-tool=shell(git status:*)', '--allow-tool=shell(git diff:*)', '--allow-tool=shell(git log:*)', '--allow-tool=shell(mkdir:*)']
const CARE = 'Keep every change on the delivery\'s branch: check it with git branch --show-current before you change a file. Delete a tracked file with git rm only, never with rm.'

const launched = ({ ok, program, install, args, code, reason }) => ({ ok, program, install, args, code, reason })

test('a launch by hand has the host start the run its workflow starts, with the plugin, the run\'s skill and the tools skraft allows, its server\'s under the name Claude Code gives them', async () => {
  const { deps } = designHost(PUBLISHING)
  const launch = (request) => createCiLaunch(deps).launch({ workspace: '/work', plugin: PLUGIN, kind: 'start', ...request })

  assert.deepEqual(launched(await launch({ workflow: 'design', host: 'claude', epic: 40 })), {
    ok: true, program: 'claude', install: '@anthropic-ai/claude-code@2.1.332', code: null, reason: 'claude starts the design of epic #40',
    args: ['-p', `Use the skraft-design skill to design epic #40 with mode ci. ${IN_CI}`, '--plugin-dir', PLUGIN, '--permission-mode', 'acceptEdits', '--allowedTools', CLAUDE_TOOLS],
  })
  assert.deepEqual(launched(await launch({ workflow: 'delivery', host: 'copilot', issue: 42 })), {
    ok: true, program: 'copilot', install: '@github/copilot@1.0.115', code: null, reason: 'copilot starts the delivery of #42',
    args: ['-p', `Use the skraft-deliver skill to deliver issue #42 with mode ci. The workspace is /work. ${CARE} ${IN_CI.slice('The workspace is /work. '.length)}`, ...COPILOT_TOOLS, '--add-dir', PLUGIN, '--deny-tool=shell(rm:*)'],
  })
})

test('a launch is refused before anything is read for a host skraft does not start, a path that holds a line break, a forge the job cannot reach, or a run of the issue whose branch the remote holds, its latest named', async () => {
  const { host, deps } = designHost(PUBLISHING)
  const launch = (request) => createCiLaunch(deps).launch({ workflow: 'design', kind: 'start', host: 'claude', issue: 42, workspace: '/work', plugin: PLUGIN, ...request })

  assert.deepEqual(launched(await launch({ host: '/bin/sh' })), { ok: false, program: null, install: null, args: [], code: 'unknown-host', reason: 'a run is launched on claude or copilot: the host asked for is neither' })
  assert.equal((await launch({ plugin: '/opt\n/evil' })).code, 'invalid-request')
  assert.deepEqual(host.codeHost.calls, [])
  host.codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  assert.deepEqual(launched(await launch({})), { ok: false, program: null, install: null, args: [], code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
  host.codeHost.missing = null
  Object.assign(host.codeHost.remote, { 'design/issue-420': 'other', 'deliver/issue-42': 'delivery', 'design/issue-42-run-2': 'second' })
  assert.deepEqual(launched(await launch({})), { ok: false, program: null, install: null, args: [], code: 'run-exists', reason: 'a design run of #42 is on design/issue-42-run-2: answer its question with /skraft-answer, or delete that branch on the remote to start again' })
  Object.assign(host.codeHost.remote, { 'design/issue-42': 'abc', 'design/issue-42-run-3': 'third' })
  assert.deepEqual(launched(await launch({})), { ok: false, program: null, install: null, args: [], code: 'run-exists', reason: 'a design run of #42 is on design/issue-42-run-3: answer its question with /skraft-answer, or delete that branch on the remote to start again' })
  host.codeHost.fails = { lsRemote: 'git ls-remote failed' }
  assert.deepEqual(launched(await launch({})), { ok: false, program: null, install: null, args: [], code: 'branches-unreadable', reason: 'git ls-remote failed' })
})

test('a launch starts a run when the remote holds only runs of other issues and the other workflow\'s run of this one', async () => {
  const { host, deps } = designHost(PUBLISHING)
  Object.assign(host.codeHost.remote, { 'design/issue-420': 'other', 'design/epic-42': 'epic', 'deliver/issue-42': 'delivery', 'deliver/issue-42-run-2': 'delivery' })

  const launch = await createCiLaunch(deps).launch({ workflow: 'design', kind: 'start', host: 'claude', issue: 42, workspace: '/work', plugin: PLUGIN })

  assert.deepEqual([launch.ok, launch.reason], [true, 'claude starts the design of #42'])
})

test('a reply has the host resume the run restored on its branch, with what that run may do; a run of the other workflow, or off its branch, is not resumed', async () => {
  const { host, deps } = await delivered({ [MAP]: MERGED_MAP }, { tracked: ['README.md', BRIEF], mode: 'ci', ...PUBLISHING })
  const launch = (request) => createCiLaunch(deps).launch({ kind: 'resume', host: 'claude', workspace: '/work', plugin: PLUGIN, ...request })
  host.git.branchName = 'deliver/issue-42'

  const resumed = await launch({ workflow: 'delivery' })
  assert.deepEqual([resumed.ok, resumed.reason, resumed.args[1], resumed.args.at(-1)], [true, 'claude resumes issue-42', `Use the skraft-deliver skill to resume the active delivery: call skraft_next. The workspace is /work. ${CARE} ${IN_CI.slice('The workspace is /work. '.length)}`, `${CLAUDE_TOOLS},Bash(git rm:*)`])
  assert.deepEqual(launched(await launch({ workflow: 'design' })), { ok: false, program: null, install: null, args: [], code: 'not-this-workflow', reason: 'issue-42 is a delivery run: the design workflow does not resume it' })
  host.git.branchName = 'main'
  assert.equal((await launch({ workflow: 'delivery' })).code, 'not-on-run-branch')
})

test('a CI job gives the publication consent for its repository in the job\'s own skraft-config.local.json, the team\'s file untouched', async () => {
  const { host, deps } = designHost({ ...PUBLISHING, config: { publish: { ...PUBLISHING.config.publish, pullRequest: false } } })
  const team = await host.workspace.read('skraft-config.json')

  assert.deepEqual(await createCiConsent(deps).consent(), { ok: true, reason: 'skraft-config.local.json consents to publish on this repository, and confirms its configuration' })

  const local = JSON.parse(/** @type {string} */ (await host.workspace.read('skraft-config.local.json')))
  assert.deepEqual([local.publish.pullRequest, local.publish.questionVersions.pullRequest, local.publish.draft, local.configurationConfirmed], [true, 2, false, true])
  assert.equal(await host.workspace.read('skraft-config.json'), team)
  assert.equal(await host.workspace.read('.gitignore'), null)
})

test('skraft ci launch prints the package, the program and one argument per line, and nothing for a launch it refuses', async () => {
  const { deps } = designHost(PUBLISHING)
  const run = async (args) => {
    const out = []
    const err = []
    const services = { pluginVersion: () => '2.0.0', workingCopyName: () => 'work', adapters: () => deps, command: () => 'skraft', confirm: async () => null }
    return { code: await runCli(['ci', 'launch', ...args], /** @type {any} */ (services), { out: (line) => out.push(line), err: (line) => err.push(line) }), out, err }
  }
  const common = ['--workflow', 'design', '--kind', 'start', '--workspace', '/work', '--plugin', PLUGIN]

  const started = await run([...common, '--host', 'claude', '--issue', '42'])
  assert.deepEqual([started.code, started.out.slice(0, 4), started.err], [0, ['@anthropic-ai/claude-code@2.1.332', 'claude', '-p', `Use the skraft-design skill to design issue #42 with mode ci. ${IN_CI}`], ['skraft ci launch: ready — claude starts the design of #42']])
  assert.deepEqual(await run([...common, '--host', 'bash', '--issue', '42']), { code: 1, out: [], err: ['skraft ci launch: unknown-host — a run is launched on claude or copilot: the host asked for is neither'] })
})
