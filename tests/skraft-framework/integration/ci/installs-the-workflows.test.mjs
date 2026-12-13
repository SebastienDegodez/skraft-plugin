import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { designRepository as repository } from '../support/design-repository.mjs'
import { PLUGIN_ROOT, skraft } from '../support/workspace.mjs'

/** The names a workflow reads in that context, `secrets` or `vars`, sorted. @param {string} workflow @param {string} context */
const read = (workflow, context) => [...new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.([A-Z][A-Z0-9_]*)`, 'g'))].map(([, name]) => name))].sort()

test('skraft ci install writes the plugin\'s two workflows into the project, word for word, lists the secrets and the variables they read, and a check then passes', async (t) => {
  const { cwd } = repository(t)

  const installed = await skraft(cwd, ['ci', 'install'])

  assert.equal(installed.status, 0, installed.stderr)
  for (const name of ['skraft-design.yml', 'skraft-deliver.yml']) {
    assert.equal(readFileSync(join(cwd, '.github', 'workflows', name), 'utf8'), readFileSync(join(PLUGIN_ROOT, 'ci', name), 'utf8'))
    assert.match(installed.stdout, new RegExp(`^\\.github/workflows/${name.replace('.', '\\.')}: written$`, 'm'))
  }
  assert.match(installed.stdout, /^secret SKRAFT_JOURNAL_KEY: 64 hexadecimal characters/m)
  const listed = JSON.parse((await skraft(cwd, ['ci', 'install', '--json'])).stdout)
  const shipped = ['skraft-design.yml', 'skraft-deliver.yml'].map((name) => readFileSync(join(PLUGIN_ROOT, 'ci', name), 'utf8')).join('\n')
  assert.deepEqual([listed.secrets.map(({ name }) => name).sort(), listed.variables.map(({ name }) => name).sort()], [read(shipped, 'secrets'), read(shipped, 'vars')])
  assert.equal((await skraft(cwd, ['ci', 'install', '--check'])).status, 0)
})

test('no workflow the plugin ships has a plain value whose expression a # would cut', () => {
  for (const name of readdirSync(join(PLUGIN_ROOT, 'ci')).filter((file) => file.endsWith('.yml'))) {
    const lines = readFileSync(join(PLUGIN_ROOT, 'ci', name), 'utf8').split('\n')
    assert.deepEqual(lines.filter((line) => /^\s*[\w-]+: \$\{\{.* #/.test(line)), [], name)
  }
})

test('each step of a shipped workflow runs a ci command the engine has', async () => {
  const { stdout } = await skraft(PLUGIN_ROOT, ['commands', '--json'])
  const commands = JSON.parse(stdout).commands.filter(({ command }) => command === 'ci').map(({ synopsis }) => synopsis.split(' ')[0])
  for (const name of ['skraft-design.yml', 'skraft-deliver.yml']) {
    const steps = [...readFileSync(join(PLUGIN_ROOT, 'ci', name), 'utf8').matchAll(/node "\$SKRAFT" ci (\w+)/g)].map(([, action]) => action)
    assert.deepEqual([...new Set(steps)].sort(), ['check', 'consent', 'keep', 'launch', 'reply', 'restore', 'scope'], name)
    for (const action of steps) assert.ok(commands.includes(action), `${name}: ci ${action}`)
  }
})
