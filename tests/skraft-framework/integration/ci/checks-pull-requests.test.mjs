import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { PLUGIN_ROOT, skraft } from '../support/workspace.mjs'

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

/** A temporary folder whose name holds a space, removed after the test. */
const folder = async (t, name) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), `skraft ${name} `)))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  return root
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
  const root = await folder(t, 'pr tests')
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
  return { root, work }
}

/** The CLI in this process, the test commands' output kept. */
const check = async ({ work }, ...args) => {
  const log = []
  const done = await skraft(work, ['ci', ...args], { testLog: { write: (text) => log.push(text) } })
  return { ...done, log: log.join('') }
}

const json = async (copy, ...args) => {
  const done = await check(copy, ...args, '--json')
  return { ...done, outcome: JSON.parse(done.stdout) }
}

test('skraft ci tests: a pull request whose test fails on its base and passes on it is proved; stdout is the summary, the worktree is gone', async (t) => {
  const copy = await pullRequest(t, { 'src/price.mjs': PRICE('count * 2'), 'test/price.test.mjs': TEST(4) })

  const { status, stdout, stderr, log } = await check(copy, 'tests', '--base', 'main')

  assert.equal(status, 0, stderr)
  assert.match(stdout, /^## skraft: the tests of the pull request\n/)
  assert.match(stdout, /^\| shop \| fails on the base, passes here \| the test command passed here and failed on the base \| `test\/price\.test\.mjs` \|$/m)
  assert.equal(stderr, 'skraft: passed\n')
  assert.match(log, /price\(2\) is 4\n[^]*price\(2\) is 2\n/)
  assert.equal(git(copy.work, 'worktree', 'list').split('\n').length, 1)
  assert.equal(existsSync(join(copy.work, '.copilot-tracking', 'skraft-pr-tests', 'base')), false)
})

test('skraft ci tests: a test that passes on the base too fails the job and says why; a base the working copy lacks fails before any test runs', async (t) => {
  const copy = await pullRequest(t, { 'src/price.mjs': PRICE('count * 1'), 'test/price.test.mjs': `${TEST(2)}// renamed nothing\n` })

  const passing = await json(copy, 'tests', '--base', 'main')
  assert.deepEqual([passing.status, passing.outcome.code, passing.outcome.components.map(({ verdict }) => verdict)], [1, 'tests-not-proved', ['passes-on-base']])

  const unknown = await json(copy, 'tests', '--base', 'release')
  assert.deepEqual([unknown.status, unknown.outcome.code, unknown.log], [1, 'base-unreadable', ''])
})

test('skraft ci scenarios: the scenarios a pull request weakens are read from git on both sides and listed in the summary, without failing the job', async (t) => {
  const FEATURE = 'Feature: Price\n  Scenario: Two items\n    When two items are priced\n    Then the price is 2\n    And the price is shown\n'
  const copy = await pullRequest(t, { 'test/price.test.mjs': TEST(4) })
  write(copy.work, { 'features/price.feature': FEATURE })
  git(copy.work, 'add', '.')
  git(copy.work, 'commit', '--quiet', '--message=scenario')
  git(copy.work, 'push', '--quiet', 'origin', 'HEAD:main')
  git(copy.work, 'fetch', '--quiet', 'origin')
  write(copy.work, { 'features/price.feature': FEATURE.replace('    And the price is shown\n', '') })
  git(copy.work, 'commit', '--quiet', '--all', '--message=weaker')

  const { status, stderr, outcome } = await json(copy, 'scenarios', '--base', 'main')

  assert.equal(status, 0, stderr)
  assert.deepEqual([outcome.files, outcome.findings], [['features/price.feature'], [{ file: 'features/price.feature', scenario: 'Two items', change: 'then-removed', detail: 'the price is shown' }]])
  assert.equal((await check(copy, 'scenarios', '--base', 'main')).stdout, `${outcome.summary}\n`)
})

// gh stands for the forge, which no test reaches: it answers the query of a pull request of
// acme/shop from gh-state.json, and fails with a secret on anything else.
const FAKE_GH = [
  "import { readFileSync } from 'node:fs'",
  "import { dirname, join } from 'node:path'",
  "import { fileURLToPath } from 'node:url'",
  "const pages = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'gh-state.json'), 'utf8'))",
  'const args = process.argv.slice(2)',
  "const given = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1)",
  "if (args[0] === '--version') { process.stdout.write('gh version 2.102.0\\n'); process.exit(0) }",
  "if (args[0] === 'auth') process.exit(0)",
  "if (args[1] === 'graphql' && args.includes('--hostname=github.com') && args.includes('--paginate') && args.includes('--slurp') && given('query').includes('squashMergeCommitTitle') && given('owner') === 'acme' && given('name') === 'shop' && given('number') === '57') { process.stdout.write(JSON.stringify(pages)); process.exit(0) }",
  "process.stderr.write('SECRET-STDERR\\n')",
  'process.exit(1)',
].join('\n')

const where = (program) => dirname(spawnSync(process.platform === 'win32' ? 'where' : 'which', [program], { encoding: 'utf8' }).stdout.split(/\r?\n/)[0].trim())

/** A working copy with no skraft-config.json whose origin names github.com/acme/shop, and a gh that gives pull request #57 as `pages`. */
const forgeRepository = async (t, pages) => {
  const root = await folder(t, 'pr messages')
  const [work, bin] = ['work', 'bin'].map((name) => join(root, name))
  for (const created of [work, bin]) mkdirSync(created)
  git(root, 'init', '--quiet', work)
  git(work, 'remote', 'add', 'origin', 'https://github.com/acme/shop.git')
  writeFileSync(join(bin, 'gh.mjs'), FAKE_GH)
  writeFileSync(join(bin, 'gh-state.json'), JSON.stringify(pages))
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  const env = { ...process.env, HOME: root, PATH: [bin, dirname(process.execPath), where('git')].join(delimiter) }
  return { work, messages: async (...args) => skraft(work, ['ci', 'messages', ...args], { env }) }
}

const FORK = { squashMergeAllowed: true, mergeCommitAllowed: false, rebaseMergeAllowed: false, squashMergeCommitTitle: 'COMMIT_OR_PR_TITLE', squashMergeCommitMessage: 'COMMIT_MESSAGES', mergeCommitTitle: 'MERGE_MESSAGE', mergeCommitMessage: 'PR_TITLE' }
const page = (title, ...messages) => [{ data: { repository: { ...FORK, pullRequest: { title, body: '', commits: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: messages.map((message, at) => ({ commit: { oid: `${at + 1}`.repeat(40), message, parents: { totalCount: 1 } } })) } } } } }]

test('skraft ci messages: the messages a merge keeps are read with gh and judged; a title that breaks the convention fails the job, the summary says which', async (t) => {
  const { messages } = await forgeRepository(t, page('[EP-001] Design the examples', 'chore: create the folders', 'docs(epic-1): design epic-1\n\nRefs: #1'))

  const { status, stdout, stderr } = await messages('--pull-request', '57', '--json')
  const outcome = JSON.parse(stdout)

  assert.deepEqual([status, outcome.code, outcome.messages.map(({ from, verdict }) => `${from}: ${verdict}`)], [1, 'messages-not-kept-right', ['the title of the pull request: not-conventional']], stderr)
  assert.match(outcome.summary, /^\| the title of the pull request \| \[EP-001\] Design the examples \| does not follow `type\(scope\): subject` \|$/m)
  assert.doesNotMatch(`${stdout}${stderr}`, /SECRET-STDERR/)
})

test('skraft ci messages: one commit kept by a squash, cited, passes; a pull request the forge does not give fails with a fixed reason; no number is a usage error', async (t) => {
  const { messages } = await forgeRepository(t, page('anything', 'feat(cart): pay a basket\n\nRefs: #42'))

  const kept = await messages('--pull-request', '57')
  assert.deepEqual([kept.status, kept.stderr], [0, 'skraft: passed\n'])
  assert.match(kept.stdout, /^\| commit 1111111 \| feat\(cart\): pay a basket \| ok \|$/m)

  const unknown = await messages('--pull-request', '58')
  assert.deepEqual([unknown.status, unknown.stderr], [1, 'skraft: failed (pull-request-unreadable) — GitHub did not return pull request #58 with its commits and its repository\'s merge settings.\n'])
  for (const args of [['--pull-request', '57; echo'], []]) assert.equal((await messages(...args)).status, 2)
})

test('skraft ci install pr-checks writes the two workflows of the checks, word for word: on every pull request, one run per pull request, each step a ci command the engine has', async (t) => {
  const copy = await pullRequest(t, { 'test/price.test.mjs': TEST(4) })

  const installed = await skraft(copy.work, ['ci', 'install', 'pr-checks'])

  assert.equal(installed.status, 0, installed.stderr)
  const commands = JSON.parse((await skraft(PLUGIN_ROOT, ['commands', '--json'])).stdout).commands.filter(({ command }) => command === 'ci').map(({ synopsis }) => synopsis.split(' ')[0])
  const steps = {}
  for (const name of ['skraft-pr-tests.yml', 'skraft-pr-messages.yml']) {
    const shipped = readFileSync(join(PLUGIN_ROOT, 'ci', name), 'utf8')
    assert.equal(readFileSync(join(copy.work, '.github', 'workflows', name), 'utf8'), shipped)
    assert.match(installed.stdout, new RegExp(`^\\.github/workflows/${name.replace('.', '\\.')}: written$`, 'm'))
    assert.match(shipped, /\nconcurrency:\n  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}\n  cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/)
    steps[name] = [...shipped.matchAll(/node "\$SKRAFT" ci (\w+) .*>> "\$GITHUB_STEP_SUMMARY"\n/g)].map(([, action]) => action)
    for (const action of steps[name]) assert.ok(commands.includes(action), `${name}: ci ${action}`)
  }
  assert.deepEqual(steps, { 'skraft-pr-tests.yml': ['scenarios', 'tests'], 'skraft-pr-messages.yml': ['messages'] })
  assert.match(readFileSync(join(PLUGIN_ROOT, 'ci', 'skraft-pr-tests.yml'), 'utf8'), /\n          fetch-depth: 0\n/)
  assert.match(readFileSync(join(PLUGIN_ROOT, 'ci', 'skraft-pr-messages.yml'), 'utf8'), /\non:\n  pull_request:\n    types: \[opened, synchronize, reopened, edited\]\n\n/)
  assert.deepEqual(installed.stdout.split('\n').filter((line) => /^(secret|variable) /.test(line)).map((line) => line.split(' ')[1]), ['SKRAFT_PLUGIN_REF', 'SKRAFT_PLUGIN_REPOSITORY'])
  assert.equal((await skraft(copy.work, ['ci', 'install', 'pr-checks', '--check'])).status, 0)
  assert.equal((await skraft(copy.work, ['ci', 'install', '--check'])).status, 1)
})
