import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { designRepository as repository } from '../support/design-repository.mjs'
import { PLUGIN_ROOT, skraft } from '../support/workspace.mjs'

test('skraft ci install writes the plugin\'s two workflows into the project, word for word, and a check then passes', async (t) => {
  const { cwd } = repository(t)

  const installed = await skraft(cwd, ['ci', 'install'])

  assert.equal(installed.status, 0, installed.stderr)
  for (const name of ['skraft-design.yml', 'skraft-deliver.yml']) {
    assert.equal(readFileSync(join(cwd, '.github', 'workflows', name), 'utf8'), readFileSync(join(PLUGIN_ROOT, 'ci', name), 'utf8'))
    assert.match(installed.stdout, new RegExp(`^\\.github/workflows/${name.replace('.', '\\.')}: written$`, 'm'))
  }
  assert.match(installed.stdout, /^secret SKRAFT_JOURNAL_KEY: 64 hexadecimal characters/m)
  assert.equal((await skraft(cwd, ['ci', 'install', '--check'])).status, 0)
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
