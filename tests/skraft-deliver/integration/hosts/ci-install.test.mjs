import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const plugin = fileURLToPath(new URL('../../../../plugins/skraft-deliver/', import.meta.url))
const entry = join(plugin, 'engine', 'drivers', 'cli', 'ci-install.mjs')
const shipped = readFileSync(join(plugin, 'ci', 'skraft-deliver.yml'), 'utf8')
const FILE = '.github/workflows/skraft-deliver.yml'

const names = (settings) => settings.map(({ name }) => name).sort()

/** The names a workflow reads from a context, `secrets` or `vars`. */
const read = (workflow, context) => [...new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.([A-Z][A-Z0-9_]*)`, 'g'))].map(([, name]) => name))].sort()

test('the command puts the delivery\'s workflow in a project, and lists the secrets and the variables that workflow reads', async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft deliver install ')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const result = spawnSync(process.execPath, [entry], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: root } })
  const outcome = JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}')
  assert.deepEqual([result.status, outcome.file, outcome.written], [0, FILE, true], result.stderr)
  assert.equal(readFileSync(join(root, FILE), 'utf8'), shipped)
  assert.deepEqual(names(outcome.secrets), read(shipped, 'secrets'))
  assert.deepEqual(names(outcome.variables), read(shipped, 'vars'))
  assert.deepEqual(read(shipped, 'secrets'), ['ANTHROPIC_API_KEY', 'SKRAFT_DELIVER_JOURNAL_KEY', 'SKRAFT_FORGE_TOKEN'])
})
