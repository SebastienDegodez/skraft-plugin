import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../../../../plugins/skraft-design/engine/drivers/cli/ci-scope.mjs', import.meta.url))

// gh stands for the forge, which no test reaches: a script that answers from gh-state.json.
// git is real, its remote a bare repository on disk.
const FAKE_GH = [
  "import { readFileSync } from 'node:fs'",
  "import { dirname, join } from 'node:path'",
  "import { fileURLToPath } from 'node:url'",
  "const state = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'gh-state.json'), 'utf8'))",
  'const args = process.argv.slice(2)',
  "const said = (text) => { process.stdout.write(`${text}\\n`); process.exit(0) }",
  "const route = args.find((arg) => arg.startsWith('repos/')) ?? ''",
  "if (args[0] === '--version') said('gh version 2.62.0')",
  "if (args[0] === 'auth') process.exit(0)",
  "if (route.endsWith('/permission')) said(state.permissions[route.split('/').at(-2)] ?? 'none')",
  "if (route.endsWith('/comments') && state.comments[route] !== undefined) said(state.comments[route].map((body) => JSON.stringify({ body })).join('\\n'))",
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
 * holding those branches, a gh that answers for the forge, and the executable run on a comment.
 */
const repository = async (t, { branches = [], comments = {} } = {}) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft design scope ')))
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
  writeFileSync(join(bin, 'gh-state.json'), JSON.stringify({ permissions: { maintainer: 'maintain', reader: 'read' }, comments }))
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  return { root, work, env: { ...process.env, HOME: root, PATH: [bin, dirname(process.execPath), where('git')].join(delimiter) } }
}

/** The executable on a comment of issue #42, and what it left for the workflow's next jobs. */
const scoped = ({ root, work, env }, { author = 'maintainer', comment, event = 'issue_comment', inputs = [] }) => {
  const output = join(root, 'github-output.txt')
  writeFileSync(join(root, 'comment.md'), comment ?? '')
  const result = spawnSync(process.execPath, [entry, '--event', event, '--author', author, '--number', '42', '--comment-file', join(root, 'comment.md'), ...inputs, '--output', output], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stderr: result.stderr, outcome: JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}'), outputs: existsSync(output) ? readFileSync(output, 'utf8') : null }
}

const QUESTION = '<!-- skraft-design:question:v1 key=research-1 -->\n\n### The run needs your instruction'
const COMMENTS = { 'repos/acme/shop/issues/42/comments': ['Please look at this', QUESTION] }

test('a reply on an issue hands the workflow the branch of the latest design run of that issue, read on the real remote', async (t) => {
  const copy = await repository(t, { branches: ['design/issue-42', 'design/issue-42-run-2', 'design/issue-421', 'deliver/issue-42-run-3'], comments: COMMENTS })
  const { status, stderr, outcome, outputs } = scoped(copy, { comment: '/skraft-answer B everywhere' })
  assert.equal(status, 0, stderr)
  assert.deepEqual({ run: outcome.run, kind: outcome.kind, branch: outcome.branch }, { run: true, kind: 'resume', branch: 'design/issue-42-run-2' })
  assert.equal(outputs, 'run=true\nkind=resume\nbranch=design/issue-42-run-2\nlane=design/issue-42-run-2\n')
})

test('a comment that is no reply, or a reply from a reader, ends the job green with nothing to run', async (t) => {
  const copy = await repository(t, { branches: ['design/issue-42'], comments: COMMENTS })
  const chat = scoped(copy, { comment: 'Looks good to me' })
  assert.deepEqual([chat.status, chat.outcome.code, chat.outputs], [0, 'not-an-answer', 'run=false\nkind=\nbranch=\nlane=\n'], chat.stderr)
  const reader = scoped(copy, { author: 'reader', comment: '/skraft-answer CONTINUE' })
  assert.deepEqual([reader.status, reader.outcome.code], [0, 'not-a-writer'], reader.stderr)
  assert.equal(reader.outputs, 'run=false\nkind=\nbranch=\nlane=\nrun=false\nkind=\nbranch=\nlane=\n')
})

test('a launch by hand is handed on as a run to start, on the lane of the run it will open; an input that is no number fails the job', async (t) => {
  const copy = await repository(t)
  const { status, stderr, outputs } = scoped(copy, { event: 'workflow_dispatch', inputs: ['--issue', '', '--epic', '7'] })
  assert.equal(status, 0, stderr)
  assert.equal(outputs, 'run=true\nkind=start\nbranch=\nlane=design/epic-7\n')
  const unnumbered = scoped(copy, { event: 'workflow_dispatch', inputs: ['--issue', '7; echo yes', '--epic', ''] })
  assert.deepEqual([unnumbered.status, unnumbered.outcome.code], [1, 'invalid-request'])
  assert.equal(unnumbered.outputs.endsWith('run=false\nkind=\nbranch=\nlane=\n'), true)
})

test('a forge that refuses to list the comments fails the job with a fixed reason, and nothing runs', async (t) => {
  const copy = await repository(t, { branches: ['design/issue-42'] })
  const { status, outcome, outputs } = scoped(copy, { comment: '/skraft-answer CONTINUE' })
  assert.equal(status, 1)
  assert.deepEqual({ code: outcome.code, reason: outcome.reason }, { code: 'comments-unreadable', reason: 'gh could not list the comments of issue #42 of github.com/acme/shop' })
  assert.equal(outputs, 'run=false\nkind=\nbranch=\nlane=\n')
})
