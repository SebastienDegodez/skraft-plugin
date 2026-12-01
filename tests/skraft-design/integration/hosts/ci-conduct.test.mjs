import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { repository } from '../support/forge-on-disk.mjs'

const plugin = fileURLToPath(new URL('../../../../plugins/skraft-design/', import.meta.url))
const shipped = readFileSync(join(plugin, 'ci', 'skraft-conductor.yml'), 'utf8')
const FILE = '.github/workflows/skraft-conductor.yml'

/** One of the conductor's two executables run in the working copy, and the one JSON line it prints. */
const run = ({ work, env }, command, ...args) => {
  const result = spawnSync(process.execPath, [join(plugin, 'engine', 'drivers', 'cli', `${command}.mjs`), ...args], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stderr: result.stderr, stdout: result.stdout, outcome: JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}') }
}

const OPEN = { number: 60, url: 'https://github.com/acme/shop/pull/60', state: 'OPEN', body: '' }
/** Now, as GitHub writes when a run was created. */
const today = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z')
/** The options the workflow passes, each repository variable empty when the project sets none. */
const RAILS = ['--mode', '', '--paused', '', '--daily-launches', '', '--running-runs', '']

test('the survey reads the boards, the remote and the forge, and appends what it would do to the job\'s summary: here it waits for the design on the way', async (t) => {
  const copy = await repository(t, {
    issues: { 7: {}, 42: {}, 43: {} }, stories: { 7: [42, 43] }, parents: { 42: 7, 43: 7 },
    board: { 7: ['Ready'], 42: ['Backlog', 'Ready'], 43: ['Backlog'] }, branches: ['design/epic-7'], pulls: { 'design/epic-7': [OPEN] },
    runs: { 'skraft-design.yml': [{ created_at: today(), status: 'in_progress' }] },
  })
  const summary = join(copy.root, 'summary.md')
  const { status, stderr, outcome } = run(copy, 'ci-conduct', '--summary', summary, ...RAILS.with(5, '3'))
  assert.equal(status, 0, stderr)
  assert.deepEqual([outcome.ok, outcome.examined, outcome.rails, outcome.launched], [true, { issues: 3, onBoard: 3, ready: 2 }, { paused: false, dailyLaunches: 3, runningRuns: 2 }, { today: 1, running: 1 }])
  assert.deepEqual(outcome.cards.map(({ issue, state, decision, reason, launch }) => ({ issue, state, decision, reason, launch })), [
    { issue: 7, state: 'in-progress', decision: 'wait', reason: 'its design is on the way', launch: null },
    { issue: 42, state: 'in-progress', decision: 'wait', reason: 'its design is on the way', launch: null },
  ])
  assert.equal(readFileSync(summary, 'utf8'), outcome.summary)
  assert.match(outcome.summary, /^## skraft conductor \(shadow\)\n\nNothing was launched or moved: this is what the conductor would do\.\n\nExamined: 3 open issues, 3 on a board, 2 in Ready\.\nLaunches: 1 today, 3 at most a day; 1 running, 2 at most at once\.\n/)
  assert.match(outcome.summary, /\n\| #42 \| in-progress: the design run on design\/epic-7 is on the way: its pull request #60 is open \| wait \| its design is on the way \|\n$/)
})

test('boards the forge does not give fail the job; the summary says why, with none of what gh printed', async (t) => {
  const copy = await repository(t, { board: null })
  const summary = join(copy.root, 'summary.md')
  const { status, stdout, stderr, outcome } = run(copy, 'ci-conduct', '--summary', summary)
  assert.equal(status, 1)
  assert.deepEqual([outcome.ok, outcome.code, outcome.reason], [false, 'board-unreadable', 'GitHub did not return the boards of the open issues: the token gh uses must read projects (scope read:project).'])
  assert.equal(readFileSync(summary, 'utf8'), `## skraft conductor (shadow)\n\nNothing was surveyed: ${outcome.reason}\n`)
  assert.doesNotMatch(`${stdout}${stderr}`, /SECRET-STDERR/)
})

test('the mode the repository sets reaches the survey: acting, its summary says it is no shadow', async (t) => {
  const copy = await repository(t, { board: null })
  const summary = join(copy.root, 'summary.md')
  const { status, outcome } = run(copy, 'ci-conduct', '--summary', summary, ...RAILS.with(1, 'act'))
  assert.deepEqual([status, outcome.code], [1, 'board-unreadable'])
  assert.equal(readFileSync(summary, 'utf8'), `## skraft conductor\n\nNothing was surveyed: ${outcome.reason}\n`)
})

test('a guard rail the repository sets wrong fails the job before the forge is asked, and the summary names the variable', async (t) => {
  const copy = await repository(t, { board: null })
  const summary = join(copy.root, 'summary.md')
  const { status, outcome } = run(copy, 'ci-conduct', '--summary', summary, ...RAILS.with(3, 'yes'))
  assert.deepEqual([status, outcome.code, outcome.reason], [1, 'invalid-request', 'SKRAFT_CONDUCTOR_PAUSED is true, false or empty.'])
  assert.equal(readFileSync(summary, 'utf8'), '## skraft conductor (shadow)\n\nNothing was surveyed: SKRAFT_CONDUCTOR_PAUSED is true, false or empty.\n')
})

const names = (settings) => settings.map(({ name }) => name).sort()

/** The names a workflow reads from a context, `secrets` or `vars`. */
const read = (workflow, context) => [...new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.([A-Z][A-Z0-9_]*)`, 'g'))].map(([, name]) => name))].sort()

test('the install command puts the conductor\'s workflow in a project, and lists the secret and the variables that workflow reads', async (t) => {
  const copy = await repository(t)
  const held = () => (existsSync(join(copy.work, FILE)) ? readFileSync(join(copy.work, FILE), 'utf8') : null)
  assert.deepEqual([run(copy, 'ci-conduct-install', '--check').status, held()], [1, null])
  const { status, stderr, outcome } = run(copy, 'ci-conduct-install')
  assert.deepEqual([status, outcome.code, outcome.file, outcome.written], [0, null, FILE, true], stderr)
  assert.equal(held(), shipped)
  assert.equal(run(copy, 'ci-conduct-install', '--check').status, 0)
  assert.deepEqual([names(outcome.secrets), names(outcome.variables)], [read(shipped, 'secrets'), read(shipped, 'vars')])
  assert.deepEqual(read(shipped, 'secrets'), ['SKRAFT_BOARD_TOKEN'])
  // Only a person starts it: no schedule, no other trigger.
  assert.match(shipped, /\non:\n  workflow_dispatch:\n\n/)
  assert.doesNotMatch(shipped, /^\s*(schedule|cron):/m)
  assert.match(shipped, /node "\$PLUGIN\/engine\/drivers\/cli\/ci-conduct\.mjs" --summary "\$GITHUB_STEP_SUMMARY" --mode "\$MODE" --paused "\$PAUSED" --daily-launches "\$DAILY_LAUNCHES" --running-runs "\$RUNNING_RUNS"\n/)
  for (const [option, variable] of [['MODE', 'SKRAFT_CONDUCTOR_MODE'], ['PAUSED', 'SKRAFT_CONDUCTOR_PAUSED'], ['DAILY_LAUNCHES', 'SKRAFT_CONDUCTOR_DAILY_LAUNCHES'], ['RUNNING_RUNS', 'SKRAFT_CONDUCTOR_RUNNING_RUNS']]) assert.match(shipped, new RegExp(`\\n          ${option}: \\$\\{\\{ vars\\.${variable} \\}\\}\\n`))
  // The runs of the workflows it launches are read, and started, with the workflow's own token too.
  assert.match(shipped, /\n      actions: write\n/)
  // The workflows it launches title their runs as it reads them, by the issue they were launched with.
  const launched = (plugin, file) => readFileSync(fileURLToPath(new URL(`../../../../plugins/${plugin}/ci/${file}`, import.meta.url)), 'utf8')
  // Double-quoted: in a plain YAML value, the ` #` of `issue #{0}` would open a comment and cut the expression.
  assert.match(launched('skraft-design', 'skraft-design.yml'), /\nrun-name: "\$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.epic && format\('skraft-design epic #\{0\}', inputs\.epic\) \|\| format\('skraft-design issue #\{0\}', inputs\.issue\)\) \|\| 'skraft-design' \}\}"\n/)
  assert.match(launched('skraft-deliver', 'skraft-deliver.yml'), /\nrun-name: "\$\{\{ github\.event_name == 'workflow_dispatch' && format\('skraft-deliver issue #\{0\}', inputs\.issue\) \|\| 'skraft-deliver' \}\}"\n/)
  // No workflow the plugins ship has a plain value whose expression a ` #` would cut.
  for (const [plugin, file] of [['skraft-design', 'skraft-design.yml'], ['skraft-design', 'skraft-conductor.yml'], ['skraft-deliver', 'skraft-deliver.yml'], ['skraft-deliver', 'skraft-pr-tests.yml'], ['skraft-deliver', 'skraft-pr-messages.yml']]) {
    assert.deepEqual(launched(plugin, file).split('\n').filter((line) => /^\s*[\w-]+: \$\{\{.* #/.test(line)), [], file)
  }
})
