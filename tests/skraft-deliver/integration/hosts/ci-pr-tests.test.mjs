import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const plugin = fileURLToPath(new URL('../../../../plugins/skraft-deliver/', import.meta.url))
const shipped = readFileSync(join(plugin, 'ci', 'skraft-pr-tests.yml'), 'utf8')

const git = (cwd, ...args) => {
  const done = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' })
  assert.equal(done.status, 0, done.stderr)
  return done.stdout.trim()
}

/** @param {string} root @param {Record<string, string>} files */
const write = (root, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
}

// A component whose test command is a node script: it fails when price(2) is not what the test expects.
const CONFIG = JSON.stringify({ components: [{ name: 'shop', root: '.', stack: 'javascript', paths: { src: ['src'], tests: ['test'] }, commands: { test: 'node test/price.test.mjs' } }] })
const PRICE = (body) => `export const price = (count) => ${body}\n`
const TEST = (expected) => `import { price } from '../src/price.mjs'\nconsole.log('price(2) is', price(2))\nprocess.exitCode = price(2) === ${expected} ? 0 : 1\n`

/**
 * A working copy on a pull request branch whose base, main, is on its remote (a bare repository
 * on disk) and fetched: the base prices one item at 1, the pull request as given.
 */
const pullRequest = async (t, changes) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft pr tests ')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const [work, bare] = ['work', 'remote.git'].map((name) => join(root, name))
  git(root, 'init', '--quiet', '--bare', bare)
  git(root, 'init', '--quiet', '--initial-branch=main', work)
  write(work, { 'skraft-config.json': CONFIG, 'src/price.mjs': PRICE('count'), 'test/price.test.mjs': TEST(2), '.gitignore': '.copilot-tracking/\n' })
  git(work, 'add', '.')
  git(work, 'commit', '--quiet', '--message=base')
  git(work, 'remote', 'add', 'origin', bare)
  git(work, 'push', '--quiet', 'origin', 'main')
  git(work, 'fetch', '--quiet', 'origin')
  git(work, 'switch', '--quiet', '--create', 'feature')
  write(work, changes)
  git(work, 'commit', '--quiet', '--all', '--message=feature')
  return { root, work, env: { ...process.env, HOME: root } }
}

const run = ({ work, env }, command, ...args) => {
  const result = spawnSync(process.execPath, [join(plugin, 'engine', 'drivers', 'cli', `${command}.mjs`), ...args], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stderr: result.stderr, outcome: JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}') }
}

test('a pull request whose test fails on its base and passes on it is proved: its summary is appended, the command\'s output goes to stderr, the worktree is gone', async (t) => {
  const copy = await pullRequest(t, { 'src/price.mjs': PRICE('count * 2'), 'test/price.test.mjs': TEST(4) })
  const summary = join(copy.root, 'summary.md')
  const { status, stderr, outcome } = run(copy, 'ci-pr-tests', '--base', 'main', '--summary', summary)
  assert.equal(status, 0, stderr)
  assert.deepEqual(outcome.components, [{ name: 'shop', verdict: 'proved', reason: 'the test command passed here and failed on the base', tests: ['test/price.test.mjs'] }])
  assert.equal(readFileSync(summary, 'utf8'), outcome.summary)
  assert.match(stderr, /price\(2\) is 4\n[^]*price\(2\) is 2\n/)
  assert.equal(git(copy.work, 'worktree', 'list').split('\n').length, 1)
  assert.equal(existsSync(join(copy.work, '.copilot-tracking', 'skraft-pr-tests', 'base')), false)
})

test('a pull request whose test passes on its base too fails the job, and says why', async (t) => {
  const copy = await pullRequest(t, { 'src/price.mjs': PRICE('count * 1'), 'test/price.test.mjs': `${TEST(2)}// renamed nothing\n` })
  const { status, outcome } = run(copy, 'ci-pr-tests', '--base', 'main')
  assert.deepEqual([status, outcome.code, outcome.components.map(({ verdict }) => verdict)], [1, 'tests-not-proved', ['passes-on-base']])
})

test('a base the working copy does not hold fails the job before any test runs', async (t) => {
  const copy = await pullRequest(t, { 'test/price.test.mjs': TEST(4) })
  const { status, stderr, outcome } = run(copy, 'ci-pr-tests', '--base', 'release')
  assert.deepEqual([status, outcome.code], [1, 'base-unreadable'])
  assert.doesNotMatch(stderr, /price\(2\)/)
})

const names = (settings) => settings.map(({ name }) => name).sort()
const read = (workflow, context) => [...new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.([A-Z][A-Z0-9_]*)`, 'g'))].map(([, name]) => name))].sort()

test('the install command puts the workflow in a project: on every pull request, one run per pull request, the base in the history', async (t) => {
  const copy = await pullRequest(t, { 'test/price.test.mjs': TEST(4) })
  const { status, stderr, outcome } = run(copy, 'ci-pr-tests-install')
  assert.deepEqual([status, outcome.file, outcome.written], [0, '.github/workflows/skraft-pr-tests.yml', true], stderr)
  assert.equal(readFileSync(join(copy.work, outcome.file), 'utf8'), shipped)
  assert.deepEqual([names(outcome.secrets), names(outcome.variables)], [read(shipped, 'secrets'), read(shipped, 'vars')])
  assert.match(shipped, /\non:\n  pull_request:\n\n/)
  assert.match(shipped, /\nconcurrency:\n  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}\n  cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/)
  assert.match(shipped, /\n          fetch-depth: 0\n/)
  assert.match(shipped, /node "\$PLUGIN\/engine\/drivers\/cli\/ci-pr-tests\.mjs" --base "\$BASE" --summary "\$GITHUB_STEP_SUMMARY"\n/)
  assert.equal(run(copy, 'ci-pr-tests-install', '--check').status, 0)
})

test('the scenarios a pull request weakens are read from git on both sides and listed in the summary, without failing the job', async (t) => {
  const FEATURE = 'Feature: Price\n  Scenario: Two items\n    When two items are priced\n    Then the price is 2\n    And the price is shown\n'
  const copy = await pullRequest(t, { 'test/price.test.mjs': TEST(4) })
  write(copy.work, { 'features/price.feature': FEATURE })
  git(copy.work, 'add', '.')
  git(copy.work, 'commit', '--quiet', '--message=scenario')
  git(copy.work, 'push', '--quiet', 'origin', 'HEAD:main')
  git(copy.work, 'fetch', '--quiet', 'origin')
  write(copy.work, { 'features/price.feature': FEATURE.replace('    And the price is shown\n', '') })
  git(copy.work, 'commit', '--quiet', '--all', '--message=weaker')
  const summary = join(copy.root, 'summary.md')
  const { status, stderr, outcome } = run(copy, 'ci-pr-scenarios', '--base', 'main', '--summary', summary)
  assert.equal(status, 0, stderr)
  assert.deepEqual([outcome.files, outcome.findings], [['features/price.feature'], [{ file: 'features/price.feature', scenario: 'Two items', change: 'then-removed', detail: 'the price is shown' }]])
  assert.equal(readFileSync(summary, 'utf8'), outcome.summary)
  assert.match(shipped, /node "\$PLUGIN\/engine\/drivers\/cli\/ci-pr-scenarios\.mjs" --base "\$BASE" --summary "\$GITHUB_STEP_SUMMARY"\n/)
})
