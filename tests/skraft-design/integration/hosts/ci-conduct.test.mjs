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

test('the survey reads the boards, the remote and the forge, and appends what it would do to the job\'s summary: here it waits for the design on the way', async (t) => {
  const copy = await repository(t, {
    issues: { 7: {}, 42: {}, 43: {} }, stories: { 7: [42, 43] }, parents: { 42: 7, 43: 7 },
    board: { 7: ['Ready'], 42: ['Backlog', 'Ready'], 43: ['Backlog'] }, branches: ['design/epic-7'], pulls: { 'design/epic-7': [OPEN] },
  })
  const summary = join(copy.root, 'summary.md')
  const { status, stderr, outcome } = run(copy, 'ci-conduct', '--summary', summary)
  assert.equal(status, 0, stderr)
  assert.deepEqual([outcome.ok, outcome.examined], [true, { issues: 3, onBoard: 3, ready: 2 }])
  assert.deepEqual(outcome.cards.map(({ issue, state, decision, reason, launch }) => ({ issue, state, decision, reason, launch })), [
    { issue: 7, state: 'in-progress', decision: 'wait', reason: 'its design is on the way', launch: null },
    { issue: 42, state: 'in-progress', decision: 'wait', reason: 'its design is on the way', launch: null },
  ])
  assert.equal(readFileSync(summary, 'utf8'), outcome.summary)
  assert.match(outcome.summary, /^## skraft conductor \(shadow\)\n\nNothing was launched or moved: this is what the conductor would do\.\n\nExamined: 3 open issues, 3 on a board, 2 in Ready\.\n/)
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
  // The schedule is off until the project turns it on: a wake by the clock starts no job otherwise.
  assert.match(shipped, /\n  survey:\n    if: github\.event_name != 'schedule' \|\| vars\.SKRAFT_CONDUCTOR_SCHEDULE == 'true'\n/)
  assert.match(shipped, /node "\$PLUGIN\/engine\/drivers\/cli\/ci-conduct\.mjs" --summary "\$GITHUB_STEP_SUMMARY"/)
})
