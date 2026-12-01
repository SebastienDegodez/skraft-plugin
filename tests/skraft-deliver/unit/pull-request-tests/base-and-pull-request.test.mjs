import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createPullRequestTests } from '../../../../plugins/skraft-deliver/engine/application/review/pull-request-tests.mjs'

const BASE = 'b'.repeat(40)
const HEAD = 'a'.repeat(40)
const WORKTREE = '.copilot-tracking/skraft-pr-tests/base'

const component = (name, root, given = {}) => ({ name, root, stack: 'java', paths: { src: ['src/main'], tests: ['src/test'] }, commands: { test: `mvn -q test -pl ${name}` }, ...given })
const API = component('api', 'services/api')
const WEB = component('web', 'web')

/**
 * The git of a working copy whose HEAD is a pull request on `main`: it changes `changed`; fails:
 * the git subcommands that fail. The test command exits as `exits` says, by the folder it runs in,
 * else `here` (the pull request) or `base` (the base's worktree): a number; `timeout`; `stopped`
 * (ended by a signal); `refused` (the launcher refused the folder); `unstarted` (its program did not start).
 */
const pullRequest = ({ components = [API, WEB], changed = [], exits = {}, fails = [] } = {}) => {
  const deps = inMemoryDeps({ config: JSON.stringify({ components }) })
  const git = []
  const said = (stdout, exitCode = 0) => ({ started: true, exitCode, stdout, stderr: exitCode === 0 ? '' : 'fatal: SECRET\n' })
  const answers = { 'merge-base': () => said(`${BASE}\n`), 'rev-parse': () => said(`${HEAD}\n`), 'diff': () => said(changed.map((file) => `${file}\0`).join('')) }
  deps.commandRunner = { run: async ({ argv, cwd }) => {
    git.push({ argv, cwd })
    if (fails.includes(argv[1])) return said('', 128)
    return (answers[argv[1]] ?? (() => said('')))()
  } }
  const runs = []
  const log = []
  const exitOf = (cwd) => exits[cwd] ?? exits[cwd.startsWith(WORKTREE) ? 'base' : 'here'] ?? 0
  deps.launcher = { start: async ({ command, cwd, timeoutMs, onData }) => {
    runs.push({ command, cwd })
    assert.ok(timeoutMs > 0)
    const exit = exitOf(cwd)
    if (exit === 'refused') return { ok: false, reason: 'the folder is outside the working copy or does not exist' }
    onData(`${cwd}: ${command}\n`)
    const ended = { timeout: { exitCode: null, timedOut: true }, stopped: { exitCode: null, signal: 'SIGKILL', killed: true }, unstarted: { started: false, exitCode: null, error: 'sh could not be started' } }[exit] ?? { exitCode: exit }
    return { ok: true, argv: ['sh', '-c', command], shell: 'sh', cwd, program: { pid: 1, kill: () => {}, done: Promise.resolve({ started: true, signal: null, timedOut: false, killed: false, text: '', cut: false, bytes: 0, error: null, ...ended }) } }
  } }
  deps.testLog = { write: (text) => log.push(text) }
  return { git, runs, log, check: (request = { base: 'main' }) => createPullRequestTests(deps).check(request) }
}

const verdicts = (outcome) => outcome.components.map(({ name, verdict, reason, tests }) => ({ name, verdict, reason, tests }))

test('the tests a pull request changes pass on it and fail on its base, each component in its folder: what the exit code cannot tell is said', async () => {
  const { git, runs, log, check } = pullRequest({ changed: ['services/api/src/main/Basket.java', 'services/api/src/test/BasketTest.java', 'services/api/src/test/fixtures/basket.json', 'web/src/test/cart.test.ts', 'README.md'], exits: { base: 1 } })
  const outcome = await check()
  assert.deepEqual({ ...outcome, components: null, summary: null }, { ok: true, base: { branch: 'main', commit: BASE }, components: null, summary: null })
  assert.deepEqual(verdicts(outcome), [
    { name: 'api', verdict: 'proved', reason: 'the test command passed here and failed on the base', tests: ['services/api/src/test/BasketTest.java', 'services/api/src/test/fixtures/basket.json'] },
    { name: 'web', verdict: 'proved', reason: 'the test command passed here and failed on the base', tests: ['web/src/test/cart.test.ts'] },
  ])
  assert.deepEqual(runs, [
    { command: 'mvn -q test -pl api', cwd: 'services/api' }, { command: 'mvn -q test -pl web', cwd: 'web' },
    { command: 'mvn -q test -pl api', cwd: `${WORKTREE}/services/api` }, { command: 'mvn -q test -pl web', cwd: `${WORKTREE}/web` },
  ])
  assert.deepEqual(git.map(({ argv, cwd }) => `${cwd} $ ${argv.join(' ')}`), [
    '. $ git merge-base HEAD refs/remotes/origin/main',
    '. $ git rev-parse --verify HEAD^{commit}',
    `. $ git diff --name-only --no-renames --diff-filter=d -z ${BASE} HEAD`,
    `. $ git worktree add --detach ${WORKTREE} ${BASE}`,
    `${WORKTREE} $ git checkout ${HEAD} -- services/api/src/test/BasketTest.java services/api/src/test/fixtures/basket.json web/src/test/cart.test.ts`,
    `. $ git worktree remove --force ${WORKTREE}`,
  ])
  assert.deepEqual(log, ['services/api: mvn -q test -pl api\n', 'web: mvn -q test -pl web\n', `${WORKTREE}/services/api: mvn -q test -pl api\n`, `${WORKTREE}/web: mvn -q test -pl web\n`])
  assert.equal(outcome.summary, [
    '## skraft: the tests of the pull request',
    '',
    `Base: main at ${BASE.slice(0, 7)}. The test command of each component whose tests the pull request changes runs here, then on the base with those tests: it should pass here and fail there. Its exit code does not tell a failing test from one that does not compile on the base.`,
    '',
    '| Component | Verdict | Why | Tests changed |',
    '| --- | --- | --- | --- |',
    '| api | fails on the base, passes here | the test command passed here and failed on the base | `services/api/src/test/BasketTest.java`, `services/api/src/test/fixtures/basket.json` |',
    '| web | fails on the base, passes here | the test command passed here and failed on the base | `web/src/test/cart.test.ts` |',
    '',
  ].join('\n'))
})

const FAILED = { ok: false, code: 'tests-not-proved', reason: 'the tests of the pull request do not fail on its base and pass on it: see the summary' }
const told = (outcome) => ({ ok: outcome.ok, code: outcome.code, reason: outcome.reason })

test('tests that pass on the base too prove nothing of the change: the check fails', async () => {
  const { runs, check } = pullRequest({ components: [component('api', '.')], changed: ['src/test/BasketTest.java'] })
  const outcome = await check()
  assert.deepEqual([told(outcome), verdicts(outcome)], [FAILED, [{ name: 'api', verdict: 'passes-on-base', reason: 'the test command passed on the base with these tests: none of them shows the change', tests: ['src/test/BasketTest.java'] }]])
  assert.deepEqual(runs.map(({ cwd }) => cwd), ['.', WORKTREE])
  assert.match(outcome.summary, /\n\| api \| passes on the base too \| the test command passed on the base with these tests: none of them shows the change \| `src\/test\/BasketTest\.java` \|\n$/)
})

test('tests that fail on the pull request are not run on its base: no worktree is made', async () => {
  const { git, runs, check } = pullRequest({ components: [API, WEB], changed: ['services/api/src/test/BasketTest.java', 'web/src/test/cart.test.ts'], exits: { here: 1 } })
  const failing = await check()
  assert.deepEqual([told(failing), verdicts(failing).map(({ verdict, reason }) => `${verdict}: ${reason}`)], [FAILED, ['fails-here: the test command failed here: its output is in the job\'s log', 'fails-here: the test command failed here: its output is in the job\'s log']])
  assert.deepEqual(runs.map(({ cwd }) => cwd), ['services/api', 'web'])
  assert.equal(git.some(({ argv }) => argv[1] === 'worktree'), false)
})

test('only the components that pass here are run on the base, with their own tests', async () => {
  const { git, runs, check } = pullRequest({ components: [API, WEB], changed: ['services/api/src/test/BasketTest.java', 'web/src/test/cart.test.ts'], exits: { 'services/api': 1, 'base': 1 } })
  const outcome = await check()
  assert.deepEqual([told(outcome), verdicts(outcome).map(({ name, verdict }) => `${name} ${verdict}`)], [FAILED, ['api fails-here', 'web proved']])
  assert.deepEqual(runs.map(({ cwd }) => cwd), ['services/api', 'web', `${WORKTREE}/web`])
  assert.deepEqual(git.filter(({ cwd }) => cwd === WORKTREE).map(({ argv }) => argv.slice(3)), [['--', 'web/src/test/cart.test.ts']])
})

test('a component whose tests the pull request leaves alone, or that skraft cannot examine, is said so and fails nothing', async () => {
  const components = [
    component('api', 'services/api', { paths: { src: ['src/main', 'src/test-support'], tests: ['src/test'] } }),
    component('web', 'web', { commands: {} }),
    component('jobs', 'jobs', { paths: { src: ['src'], tests: ['.'] } }),
    component('mobile', 'mobile', { paths: { src: ['app'] } }),
    component('legacy', '../legacy'),
  ]
  const { runs, git, check } = pullRequest({ components, changed: ['services/api/src/main/Basket.java', 'services/api/src/testing/Fixture.java', 'web/src/test/cart.test.ts', 'jobs/src/test/Job.java', 'mobile/app/x.ts'] })
  const outcome = await check()
  assert.deepEqual([told(outcome), verdicts(outcome)], [{ ok: true, code: undefined, reason: undefined }, [
    { name: 'api', verdict: 'no-tests', reason: 'the pull request changes no file under src/test', tests: [] },
    { name: 'web', verdict: 'not-examined', reason: 'it names no test command', tests: [] },
    { name: 'jobs', verdict: 'not-examined', reason: 'its tests share a folder with its sources: paths.tests holds a folder of paths.src', tests: [] },
    { name: 'mobile', verdict: 'not-examined', reason: 'its tests share a folder with its sources: paths.tests holds a folder of paths.src', tests: [] },
    { name: 'legacy', verdict: 'not-examined', reason: 'its root is outside the repository', tests: [] },
  ]])
  assert.deepEqual([runs, git.some(({ argv }) => argv[1] === 'worktree')], [[], false])
  assert.match(outcome.summary, /\n\| api \| no test changed \| the pull request changes no file under src\/test \|  \|\n\| web \| not examined \| it names no test command \|  \|\n/)
})

test('a test command that does not finish, or does not start, fails the check: the worktree is removed all the same', async () => {
  const late = pullRequest({ components: [API], changed: ['services/api/src/test/BasketTest.java'], exits: { base: 'timeout' } })
  const outcome = await late.check()
  assert.deepEqual([told(outcome), verdicts(outcome)[0].verdict, verdicts(outcome)[0].reason], [FAILED, 'not-run', 'the test command did not finish within 60 minutes on the base'])
  assert.equal(late.git.at(-1).argv.join(' '), `git worktree remove --force ${WORKTREE}`)
  for (const [exit, reason] of [['refused', 'the test command could not start here'], ['unstarted', 'the test command could not start here'], ['stopped', 'the test command was stopped before it ended here']]) {
    const outcome = await pullRequest({ components: [API], changed: ['services/api/src/test/BasketTest.java'], exits: { here: exit } }).check()
    assert.deepEqual([outcome.ok, verdicts(outcome)[0].verdict, verdicts(outcome)[0].reason], [false, 'not-run', reason], exit)
  }
  const stopped = await pullRequest({ components: [API], changed: ['services/api/src/test/BasketTest.java'], exits: { base: 'stopped' } }).check()
  assert.deepEqual([stopped.ok, verdicts(stopped)[0].reason], [false, 'the test command was stopped before it ended on the base'])
  const noWorktree = pullRequest({ components: [API], changed: ['services/api/src/test/BasketTest.java'], fails: ['worktree'] })
  const unprepared = await noWorktree.check()
  assert.deepEqual([unprepared.ok, verdicts(unprepared)[0].reason, noWorktree.runs.length], [false, 'the base could not be prepared in a worktree', 1])
})

test('a base the working copy does not hold, or a base that is no branch name, is no check: nothing runs', async () => {
  const unfetched = pullRequest({ changed: ['web/src/test/cart.test.ts'], fails: ['merge-base'] })
  assert.deepEqual(told(await unfetched.check({ base: 'release/2.x' })), { ok: false, code: 'base-unreadable', reason: 'origin/release/2.x is not in the working copy: fetch it (actions/checkout with fetch-depth: 0)' })
  assert.deepEqual(unfetched.runs, [])
  for (const base of ['', '-x', 'main..dev', 'main;rm', 'a b', 7]) {
    const { git, check } = pullRequest()
    assert.deepEqual(told(await check({ base })), { ok: false, code: 'invalid-request', reason: 'a check takes the branch the pull request merges into, by its name' }, String(base))
    assert.deepEqual(git, [])
  }
  assert.equal(told(await pullRequest().check({ base: 'main', extra: true })).code, 'invalid-request')
})

test('a repository whose configuration cannot be read is no check: git is not asked', async () => {
  const { git, check } = pullRequest({ components: [{ name: 'api', root: '.', stack: 'cobol' }] })
  const outcome = await check()
  assert.deepEqual([outcome.ok, outcome.code, git], [false, 'config-invalid', []])
  assert.match(outcome.reason, /stack/)
})
