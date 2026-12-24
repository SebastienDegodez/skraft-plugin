import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runCli, USAGE } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'
import { readPluginVersion } from '../../../../plugins/skraft-framework/engine/infrastructure/plugin-manifest.mjs'

// Same behaviour as version.test.mjs, run in the test process so mutation testing sees it.
const PLUGIN_JSON = new URL('../../../../plugins/skraft-framework/plugin.json', import.meta.url)

const unused = () => { throw new Error('no adapter is needed') }

const consoleOf = () => {
  const lines = { out: [], err: [] }
  return { lines, console: { out: (line) => lines.out.push(line), err: (line) => lines.err.push(line) } }
}

test('--version answers the version recorded in plugin.json', async () => {
  const { lines, console } = consoleOf()
  const code = await runCli(['--version'], { pluginVersion: () => readPluginVersion(PLUGIN_JSON), adapters: unused }, console)

  assert.equal(code, 0)
  assert.deepEqual(lines.out, [JSON.parse(readFileSync(PLUGIN_JSON, 'utf8')).version])
  assert.deepEqual(lines.err, [])
})

test('an unknown command or a malformed option prints the usage on stderr and exits 2, touching nothing', async () => {
  for (const args of [
    ['deploy'], ['status', '--verbose'], ['status', '--json', '--json'], ['gate', '--touched'], ['gate', '--all', '--all'], ['precheck', '--all'], ['precheck', '--json', '--json'],
    ['journal'], ['journal', 'adopt', '--force'], ['journal', 'rotate'], ['journal', 'show', '--last'], ['journal', 'show', '--last', '0'], ['journal', 'show', '--all'], ['mcp', '--stdio'],
    ['doctor', '--fix'], ['doctor', '--base'], ['doctor', '--base', 'main', '--base', 'develop'], ['init', '--add'], ['init', '--force'],
    ['commands'], ['commands', '--yaml'], ['commands', '--json', '--json'], ['review'], ['review', '--pr'], ['review', '--pr', '0'], ['review', '--pr', 'twelve'], ['review', '--pr', '12', '--force'],
  ]) {
    const { lines, console } = consoleOf()
    const code = await runCli(args, { pluginVersion: () => '0.0.0', adapters: unused }, console)

    assert.deepEqual({ args, code, out: lines.out, err: lines.err }, { args, code: 2, out: [], err: [USAGE] })
  }
  assert.deepEqual(USAGE.split('\n').map((line) => line.trim().split(/\s{2,}/)[0]), [
    'usage: skraft --version',
    'skraft init [--add <folder>]...',
    'skraft init <slug> [--issue <number>] [--title <text>] [--base <ref>] [--from-artifacts]',
    'skraft design (--issue <number> | --epic <number>) [--mode interactive|ci] [--json]',
    'skraft deliver --issue <number> [--mode interactive|ci] [--json]',
    'skraft status [--json]',
    'skraft report [--json]',
    'skraft decide [<key>] <answer> [--reason <text>]',
    'skraft publish',
    'skraft ci reply --author <login> --comment-file <path> [--json]',
    'skraft ci scope --workflow design|delivery --event <name> [--issue <n>] [--epic <n>] [--author <login> --number <n> --comment-file <path> [--pull-request]]',
    'skraft ci check [--json]',
    'skraft ci keep',
    'skraft ci restore --branch <branch>',
    'skraft ci install [pr-checks | conductor] [--check] [--force] [--json]',
    'skraft ci consent',
    'skraft ci launch --workflow design|delivery --kind start|resume --host claude|copilot [--issue <n>] [--epic <n>] --workspace <path> --plugin <path>',
    'skraft ci tests --base <branch> [--json]',
    'skraft ci scenarios --base <branch> [--json]',
    'skraft ci messages --pull-request <n> [--json]',
    'skraft ci conduct [--mode shadow|act] [--ready-by board|labels] [--paused true|false] [--daily-launches <n>] [--running-runs <n>] [--json]',
    'skraft ci design-state --issue <n> [--json]',
    'skraft draft [--json]',
    'skraft journal show [--last <n>] [--json]',
    'skraft journal adopt [--pr <number>]',
    'skraft migrate [--dry-run] [--json]',
    'skraft next [--json]',
    'skraft record [--json]',
    'skraft precheck [--json]',
    'skraft doctor [--json]',
    'skraft review --pr <number> [--publish] [--record] [--json]',
    'skraft workflow eject [review | design | delivery]',
    'skraft workflow check [design | delivery] [--json]',
    'skraft workflow diff [design | delivery] [--json]',
    'skraft commands --json',
    'skraft mcp',
  ])
})

test('commands --json lists every usage line as data: the help of the skraft command and the usage come from one table', async () => {
  const { lines, console } = consoleOf()
  const code = await runCli(['commands', '--json'], { pluginVersion: () => '0.0.0', adapters: unused }, console)
  const listed = JSON.parse(lines.out.join('\n'))

  assert.equal(code, 0)
  assert.equal(listed.schema, 1)
  assert.deepEqual(
    listed.commands.map(({ command, synopsis }) => `skraft ${[command, synopsis].filter(Boolean).join(' ')}`),
    USAGE.split('\n').map((line) => line.replace(/^usage: /, '').trim().split(/\s{2,}/)[0]),
  )
  assert.deepEqual(listed.commands.find(({ command }) => command === 'decide'), {
    command: 'decide', synopsis: '[<key>] <answer> [--reason <text>]', summary: 'answer the question the active pipeline waits on',
  })
  assert.deepEqual(listed.commands.find(({ command }) => command === 'precheck'), {
    command: 'precheck', synopsis: '[--json]', summary: 'run, inside the open attempt, the mechanical checks the engine runs on its submission, and keep what it read',
  })
  assert.deepEqual(listed.commands.filter(({ command }) => command === 'workflow').map(({ synopsis }) => synopsis), ['eject [review | design | delivery]', 'check [design | delivery] [--json]', 'diff [design | delivery] [--json]'])
  assert.deepEqual(lines.err, [])
})
