import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createConductor } from '../../../../plugins/skraft-design/engine/application/architecture/conduct.mjs'

const FILE = '.github/workflows/skraft-conductor.yml'
const DESIGN = '.github/workflows/skraft-design.yml'
const SHIPPED = '# skraft conductor\nname: skraft-conductor\n\njobs:\n  survey:\n    runs-on: ubuntu-latest\n'

/** A project's working copy, the workflows the plugin ships, and each file the install wrote. */
const project = ({ files = {}, shipped = { 'skraft-conductor.yml': SHIPPED, 'skraft-design.yml': 'name: skraft-design\n' } } = {}) => {
  const deps = { ...inMemoryDeps(), ciWorkflows: { read: async (name) => shipped[name] ?? null } }
  for (const [path, text] of Object.entries(files)) deps.workspace.files.set(path, text)
  const writes = []
  const write = deps.workspace.write.bind(deps.workspace)
  deps.workspace.write = async (path, text) => { writes.push(path); await write(path, text) }
  return { held: (path = FILE) => deps.workspace.files.get(path) ?? null, writes, install: (request) => createConductor(deps).install(request) }
}

const told = ({ ok, file, written, code, reason }) => ({ ok, file, written, code, reason })

test('a project gets the conductor\'s workflow, word for word, beside the design\'s, and is told the secret and the variables it reads', async () => {
  const { held, writes, install } = project({ files: { [DESIGN]: 'the project\'s own\n' } })
  const installed = await install()
  assert.deepEqual(told(installed), { ok: true, file: FILE, written: true, code: null, reason: '.github/workflows/skraft-conductor.yml written' })
  assert.deepEqual([held(), held(DESIGN), writes], [SHIPPED, 'the project\'s own\n', [FILE]])
  assert.deepEqual(installed.secrets, [
    { name: 'SKRAFT_BOARD_TOKEN', required: true, purpose: 'a token that reads the boards (projects) the issues are cards of, and the repository\'s issues and pull requests: the workflow\'s own token reads no board' },
  ])
  assert.deepEqual(installed.variables, [
    { name: 'SKRAFT_CONDUCTOR_MODE', required: false, purpose: 'act: the conductor launches what the cards in Ready ask; shadow, the default: it only says what it would' },
    { name: 'SKRAFT_CONDUCTOR_PAUSED', required: false, purpose: 'true: the conductor launches nothing, and still says what it would' },
    { name: 'SKRAFT_CONDUCTOR_DAILY_LAUNCHES', required: false, purpose: 'the designs and deliveries started in a day (UTC), whoever starts them, from 1 to 100; 5 by default' },
    { name: 'SKRAFT_CONDUCTOR_RUNNING_RUNS', required: false, purpose: 'the designs and deliveries going at once, from 1 to 100; 2 by default' },
    { name: 'SKRAFT_PLUGIN_REF', required: false, purpose: 'the tag, branch or commit the plugin is taken at; main by default' },
    { name: 'SKRAFT_PLUGIN_REPOSITORY', required: false, purpose: 'the github.com repository the plugin is taken from, when it is a fork' },
  ])
  assert.deepEqual(told(await install()), { ok: true, file: FILE, written: false, code: null, reason: '.github/workflows/skraft-conductor.yml is the plugin\'s' })
})

test('a conductor\'s workflow the project changed, or does not hold, is named with the command that writes it', async () => {
  const changed = SHIPPED.replace('ubuntu-latest', 'self-hosted')
  const { held, writes, install } = project({ files: { [FILE]: changed } })
  assert.deepEqual(told(await install()), { ok: false, file: FILE, written: false, code: 'workflow-changed', reason: '.github/workflows/skraft-conductor.yml differs from the plugin\'s: ci-conduct-install --force replaces it' })
  assert.deepEqual([held(), writes], [changed, []])
  assert.deepEqual(told(await install({ force: true })), { ok: true, file: FILE, written: true, code: null, reason: '.github/workflows/skraft-conductor.yml written' })
  assert.equal(held(), SHIPPED)
  const none = project()
  assert.deepEqual(told(await none.install({ check: true })), { ok: false, file: FILE, written: false, code: 'workflow-missing', reason: '.github/workflows/skraft-conductor.yml is missing: ci-conduct-install writes it' })
  assert.deepEqual(none.writes, [])
  assert.deepEqual(told(await project({ shipped: {} }).install()), { ok: false, file: FILE, written: false, code: 'workflow-not-shipped', reason: 'the plugin holds no ci/skraft-conductor.yml' })
})
