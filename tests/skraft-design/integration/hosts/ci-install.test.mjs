import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const plugin = fileURLToPath(new URL('../../../../plugins/skraft-design/', import.meta.url))
const entry = join(plugin, 'engine', 'drivers', 'cli', 'ci-install.mjs')
const shipped = readFileSync(join(plugin, 'ci', 'skraft-design.yml'), 'utf8')
const FILE = '.github/workflows/skraft-design.yml'

/** A project's folder, no repository yet, and the executable run in it. */
const project = async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft design install ')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const held = () => (existsSync(join(root, FILE)) ? readFileSync(join(root, FILE), 'utf8') : null)
  const install = (...flags) => {
    const result = spawnSync(process.execPath, [entry, ...flags], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: root } })
    const outcome = JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}')
    return { status: result.status, stderr: result.stderr, outcome, told: [result.status, outcome.code, outcome.file, outcome.written] }
  }
  return { root, held, install }
}

const names = (settings) => settings.map(({ name }) => name).sort()

/** The names a workflow reads from a context, `secrets` or `vars`. */
const read = (workflow, context) => [...new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.([A-Z][A-Z0-9_]*)`, 'g'))].map(([, name]) => name))].sort()

test('the command puts the plugin\'s workflow in a project that has none, and a check then passes', async (t) => {
  const { held, install } = await project(t)
  assert.deepEqual(install('--check').told, [1, 'workflow-missing', FILE, false])
  assert.equal(held(), null)
  const installed = install()
  assert.deepEqual(installed.told, [0, null, FILE, true], installed.stderr)
  assert.equal(held(), shipped)
  assert.deepEqual(install('--check').told, [0, null, FILE, false])
  assert.deepEqual(install().told, [0, null, FILE, false])
})

test('a workflow the project changed fails the check by name and stays as it is until the command is forced', async (t) => {
  const { root, held, install } = await project(t)
  install()
  appendFileSync(join(root, FILE), '# ours\n')
  const checked = install('--check')
  assert.deepEqual(checked.told, [1, 'workflow-changed', FILE, false])
  assert.equal(checked.outcome.reason, '.github/workflows/skraft-design.yml differs from the plugin\'s: ci-install --force replaces it')
  assert.deepEqual(install().told, [1, 'workflow-changed', FILE, false])
  assert.equal(held(), `${shipped}# ours\n`)
  assert.deepEqual(install('--force').told, [0, null, FILE, true])
  assert.equal(held(), shipped)
})

test('the secrets and the variables the command lists are the ones the workflow it writes reads', async (t) => {
  const { install } = await project(t)
  const { outcome } = install()
  assert.deepEqual(names(outcome.secrets), read(shipped, 'secrets'))
  assert.deepEqual(names(outcome.variables), read(shipped, 'vars'))
  assert.deepEqual(read(shipped, 'secrets'), ['ANTHROPIC_API_KEY', 'SKRAFT_DESIGN_JOURNAL_KEY', 'SKRAFT_FORGE_TOKEN'])
})
