import { test } from 'node:test'
import assert from 'node:assert/strict'
import { repository } from '../support/designed-repository.mjs'
import { createConductor } from '../../../../plugins/skraft-design/engine/application/architecture/conduct.mjs'
import { createWorkflowRuns } from '../../../../plugins/skraft-design/engine/infrastructure/architecture/workflow-runs.mjs'

const run = (created_at, status = 'completed', display_title = 'skraft-design') => ({ created_at, status, display_title })
const page = (...runs) => ({ total_count: runs.length, workflow_runs: runs })
const NOT_INSTALLED = [{ message: 'Not Found', documentation_url: 'https://docs.github.com/rest/actions/workflow-runs#list-workflow-runs-for-a-workflow', status: '404' }]
const refusedFor = (reason) => ({ ok: false, code: 'runs-unreadable', reason, summary: `## skraft conductor (shadow)\n\nNothing was surveyed: ${reason}\n` })

/**
 * A survey on 2026-12-01 whose runs are read by the real adapter through a gh that prints, for
 * each workflow, its answer (pages as JSON, or a text as it is), and fails for those in `failing`;
 * a gh that does not start when `started` is false.
 * where: what the remote names, null for nothing.
 */
const conductor = ({ answers = {}, failing = [], started = true, refused = [], where = { host: 'github.com', repository: 'acme/shop' } } = {}) => {
  const { deps } = repository({ issues: { 42: {}, 43: {}, 44: {} } })
  const calls = []
  const commandRunner = { run: async ({ argv, timeoutMs }) => {
    calls.push(argv)
    assert.ok(timeoutMs > 0)
    if (argv[1] === 'workflow') return { started: true, exitCode: refused.includes(argv.at(-1)) ? 1 : 0, stdout: '', stderr: refused.includes(argv.at(-1)) ? 'HTTP 403: SECRET' : '' }
    const workflow = argv.at(-1).split('/')[5]
    const answer = answers[workflow] ?? [page()]
    return { started, exitCode: failing.includes(workflow) ? 1 : 0, stdout: typeof answer === 'string' ? answer : JSON.stringify(answer), stderr: failing.includes(workflow) ? 'gh: SECRET' : '' }
  } }
  const workflowRuns = createWorkflowRuns({ commandRunner, codeHost: { repository: async () => where } })
  const board = { cards: async () => ({ ok: true, cards: [42, 43, 44].map((issue) => ({ issue, statuses: ['Ready'] })) }) }
  return { calls, survey: (request) => createConductor({ ...deps, board, workflowRuns, clock: { now: () => new Date('2026-12-01T09:00:00Z') } }).survey(request) }
}

test('the runs of both workflows since the day before are read page after page: what started today counts, what is not completed is still going', async () => {
  const { calls, survey } = conductor({
    answers: {
      'skraft-design.yml': [page(run('2026-12-01T08:00:00Z', 'in_progress'), run('2026-11-30T22:00:00Z', 'queued')), page(run('2026-11-30T10:00:00Z'))],
      'skraft-deliver.yml': [page(run('2026-12-01T00:00:00Z', 'waiting'), run('2026-12-01T01:00:00Z'))],
    },
    where: { host: 'git.acme.test', repository: 'acme/shop' },
  })
  const surveyed = await survey({ runningRuns: '5' })
  assert.deepEqual([surveyed.ok, surveyed.launched], [true, { today: 3, running: 3 }])
  assert.deepEqual(surveyed.cards.map(({ decision }) => decision), ['deliver', 'deliver', 'held'])
  assert.deepEqual(calls, ['skraft-design.yml', 'skraft-deliver.yml'].map((workflow) => ['gh', 'api', '--hostname=git.acme.test', '--paginate', '--slurp', `repos/acme/shop/actions/workflows/${workflow}/runs?per_page=100&created=>=2026-11-30`]))
})

test('a workflow the project does not hold has no run', async () => {
  const surveyed = await conductor({ answers: { 'skraft-deliver.yml': NOT_INSTALLED }, failing: ['skraft-deliver.yml'] }).survey()
  assert.deepEqual([surveyed.ok, surveyed.launched], [true, { today: 0, running: 0 }])
})

test('runs the forge does not give are no runs read: the survey is refused, with none of what gh printed', async () => {
  const UNREAD = refusedFor('GitHub did not return the runs of skraft-design.yml.')
  assert.deepEqual(await conductor({ answers: { 'skraft-design.yml': [{ message: 'Bad credentials', status: '401' }] }, failing: ['skraft-design.yml'] }).survey(), UNREAD)
  // A gh that fails is not believed, even when what it printed reads as runs.
  assert.deepEqual(await conductor({ failing: ['skraft-design.yml'] }).survey(), UNREAD)
  assert.deepEqual(await conductor({ started: false }).survey(), UNREAD)
  assert.deepEqual(await conductor({ answers: { 'skraft-design.yml': [NOT_INSTALLED[0], page()] }, failing: ['skraft-design.yml'] }).survey(), UNREAD)
  for (const answer of ['not JSON', [], {}, [page(), { workflow_runs: null }]]) assert.deepEqual(await conductor({ answers: { 'skraft-design.yml': answer } }).survey(), UNREAD)
  assert.deepEqual(await conductor({ answers: { 'skraft-deliver.yml': 'not JSON' } }).survey(), refusedFor('GitHub did not return the runs of skraft-deliver.yml.'))
  const nowhere = conductor({ where: null })
  assert.deepEqual([await nowhere.survey(), nowhere.calls], [UNREAD, []])
})

test('acting, each launch is a `gh workflow run` of the repository the remote names; a run still going is known by its title', async () => {
  const { calls, survey } = conductor({
    answers: { 'skraft-deliver.yml': [page(run('2026-12-01T08:00:00Z', 'in_progress', 'skraft-deliver issue #43'))] },
    refused: ['issue=44'],
    where: { host: 'git.acme.test', repository: 'acme/shop' },
  })
  const surveyed = await survey({ mode: 'act', runningRuns: '5' })
  assert.deepEqual(surveyed.cards.map(({ issue, decision, reason }) => `#${issue} ${decision}: ${reason}`), [
    '#42 launched: it has no design: the delivery designs it lightly',
    '#43 wait: a run of #43 is queued or going: skraft-deliver issue #43',
    '#44 launch-failed: GitHub did not start skraft-deliver.yml with issue=44.',
  ])
  assert.deepEqual(calls.filter(([, command]) => command === 'workflow'), [42, 44].map((issue) => ['gh', 'workflow', 'run', 'skraft-deliver.yml', '--repo=git.acme.test/acme/shop', '-f', `issue=${issue}`]))
  assert.doesNotMatch(JSON.stringify(surveyed), /SECRET/)
})
