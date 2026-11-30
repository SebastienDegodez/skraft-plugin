import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { delimiter, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const driver = (name) => fileURLToPath(new URL(`../../../../plugins/skraft-design/engine/drivers/cli/${name}.mjs`, import.meta.url))
const TRACKING = join('.copilot-tracking', 'skraft-design-runs')

// gh stands for the forge, which no test reaches: a script that lists the artifacts gh-state.json
// names and unpacks one from the folder beside it, refusing to replace a file as gh does.
// git is real, its remote a bare repository on disk.
const FAKE_GH = [
  "import { cpSync, existsSync, readFileSync } from 'node:fs'",
  "import { dirname, join } from 'node:path'",
  "import { fileURLToPath } from 'node:url'",
  'const here = dirname(fileURLToPath(import.meta.url))',
  "const state = JSON.parse(readFileSync(join(here, 'gh-state.json'), 'utf8'))",
  'const args = process.argv.slice(2)',
  "const said = (text) => { process.stdout.write(text === '' ? '' : `${text}\\n`); process.exit(0) }",
  "const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)",
  "const refuse = () => { process.stderr.write('SECRET-STDERR\\n'); process.exit(1) }",
  "const route = args.find((arg) => arg.startsWith('repos/')) ?? ''",
  "if (args[0] === '--version') said('gh version 2.102.0')",
  "if (args[0] === 'auth') process.exit(0)",
  "if (route === 'repos/acme/shop/actions/artifacts' && args.includes('--method=GET') && state.listing) {",
  "  const name = option('raw-field')?.replace(/^name=/, '')",
  "  said(state.artifacts.filter((artifact) => artifact.name === name).map((artifact) => JSON.stringify(artifact)).join('\\n'))",
  '}',
  "if (args[0] === 'run' && args[1] === 'download' && option('repo') === 'github.com/acme/shop') {",
  "  const kept = join(here, 'kept', `${args[2]}-${option('name')}`)",
  '  if (!existsSync(kept)) refuse()',
  "  try { cpSync(kept, option('dir'), { recursive: true, force: false, errorOnExist: true }) } catch { refuse() }",
  '  process.exit(0)',
  '}',
  'refuse()',
].join('\n')

const gitAt = (date) => (cwd, ...args) => {
  const env = date === null ? process.env : { ...process.env, GIT_COMMITTER_DATE: date }
  const done = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', env })
  assert.equal(done.status, 0, done.stderr)
  return done.stdout.trim()
}
const git = gitAt(null)
// Commits newer than any the test makes otherwise: git lists them first when it walks by date.
const gitLater = gitAt('2031-01-01T00:00:00Z')

const where = (program) => dirname(spawnSync(process.platform === 'win32' ? 'where' : 'which', [program], { encoding: 'utf8' }).stdout.split(/\r?\n/)[0].trim())

/**
 * A runner's working copy on design/issue-42, one commit past the default branch its origin
 * (github.com/acme/shop, a bare repository on disk) holds, with the tracking folder a paused CI
 * run of issue #42 leaves, and a gh that answers for the forge.
 */
const pausedRun = async (t, { mode = 'ci' } = {}) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'skraft design resume ')))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }))
  const [work, bare, bin] = ['work', 'remote.git', 'bin'].map((name) => join(root, name))
  for (const folder of [work, bin, join(bin, 'kept')]) mkdirSync(folder)
  git(root, 'init', '--quiet', '--bare', bare)
  git(root, 'init', '--quiet', '--initial-branch=main', work)
  git(work, 'remote', 'add', 'origin', 'https://github.com/acme/shop.git')
  git(work, 'config', `url.${bare}.pushInsteadOf`, 'https://github.com/acme/shop.git')
  git(work, 'commit', '--quiet', '--allow-empty', '--message=start')
  git(work, 'push', '--quiet', 'origin', 'main')
  git(work, 'switch', '--quiet', '--create', 'design/issue-42')
  git(work, 'commit', '--quiet', '--allow-empty', '--message=docs(architecture): design issue 42')
  mkdirSync(join(work, TRACKING, 'issue-42'), { recursive: true })
  writeFileSync(join(work, TRACKING, '.active-slug'), 'issue-42\n')
  writeFileSync(join(work, TRACKING, 'issue-42', 'events.jsonl'), `${JSON.stringify({ type: 'architecture.scope', mode })}\n`)
  writeFileSync(join(bin, 'gh.mjs'), FAKE_GH)
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  const copy = { root, work, bare, bin, env: { ...process.env, HOME: root, PATH: [bin, dirname(process.execPath), where('git')].join(delimiter) } }
  forge(copy, [])
  return copy
}

/** What the forge lists as kept, newest first as GitHub does. */
const forge = ({ bin }, artifacts, listing = true) => writeFileSync(join(bin, 'gh-state.json'), JSON.stringify({ artifacts, listing }))

const outcomeOf = (result) => JSON.parse(result.stdout.trim().split('\n').at(-1) || '{}')

/** The job's last step: the executable, and what it left for the upload step. */
const keep = ({ root, work, env }) => {
  const output = join(root, 'github-output.txt')
  const result = spawnSync(process.execPath, [driver('ci-keep'), '--output', output], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, outcome: outcomeOf(result), outputs: existsSync(output) ? readFileSync(output, 'utf8') : null }
}

/** The upload step and the end of the job: the forge holds the folder under that name, and the runner is gone. */
const uploaded = (copy, { name, job, at = '2026-11-30T10:00:00Z', expired = false }) => {
  renameSync(join(copy.work, TRACKING), join(copy.bin, 'kept', `${job}-${name}`))
  return { name, expired, created_at: at, workflow_run: { id: job } }
}

/** The job a reply wakes, on the run's branch as the workflow checked it out. */
const restore = ({ work, env }, branch = 'design/issue-42') => {
  const result = spawnSync(process.execPath, [driver('ci-restore'), '--branch', branch], { cwd: work, encoding: 'utf8', env })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, outcome: outcomeOf(result) }
}

test('a job keeps its run under the commit of its branch, which it pushes, and the job a reply wakes restores it from there', async (t) => {
  const copy = await pausedRun(t)
  const sha = git(copy.work, 'rev-parse', 'HEAD')
  const kept = keep(copy)
  assert.equal(kept.status, 0, kept.stderr)
  assert.deepEqual(kept.outcome, { ok: true, name: `skraft-design-issue-42-at-${sha}`, folder: '.copilot-tracking/skraft-design-runs', code: null, reason: `design/issue-42 is on the remote at ${sha}` })
  assert.equal(kept.outputs, `name=skraft-design-issue-42-at-${sha}\npath=.copilot-tracking/skraft-design-runs\n`)
  assert.equal(git(copy.bare, 'rev-parse', 'refs/heads/design/issue-42'), sha)
  forge(copy, [uploaded(copy, { name: kept.outcome.name, job: 7 })])
  const restored = restore(copy)
  assert.equal(restored.status, 0, restored.stderr)
  assert.deepEqual(restored.outcome, { ok: true, slug: 'issue-42', sha, code: null, reason: `the run of design/issue-42 kept at ${sha} is restored` })
  assert.equal(readFileSync(join(copy.work, TRACKING, '.active-slug'), 'utf8'), 'issue-42\n')
  assert.match(readFileSync(join(copy.work, TRACKING, 'issue-42', 'events.jsonl'), 'utf8'), /"mode":"ci"/)
})

test('a merge of a default branch that moved by more commits than the search goes back, and a commit added by hand, still find the run kept under them, the latest job\'s', async (t) => {
  const copy = await pausedRun(t)
  const sha = git(copy.work, 'rev-parse', 'HEAD')
  const name = keep(copy).outcome.name
  cpSync(join(copy.work, TRACKING), join(copy.bin, 'kept', `5-${name}`), { recursive: true })
  writeFileSync(join(copy.bin, 'kept', `5-${name}`, '.active-slug'), 'issue-41\n')
  const latest = uploaded(copy, { name, job: 9, at: '2026-11-30T12:00:00Z' })
  forge(copy, [{ name, expired: true, created_at: '2026-11-30T13:00:00Z', workflow_run: { id: 11 } }, latest, { name, expired: false, created_at: '2026-11-30T09:00:00Z', workflow_run: { id: 5 } }])
  git(copy.work, 'switch', '--quiet', 'main')
  for (let merged = 1; merged <= 25; merged += 1) gitLater(copy.work, 'commit', '--quiet', '--allow-empty', `--message=feat: back end ${merged}`)
  git(copy.work, 'switch', '--quiet', 'design/issue-42')
  git(copy.work, 'merge', '--quiet', '--no-ff', '--message=merge main', 'main')
  git(copy.work, 'commit', '--quiet', '--allow-empty', '--message=docs: a word fixed by hand')
  const restored = restore(copy)
  assert.equal(restored.status, 0, restored.stdout)
  assert.equal(restored.outcome.sha, sha)
  assert.equal(readFileSync(join(copy.work, TRACKING, '.active-slug'), 'utf8'), 'issue-42\n')
})

test('a branch the remote does not take fails the job and leaves its commits in a bundle kept with the run', async (t) => {
  const copy = await pausedRun(t)
  const sha = git(copy.work, 'rev-parse', 'HEAD')
  git(copy.work, 'config', `url.${join(copy.root, 'gone.git')}.pushInsteadOf`, 'https://github.com/acme/shop.git')
  git(copy.work, 'config', '--unset', `url.${copy.bare}.pushInsteadOf`)
  const kept = keep(copy)
  assert.equal(kept.status, 1, kept.stdout)
  assert.equal(kept.outcome.code, 'push-failed')
  assert.equal(kept.outcome.reason, 'the commits of design/issue-42 did not reach the remote: they are in ci-commits.bundle of the kept run; fetch them from it and push the branch before any reply')
  assert.equal(kept.outputs, `name=skraft-design-issue-42-at-${sha}\npath=.copilot-tracking/skraft-design-runs\n`)
  const heads = git(copy.work, 'bundle', 'list-heads', join(copy.work, TRACKING, 'issue-42', 'ci-commits.bundle'))
  assert.equal(heads, `${sha} refs/heads/design/issue-42`)
  // Only what the remote lacks: the bundle builds on the commit the remote has.
  assert.ok(git(copy.work, 'bundle', 'verify', join(copy.work, TRACKING, 'issue-42', 'ci-commits.bundle')).includes(git(copy.work, 'rev-parse', 'main')))
  assert.equal(git(copy.bare, 'rev-list', '--count', '--all'), '1')
})

test('a run that is not driven by CI, or no run at all, keeps nothing and passes: the upload step reads an empty name', async (t) => {
  const interactive = await pausedRun(t, { mode: 'interactive' })
  const kept = keep(interactive)
  assert.equal(kept.status, 0, kept.stderr)
  assert.equal(kept.outcome.code, 'not-a-ci-run')
  assert.equal(kept.outputs, 'name=\npath=\n')
  assert.equal(spawnSync('git', ['rev-parse', '--verify', '--quiet', 'refs/heads/design/issue-42'], { cwd: interactive.bare }).status, 1)
  const none = await pausedRun(t)
  await rm(join(none.work, TRACKING), { recursive: true })
  const nothing = keep(none)
  assert.equal(nothing.status, 0, nothing.stderr)
  assert.equal(nothing.outcome.code, 'no-active-run')
  assert.equal(nothing.outputs, 'name=\npath=\n')
})

test('a job with nothing kept for its branch, a forge that does not answer, or a folder that already holds a run fails, saying which, and passes no output of gh on', async (t) => {
  const copy = await pausedRun(t)
  const name = keep(copy).outcome.name
  assert.equal(restore(copy).outcome.code, 'run-present')
  const artifact = uploaded(copy, { name, job: 7 })
  const nothing = restore(copy)
  assert.equal(nothing.status, 1)
  assert.equal(nothing.outcome.code, 'no-kept-run')
  forge(copy, [], false)
  const silent = restore(copy)
  assert.equal(silent.outcome.code, 'kept-runs-unreadable')
  assert.equal(silent.outcome.reason, `gh could not list what CI kept as ${name} on github.com/acme/shop`)
  forge(copy, [{ ...artifact, workflow_run: { id: 8 } }])
  const lost = restore(copy)
  assert.equal(lost.outcome.code, 'download-failed')
  assert.equal(lost.outcome.reason, `gh could not download ${name}, kept by workflow run 8 of github.com/acme/shop, into .copilot-tracking/skraft-design-runs`)
  assert.doesNotMatch(`${nothing.stdout}${silent.stdout}${lost.stdout}${lost.stderr}`, /SECRET-STDERR/)
  assert.equal(restore(copy, 'feat/checkout').outcome.code, 'invalid-request')
})
