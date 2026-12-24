import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { designForge, HOST, REPOSITORY } from '../support/design-forge.mjs'
import { git, PLUGIN_ROOT, skraft } from '../support/workspace.mjs'

const OPEN = (head) => ({ repo: `${HOST}/${REPOSITORY}`, number: 60, url: `https://${HOST}/${REPOSITORY}/pull/60`, state: 'OPEN', head, body: '' })
/** Now, as GitHub writes when a run was created. */
const today = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z')
/** The options the workflow passes, each repository variable empty when the project sets none. */
const RAILS = ['--mode', '', '--ready-by', '', '--paused', '', '--daily-launches', '', '--running-runs', '']

/**
 * A working copy of the default branch whose pushes go to a bare repository beside it, which
 * holds the run branches given, and the fake gh of the forge, first on this process's PATH.
 * @param {import('node:test').TestContext} t @param {{ issues?: object, branches?: string[], state?: object }} [given]
 */
const forge = (t, { issues = { 42: {} }, branches = [], state = {} } = {}) => {
  const made = designForge(t, { first: true, issues })
  git(made.root, 'init', '-q', '--bare', 'remote.git')
  git(made.cwd, 'config', 'remote.origin.pushurl', join(made.root, 'remote.git'))
  for (const branch of branches) git(made.cwd, 'push', '-q', join(made.root, 'remote.git'), `HEAD:refs/heads/${branch}`)
  made.set(state)
  return { ...made, ci: async (...args) => skraft(made.cwd, ['ci', ...args], { env: made.env }) }
}

const json = async (copy, ...args) => {
  const done = await copy.ci(...args, '--json')
  return { ...done, outcome: JSON.parse(done.stdout) }
}

test('skraft ci design-state: a story is being designed while the run of a parent two levels above is on the remote, its pull request open', async (t) => {
  const copy = forge(t, { branches: ['design/epic-3', 'design/issue-421', 'deliver/issue-42'], state: { parents: { 42: 7, 7: 3 }, pulls: [OPEN('design/epic-3')] } })

  const { status, stderr, outcome } = await json(copy, 'design-state', '--issue', '42')

  assert.equal(status, 0, stderr)
  assert.deepEqual(outcome, { ok: true, issue: 42, state: 'in-progress', branch: 'design/epic-3', contexts: [], stories: [], reason: 'the design run on design/epic-3 is on the way: its pull request #60 is open' })
  assert.equal((await copy.ci('design-state', '--issue', '42')).stdout, '#42: in-progress — the design run on design/epic-3 is on the way: its pull request #60 is open\n')
})

test('skraft ci design-state: an epic answers for its open stories, each read on the forge; a closed issue is delivered', async (t) => {
  const copy = forge(t, { issues: { 7: { children: [42, 43, 44] }, 42: {}, 43: {}, 44: { state: 'CLOSED' } }, branches: ['design/epic-7'], state: { parents: { 42: 7, 43: 7, 44: 7 } } })

  const epic = await json(copy, 'design-state', '--issue', '7')
  assert.deepEqual(epic.outcome, { ok: true, issue: 7, state: 'in-progress', branch: 'design/epic-7', contexts: [], stories: [{ issue: 42, state: 'in-progress' }, { issue: 43, state: 'in-progress' }], reason: 'open stories of #7: #42 in-progress, #43 in-progress' }, epic.stderr)

  assert.deepEqual((await json(copy, 'design-state', '--issue', '44')).outcome, { ok: true, issue: 44, state: 'delivered', branch: null, contexts: [], stories: [], reason: '#44 is closed' })
})

test('skraft ci design-state: parents the forge does not give fail the job with a fixed reason and none of what gh printed; an issue that is no number is a usage error', async (t) => {
  const copy = forge(t, { state: { parents: null } })

  const { status, stdout, stderr, outcome } = await json(copy, 'design-state', '--issue', '42')

  assert.deepEqual([status, outcome], [1, { ok: false, code: 'hierarchy-unreadable', reason: 'GitHub did not return the parents of issue #42.' }])
  assert.doesNotMatch(`${stdout}${stderr}`, /SECRET-STDERR/)
  for (const issue of ['7; echo yes', '']) assert.equal((await copy.ci('design-state', '--issue', issue)).status, 2)
})

test('skraft ci conduct: the survey reads the boards, their Design field, the remote and the runs, and says what it would do: the epic waits for its design on the way, a story whose Design field is unknown is blocked', async (t) => {
  const copy = forge(t, {
    issues: { 7: { children: [42, 43] }, 42: {}, 43: {} }, branches: ['design/epic-7'],
    state: { parents: { 42: 7, 43: 7 }, pulls: [OPEN('design/epic-7')], board: [{ number: 7, statuses: ['Ready'] }, { number: 42, statuses: ['Backlog', 'Ready'], design: 'later' }, { number: 43, statuses: ['Backlog'] }], runs: { 'skraft-design.yml': [{ created_at: today(), status: 'in_progress', display_title: 'skraft-design' }] } },
  })

  const { status, stderr, outcome } = await json(copy, 'conduct', ...RAILS.with(7, '3'))

  assert.equal(status, 0, stderr)
  assert.deepEqual([outcome.ok, outcome.examined, outcome.rails, outcome.launched], [true, { issues: 3, onBoard: 3, ready: 2 }, { paused: false, dailyLaunches: 3, runningRuns: 2 }, { today: 1, running: 1 }])
  assert.deepEqual(outcome.cards.map(({ issue, state, decision, reason, launch }) => ({ issue, state, decision, reason, launch })), [
    { issue: 7, state: 'in-progress', decision: 'wait', reason: 'its design is on the way', launch: null },
    { issue: 42, state: 'in-progress', decision: 'blocked', reason: 'its Design field is none of auto, full or light', launch: null },
  ])
  const shown = await copy.ci('conduct', ...RAILS.with(7, '3'))
  assert.equal(shown.stdout, `${outcome.summary}\n`)
  assert.match(outcome.summary, /^## skraft conductor \(shadow\)\n\nNothing was launched or moved: this is what the conductor would do\.\n\nExamined: 3 open issues, 3 on a board, 2 in Ready\.\nLaunches: 1 today, 3 at most a day; 1 running, 2 at most at once\.\n/)
})

test('skraft ci conduct --ready-by labels: with no board, an epic whose open stories all carry skraft/ready is examined, its design on the way; another waits for its story', async (t) => {
  const ready = ['skraft/ready']
  const copy = forge(t, {
    issues: { 7: { children: [42, 43] }, 42: {}, 43: {} }, branches: ['design/epic-7'],
    state: { parents: { 42: 7, 43: 7 }, pulls: [OPEN('design/epic-7')], open: [{ number: 7 }, { number: 42, parent: 7, labels: ready }, { number: 43, parent: 7, labels: ready }, { number: 8 }, { number: 44, parent: 8, labels: ready }, { number: 45, parent: 8 }] },
  })

  const { status, stderr, outcome } = await json(copy, 'conduct', ...RAILS.with(3, 'labels'))

  assert.equal(status, 0, outcome.reason ?? stderr)
  assert.deepEqual(outcome.examined, { issues: 6, epics: 2, complete: 1 })
  assert.deepEqual(outcome.cards.map(({ issue, decision, reason }) => [issue, decision, reason]), [[7, 'wait', 'its design is on the way'], [8, 'wait', '1 of its 2 open stories is ready, not #45']])
})

test('skraft ci conduct: boards the forge does not give fail the job, in shadow as acting, with none of what gh printed; a guard rail set wrong fails before the forge is asked', async (t) => {
  const copy = forge(t)

  const shadow = await json(copy, 'conduct')
  assert.deepEqual([shadow.status, shadow.outcome.code, shadow.outcome.summary], [1, 'board-unreadable', `## skraft conductor (shadow)\n\nNothing was surveyed: ${shadow.outcome.reason}\n`])
  assert.doesNotMatch(`${shadow.stdout}${shadow.stderr}`, /SECRET-STDERR/)
  const acting = await json(copy, 'conduct', ...RAILS.with(1, 'act'))
  assert.equal(acting.outcome.summary, `## skraft conductor\n\nNothing was surveyed: ${acting.outcome.reason}\n`)

  const calls = copy.calls().length
  const wrong = await json(copy, 'conduct', ...RAILS.with(5, 'yes'))
  assert.deepEqual([wrong.status, wrong.outcome.code, wrong.outcome.reason], [1, 'invalid-request', 'SKRAFT_CONDUCTOR_PAUSED is true, false or empty.'])
  assert.equal(copy.calls().length, calls)
})

const read = (workflow, context) => [...new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.([A-Z][A-Z0-9_]*)`, 'g'))].map(([, name]) => name))].sort()

test('skraft ci install conductor writes the conductor\'s workflow, word for word, and lists the secret and the variables it reads: run by hand only, its step a ci command the engine has', async (t) => {
  const copy = forge(t)
  const shipped = readFileSync(join(PLUGIN_ROOT, 'ci', 'skraft-conductor.yml'), 'utf8')

  assert.equal((await copy.ci('install', 'conductor', '--check')).status, 1)
  const installed = await copy.ci('install', 'conductor', '--json')
  const outcome = JSON.parse(installed.stdout)

  assert.deepEqual([installed.status, outcome.files], [0, [{ file: '.github/workflows/skraft-conductor.yml', state: 'written' }]], installed.stderr)
  assert.equal(readFileSync(join(copy.cwd, '.github', 'workflows', 'skraft-conductor.yml'), 'utf8'), shipped)
  assert.deepEqual([outcome.secrets.map(({ name }) => name).sort(), outcome.variables.map(({ name }) => name).sort()], [read(shipped, 'secrets'), read(shipped, 'vars')])
  assert.deepEqual(read(shipped, 'secrets'), ['SKRAFT_BOARD_TOKEN'])
  assert.match(shipped, /\non:\n  workflow_dispatch:\n\n/)
  assert.doesNotMatch(shipped, /^\s*(schedule|cron):/m)
  assert.match(shipped, /\n        run: node "\$SKRAFT" ci conduct --mode "\$MODE" --ready-by "\$READY_BY" --paused "\$PAUSED" --daily-launches "\$DAILY_LAUNCHES" --running-runs "\$RUNNING_RUNS" >> "\$GITHUB_STEP_SUMMARY"\n/)
  assert.match(shipped, /\n      actions: write\n/)
  // The workflows it launches title their runs as it reads them, by the issue they were launched with.
  assert.match(readFileSync(join(PLUGIN_ROOT, 'ci', 'skraft-design.yml'), 'utf8'), /\nrun-name: "\$\{\{ github\.event_name == 'workflow_dispatch' && \(inputs\.epic && format\('skraft-design epic #\{0\}', inputs\.epic\) \|\| format\('skraft-design issue #\{0\}', inputs\.issue\)\) \|\| 'skraft-design' \}\}"\n/)
  assert.match(readFileSync(join(PLUGIN_ROOT, 'ci', 'skraft-deliver.yml'), 'utf8'), /\nrun-name: "\$\{\{ github\.event_name == 'workflow_dispatch' && format\('skraft-deliver issue #\{0\}', inputs\.issue\) \|\| 'skraft-deliver' \}\}"\n/)
  assert.equal((await copy.ci('install', 'conductor', '--check')).status, 0)
})
