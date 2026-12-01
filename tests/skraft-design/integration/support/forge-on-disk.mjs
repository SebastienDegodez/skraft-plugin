import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'

// gh stands for the forge, which no test reaches: a script that answers from gh-state.json, and
// refuses a parents, a boards or a runs query that is not asked for the repository of the remote.
// A workflow with no runs given is one the repository does not hold: GitHub answers 404.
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
  "if (args[1] === 'graphql' && state.board !== null && args.includes('--hostname=github.com') && args.includes('--paginate') && args.includes('--slurp') && given('query').includes('projectItems') && given('owner') === 'acme' && given('name') === 'shop') said(JSON.stringify([{ data: { repository: { issues: { nodes: Object.entries(state.board).map(([number, statuses]) => ({ number: Number(number), projectItems: { nodes: statuses.map((name) => ({ isArchived: false, status: { name }, design: null })) } })) } } } }]))",
  "const runs = /^repos\\/acme\\/shop\\/actions\\/workflows\\/([a-z-]+\\.yml)\\/runs\\?per_page=100&created=>=\\d{4}-\\d{2}-\\d{2}$/.exec(route)",
  "if (runs !== null && args.includes('--hostname=github.com') && args.includes('--paginate') && args.includes('--slurp')) { if (state.runs[runs[1]] === undefined) { process.stdout.write(JSON.stringify([{ message: 'Not Found', status: '404' }])); process.exit(1) } said(JSON.stringify([{ total_count: state.runs[runs[1]].length, workflow_runs: state.runs[runs[1]] }])) }",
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
 * by issue, pull requests by head, the columns of each open issue on the boards; null for parents
 * or boards the forge does not give; the runs of each workflow the repository holds). The merged base is not read here: its fetch would leave
 * the disk, and a design on the way is seen before it.
 */
export const repository = async (t, { branches = [], issues = { 42: {} }, stories = {}, parents = {}, pulls = {}, board = {}, runs = {} } = {}) => {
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
  writeFileSync(join(bin, 'gh-state.json'), JSON.stringify({ issues: Object.fromEntries(Object.entries(issues).map(([number, issue]) => [number, { body: 'Acceptance criteria.', ...issue }])), stories, parents, pulls, board, runs }))
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  return { root, work, env: { ...process.env, HOME: root, PATH: [bin, dirname(process.execPath), where('git')].join(delimiter) } }
}
