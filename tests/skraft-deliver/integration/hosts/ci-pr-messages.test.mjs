import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const plugin = fileURLToPath(new URL('../../../../plugins/skraft-deliver/', import.meta.url))
const shipped = readFileSync(join(plugin, 'ci', 'skraft-pr-messages.yml'), 'utf8')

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

/** A working copy whose origin names github.com/acme/shop, and a gh that gives pull request #57 as `pages`. */
const repository = async (t, pages) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft pr messages ')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const [work, bin] = ['work', 'bin'].map((name) => join(root, name))
  for (const folder of [work, bin]) mkdirSync(folder)
  spawnSync('git', ['init', '--quiet', work])
  spawnSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/shop.git'], { cwd: work })
  writeFileSync(join(bin, 'gh.mjs'), FAKE_GH)
  writeFileSync(join(bin, 'gh-state.json'), JSON.stringify(pages))
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  return { root, work, env: { ...process.env, HOME: root, PATH: [bin, dirname(process.execPath), where('git')].join(delimiter) } }
}

const run = ({ work, env }, command, ...args) => {
  const result = spawnSync(process.execPath, [join(plugin, 'engine', 'drivers', 'cli', `${command}.mjs`), ...args], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, outcome: JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}') }
}

const FORK = { squashMergeAllowed: true, mergeCommitAllowed: false, rebaseMergeAllowed: false, squashMergeCommitTitle: 'COMMIT_OR_PR_TITLE', squashMergeCommitMessage: 'COMMIT_MESSAGES', mergeCommitTitle: 'MERGE_MESSAGE', mergeCommitMessage: 'PR_TITLE' }
const page = (title, ...messages) => [{ data: { repository: { ...FORK, pullRequest: { title, body: '', commits: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: messages.map((message, at) => ({ commit: { oid: `${at + 1}`.repeat(40), message, parents: { totalCount: 1 } } })) } } } } }]

test('the messages a merge keeps are read with gh and judged: a title that breaks the convention fails the job, and the summary says which', async (t) => {
  const copy = await repository(t, page('[EP-001] Design the examples', 'chore: create the folders', 'docs(epic-1): design epic-1\n\nRefs: #1'))
  const summary = join(copy.root, 'summary.md')
  const { status, stdout, stderr, outcome } = run(copy, 'ci-pr-messages', '--pull-request', '57', '--summary', summary)
  assert.deepEqual([status, outcome.code, outcome.messages.map(({ from, verdict }) => `${from}: ${verdict}`)], [1, 'messages-not-kept-right', ['the title of the pull request: not-conventional']], stderr)
  assert.equal(readFileSync(summary, 'utf8'), outcome.summary)
  assert.doesNotMatch(`${stdout}${stderr}`, /SECRET-STDERR/)
})

test('one commit kept by a squash, cited, passes', async (t) => {
  const copy = await repository(t, page('anything', 'feat(cart): pay a basket\n\nRefs: #42'))
  const { status, outcome } = run(copy, 'ci-pr-messages', '--pull-request', '57')
  assert.deepEqual([status, outcome.ok, outcome.messages.map(({ from }) => from)], [0, true, ['commit 1111111']])
})

test('a pull request the forge does not give, or that is no number, fails the job with a fixed reason', async (t) => {
  const copy = await repository(t, page('feat: x (#1)'))
  const unknown = run(copy, 'ci-pr-messages', '--pull-request', '58')
  assert.deepEqual([unknown.status, unknown.outcome.code], [1, 'pull-request-unreadable'])
  assert.doesNotMatch(`${unknown.stdout}${unknown.stderr}`, /SECRET-STDERR/)
  assert.deepEqual([run(copy, 'ci-pr-messages', '--pull-request', '57; echo').outcome.code, run(copy, 'ci-pr-messages').outcome.code], ['invalid-request', 'invalid-request'])
})

const names = (settings) => settings.map(({ name }) => name).sort()
const read = (workflow, context) => [...new Set([...workflow.matchAll(new RegExp(`\\b${context}\\.([A-Z][A-Z0-9_]*)`, 'g'))].map(([, name]) => name))].sort()

test('the install command puts the workflow in a project: on every pull request and on every edit of its title, one run per pull request', async (t) => {
  const copy = await repository(t, page('x'))
  const { status, stderr, outcome } = run(copy, 'ci-pr-messages-install')
  assert.deepEqual([status, outcome.file, outcome.written], [0, '.github/workflows/skraft-pr-messages.yml', true], stderr)
  assert.equal(readFileSync(join(copy.work, outcome.file), 'utf8'), shipped)
  assert.deepEqual([names(outcome.secrets), names(outcome.variables)], [read(shipped, 'secrets'), read(shipped, 'vars')])
  assert.match(shipped, /\non:\n  pull_request:\n    types: \[opened, synchronize, reopened, edited\]\n\n/)
  assert.match(shipped, /\nconcurrency:\n  group: \$\{\{ github\.workflow \}\}-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}\n  cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}\n/)
  assert.match(shipped, /node "\$PLUGIN\/engine\/drivers\/cli\/ci-pr-messages\.mjs" --pull-request "\$NUMBER" --summary "\$GITHUB_STEP_SUMMARY"\n/)
  assert.equal(run(copy, 'ci-pr-messages-install', '--check').status, 0)
})
