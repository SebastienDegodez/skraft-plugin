import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createCiInstall } from '../../../../plugins/skraft-design/engine/application/architecture/ci-install.mjs'

const FILE = '.github/workflows/skraft-design.yml'
const SHIPPED = '# skraft-design in CI\nname: skraft-design\n\njobs:\n  scope:\n    runs-on: ubuntu-latest\n'

/** A project's working copy, the workflow the plugin ships, and each file the install wrote. */
const project = ({ files = {}, shipped = { 'skraft-design.yml': SHIPPED } } = {}) => {
  const deps = { ...inMemoryDeps(), ciWorkflows: { read: async (name) => shipped[name] ?? null } }
  for (const [path, text] of Object.entries(files)) deps.workspace.files.set(path, text)
  const writes = []
  const write = deps.workspace.write.bind(deps.workspace)
  deps.workspace.write = async (path, text) => { writes.push(path); await write(path, text) }
  return { held: () => deps.workspace.files.get(FILE) ?? null, writes, install: (request) => createCiInstall(deps).install(request) }
}

const told = ({ ok, file, written, code, reason }) => ({ ok, file, written, code, reason })

test('a project with no workflow gets the plugin\'s, word for word, and is told the secrets and the variables it reads', async () => {
  const { held, writes, install } = project()
  const installed = await install()
  assert.deepEqual(told(installed), { ok: true, file: FILE, written: true, code: null, reason: '.github/workflows/skraft-design.yml written' })
  assert.equal(held(), SHIPPED)
  assert.deepEqual(writes, [FILE])
  assert.deepEqual(installed.secrets, [
    { name: 'SKRAFT_DESIGN_JOURNAL_KEY', required: true, purpose: '64 hexadecimal characters (openssl rand -hex 32): the journal is signed with it, so the job that resumes verifies what the pausing job wrote' },
    { name: 'ANTHROPIC_API_KEY', required: true, purpose: 'the key Claude Code runs with; not needed when SKRAFT_HOST is copilot' },
    { name: 'SKRAFT_FORGE_TOKEN', required: false, purpose: 'a token the run pushes, opens its pull request and comments with, so that its pull request starts the project\'s workflows' },
  ])
  assert.deepEqual(installed.variables, [
    { name: 'SKRAFT_HOST', required: false, purpose: 'claude (the default) or copilot: the host that conducts the agents' },
    { name: 'SKRAFT_PLUGIN_REF', required: false, purpose: 'the tag, branch or commit the plugin is taken at; main by default' },
    { name: 'SKRAFT_PLUGIN_REPOSITORY', required: false, purpose: 'the github.com repository the plugin is taken from, when it is a fork' },
  ])
})

test('a project whose workflow is the plugin\'s is left alone, forced or not, whatever line endings its checkout gave it', async () => {
  for (const text of [SHIPPED, SHIPPED.replaceAll('\n', '\r\n')]) {
    const { held, writes, install } = project({ files: { [FILE]: text } })
    for (const request of [undefined, { force: true }]) {
      assert.deepEqual(told(await install(request)), { ok: true, file: FILE, written: false, code: null, reason: '.github/workflows/skraft-design.yml is the plugin\'s' })
    }
    assert.deepEqual([held(), writes], [text, []])
  }
})

test('a workflow the project changed is not replaced, unless the developer forces it', async () => {
  const changed = SHIPPED.replace('ubuntu-latest', 'self-hosted')
  const { held, writes, install } = project({ files: { [FILE]: changed } })
  assert.deepEqual(told(await install()), { ok: false, file: FILE, written: false, code: 'workflow-changed', reason: '.github/workflows/skraft-design.yml differs from the plugin\'s: ci-install --force replaces it' })
  assert.deepEqual([held(), writes], [changed, []])
  assert.deepEqual(told(await install({ force: true })), { ok: true, file: FILE, written: true, code: null, reason: '.github/workflows/skraft-design.yml written' })
  assert.deepEqual([held(), writes], [SHIPPED, [FILE]])
})

test('a check writes nothing: it passes on the plugin\'s workflow, and fails on a missing or a changed one, forced or not', async () => {
  const current = project({ files: { [FILE]: SHIPPED } })
  assert.deepEqual(told(await current.install({ check: true })), { ok: true, file: FILE, written: false, code: null, reason: '.github/workflows/skraft-design.yml is the plugin\'s' })
  const missing = project()
  assert.deepEqual(told(await missing.install({ check: true })), { ok: false, file: FILE, written: false, code: 'workflow-missing', reason: '.github/workflows/skraft-design.yml is missing: ci-install writes it' })
  const changed = project({ files: { [FILE]: `${SHIPPED}# ours\n` } })
  for (const request of [{ check: true }, { check: true, force: true }]) {
    assert.deepEqual(told(await changed.install(request)), { ok: false, file: FILE, written: false, code: 'workflow-changed', reason: '.github/workflows/skraft-design.yml differs from the plugin\'s: ci-install --force replaces it' })
  }
  assert.deepEqual([current.writes, missing.writes, changed.writes, missing.held(), changed.held()], [[], [], [], null, `${SHIPPED}# ours\n`])
})

test('a plugin that ships no workflow installs nothing', async () => {
  const { held, writes, install } = project({ shipped: { 'skraft-deliver.yml': SHIPPED } })
  assert.deepEqual(told(await install()), { ok: false, file: FILE, written: false, code: 'workflow-not-shipped', reason: 'the plugin holds no ci/skraft-design.yml' })
  assert.deepEqual([held(), writes], [null, []])
})
