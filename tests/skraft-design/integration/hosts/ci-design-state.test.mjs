import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../../../../plugins/skraft-design/engine/drivers/cli/ci-design-state.mjs', import.meta.url))

// gh stands for the forge, which no test reaches: a script that answers from gh-state.json, and
// refuses a parents query that is not asked for the repository of the remote, by its number.
// git is real, its remote a bare repository on disk.
const FAKE_GH = [
  "import { readFileSync } from 'node:fs'",
  "import { dirname, join } from 'node:path'",
  "import { fileURLToPath } from 'node:url'",
  "const state = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'gh-state.json'), 'utf8'))",
  'const args = process.argv.slice(2)',
  "const said = (text) => { process.stdout.write(`${text}\\n`); process.exit(0) }",
  "const given = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1)",
  "const route = args.find((arg) => arg.startsWith('repos/')) ?? ''",
  "const parentsOf = (number) => (state.parents[number] === undefined ? null : { number: state.parents[number], parent: parentsOf(state.parents[number]) })",
  "if (args[0] === '--version') said('gh version 2.102.0')",
  "if (args[0] === 'auth') process.exit(0)",
  "if (args[0] === 'repo' && args[1] === 'view') said('main')",
  "if (args[0] === 'pr' && args[1] === 'list') said(JSON.stringify(state.pulls[given('--head')] ?? []))",
  "if (args[1] === 'graphql' && state.parents !== null && args.includes('--hostname=github.com') && given('query').includes('parent { number') && given('owner') === 'acme' && given('name') === 'shop') said(JSON.stringify({ data: { repository: { issue: { number: Number(given('number')), parent: parentsOf(given('number')) } } } }))",
  "if (route.endsWith('/sub_issues?per_page=100')) said(JSON.stringify([(state.stories[route.split('/').at(-2)] ?? []).map((number) => ({ number }))]))",
  "if (state.issues[route.split('/').at(-1)] !== undefined) said(JSON.stringify({ number: Number(route.split('/').at(-1)), title: 'A story', state: 'open', html_url: 'https://github.com/acme/shop/issues/1', labels: [], ...state.issues[route.split('/').at(-1)] }))",
  "process.stderr.write('SECRET-STDERR\\n')",
  'process.exit(1)',
].join('\n')

const git = (cwd, ...args) => {
  const done = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8' })
  assert.equal(done.status, 0, done.stderr)
  return done.stdout.trim()
}

const where = (program) => dirname(spawnSync(process.platform === 'win32' ? 'where' : 'which', [program], { encoding: 'utf8' }).stdout.split(/\r?\n/)[0].trim())

/**
 * A working copy whose origin names github.com/acme/shop and pushes to a bare repository on disk
 * holding those branches; a gh that answers for the forge (issues by number, stories and parents
 * by issue, pull requests by head). The merged base is not read here: its fetch would leave the
 * disk, and a design on the way is seen before it.
 */
const repository = async (t, { branches = [], issues = { 42: {} }, stories = {}, parents = {}, pulls = {} } = {}) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft design state ')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const [work, bare, bin] = ['work', 'remote.git', 'bin'].map((name) => join(root, name))
  for (const folder of [work, bin]) mkdirSync(folder)
  git(root, 'init', '--quiet', '--bare', bare)
  git(root, 'init', '--quiet', '--initial-branch=main', work)
  git(work, 'remote', 'add', 'origin', 'https://github.com/acme/shop.git')
  git(work, 'config', `url.${bare}.pushInsteadOf`, 'https://github.com/acme/shop.git')
  git(work, 'commit', '--quiet', '--allow-empty', '--message=start')
  for (const branch of branches) git(work, 'push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`)
  writeFileSync(join(bin, 'gh.mjs'), FAKE_GH)
  writeFileSync(join(bin, 'gh-state.json'), JSON.stringify({ issues: Object.fromEntries(Object.entries(issues).map(([number, issue]) => [number, { body: 'Acceptance criteria.', ...issue }])), stories, parents, pulls }))
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  return { work, env: { ...process.env, HOME: root, PATH: [bin, dirname(process.execPath), where('git')].join(delimiter) } }
}

/** The executable asked for an issue, and the one JSON line it prints. */
const stateOf = ({ work, env }, issue) => {
  const result = spawnSync(process.execPath, [entry, '--issue', String(issue)], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stderr: result.stderr, stdout: result.stdout, outcome: JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}') }
}

const OPEN = { number: 60, url: 'https://github.com/acme/shop/pull/60', state: 'OPEN', body: '' }

test('a story is being designed while the run of a parent two levels above is on the real remote, its pull request open', async (t) => {
  const copy = await repository(t, { parents: { 42: 7, 7: 3 }, branches: ['design/epic-3', 'design/issue-421', 'deliver/issue-42'], pulls: { 'design/epic-3': [OPEN] } })
  const { status, stderr, outcome } = stateOf(copy, 42)
  assert.equal(status, 0, stderr)
  assert.deepEqual(outcome, { ok: true, issue: 42, state: 'in-progress', branch: 'design/epic-3', stories: [], reason: 'the design run on design/epic-3 is on the way: its pull request #60 is open' })
})

test('an epic answers for its open stories, each one read on the forge: its own run on the remote holds them both', async (t) => {
  const copy = await repository(t, { issues: { 7: {}, 42: {}, 43: {}, 44: { state: 'closed' } }, stories: { 7: [42, 43, 44] }, parents: { 42: 7, 43: 7, 44: 7 }, branches: ['design/epic-7'] })
  const { status, stderr, outcome } = stateOf(copy, 7)
  assert.equal(status, 0, stderr)
  assert.deepEqual(outcome, { ok: true, issue: 7, state: 'in-progress', branch: 'design/epic-7', stories: [{ issue: 42, state: 'in-progress' }, { issue: 43, state: 'in-progress' }], reason: 'open stories of #7: #42 in-progress, #43 in-progress' })
})

test('a closed issue is delivered', async (t) => {
  const copy = await repository(t, { issues: { 42: { state: 'closed' } } })
  assert.deepEqual(stateOf(copy, 42).outcome, { ok: true, issue: 42, state: 'delivered', branch: null, stories: [], reason: '#42 is closed' })
})

test('parents the forge does not give fail the job with a fixed reason, and none of what gh printed', async (t) => {
  const copy = await repository(t, { parents: null })
  const { status, stdout, stderr, outcome } = stateOf(copy, 42)
  assert.equal(status, 1)
  assert.deepEqual(outcome, { ok: false, code: 'hierarchy-unreadable', reason: 'GitHub did not return the parents of issue #42.' })
  assert.doesNotMatch(`${stdout}${stderr}`, /SECRET-STDERR/)
})

test('an issue that is no number fails the job before the forge is asked', async (t) => {
  const copy = await repository(t)
  for (const issue of ['7; echo yes', '']) assert.deepEqual([stateOf(copy, issue).status, stateOf(copy, issue).outcome.code], [1, 'invalid-request'])
})
