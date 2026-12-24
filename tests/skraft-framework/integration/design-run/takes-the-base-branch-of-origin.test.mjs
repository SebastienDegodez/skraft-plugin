import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { createNodeAdapters } from '../../../../plugins/skraft-framework/engine/infrastructure/node-adapters.mjs'
import { envWithPath, git, PLUGIN_ROOT, tempFolder, toolFolders } from '../support/workspace.mjs'

const UNAVAILABLE = 'architecture-repository-unavailable'
const OWN = 'design/issue-42'
const MESSAGE = 'chore(issue-42): take the base branch as it is now\n\nRefs: #42'
const PAY = 'docs/architecture/contexts/checkout/event-model/pay.md'
const DRAFT = 'docs/architecture/contexts/checkout/tactical-design.md'
const NOT_MERGED = "Git could not merge the base branch into the run's branch and stopped on no conflict: commit or set aside the changes the merge would overwrite, check that Git can commit here, then run again."

/** Files written in a working copy, each with its text. @param {string} cwd @param {Record<string, string>} files */
const write = (cwd, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(cwd, ...path.split('/'))), { recursive: true })
    writeFileSync(join(cwd, ...path.split('/')), text)
  }
}

/** A commit of those files in a working copy; its sha. @param {string} cwd @param {string} subject @param {Record<string, string>} files */
const commit = (cwd, subject, files) => {
  write(cwd, files)
  git(cwd, 'add', '-A')
  git(cwd, 'commit', '-q', '-m', subject)
  return git(cwd, 'rev-parse', 'HEAD')
}

/** A commit origin gets on that branch from the second clone; its sha. @param {string} seed @param {string} branch @param {Record<string, string>} files */
const merges = (seed, branch, files) => {
  git(seed, 'switch', '-q', '-C', branch, `origin/${branch}`)
  const sha = commit(seed, `docs: merged on ${branch}`, files)
  git(seed, 'push', '-q', 'origin', `HEAD:${branch}`)
  return sha
}

/**
 * A working copy on the run's branch, cloned from a bare repository on disk whose `main` and
 * `develop` hold one commit, and a second clone that pushes to origin after that.
 */
const cloned = (t) => {
  const root = tempFolder(t, 'skraft design ')
  const [origin, seed, work] = ['origin.git', 'seed', 'work'].map((name) => join(root, name))
  git(root, 'init', '-q', '--bare', '--initial-branch=main', origin)
  git(root, 'clone', '-q', origin, seed)
  commit(seed, 'chore: start', { 'README.md': 'hello\n' })
  git(seed, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:develop')
  git(root, 'clone', '-q', '-c', 'core.autocrlf=false', origin, work)
  // The engine's merge commit is the developer's: Git needs to know who they are in this clone.
  for (const [key, value] of [['user.name', 'skraft'], ['user.email', 'skraft@example.invalid'], ['commit.gpgsign', 'false']]) git(work, 'config', key, value)
  git(work, 'switch', '-q', '-c', OWN)
  const adapters = createNodeAdapters({ cwd: work, pluginRoot: PLUGIN_ROOT, home: join(root, 'home'), env: envWithPath(toolFolders()) })
  return { root, seed, work, repository: adapters.architectureRepository }
}

const head = (cwd) => git(cwd, 'rev-parse', 'HEAD')
const status = (cwd) => git(cwd, 'status', '--porcelain')
const textOf = (cwd, path) => readFileSync(join(cwd, ...path.split('/')), 'utf8')

test('a run\'s branch moves to the commit origin holds on the base branch, or merges it under the engine\'s message once it has commits of its own, its uncommitted documents kept', async (t) => {
  const { seed, work, repository } = cloned(t)
  const first = merges(seed, 'main', { 'main.md': 'merged first\n' })
  merges(seed, 'develop', { 'develop.md': 'not the base of this run\n' })

  const moved = await repository.take({ own: OWN, base: 'main', message: MESSAGE })

  assert.deepEqual(moved, { ok: true, sha: first })
  assert.equal(head(work), first)
  // The run now holds a commit of its own, and a document it has not committed.
  const own = commit(work, 'docs(checkout): pay by card', { [PAY]: '# Pay\n' })
  write(work, { [PAY]: '# Pay by card\n', [DRAFT]: '# Checkout\n' })
  const second = merges(seed, 'main', { 'main.md': 'merged again\n' })
  const merged = await repository.take({ own: OWN, base: 'main', message: MESSAGE })
  const mergeCommit = head(work)
  const again = await repository.take({ own: OWN, base: 'main', message: MESSAGE })

  assert.deepEqual(merged, { ok: true, sha: second })
  assert.deepEqual(git(work, 'log', '-1', '--format=%P').split(' '), [own, second])
  assert.equal(git(work, 'log', '-1', '--format=%B'), MESSAGE)
  assert.equal(textOf(work, 'main.md'), 'merged again\n')
  assert.equal(existsSync(join(work, 'develop.md')), false)
  // Changed and not staged, and one never added: as the run left them.
  assert.deepEqual(status(work).split(/\r?\n/).map((line) => line.trim()), [`M ${PAY}`, `?? ${DRAFT}`])
  assert.equal(textOf(work, PAY), '# Pay by card\n')
  // The base branch taken again when origin has nothing new: the same commit, and no other merge.
  assert.deepEqual(again, { ok: true, sha: second })
  assert.equal(head(work), mergeCommit)
  assert.equal(git(work, 'symbolic-ref', '--short', 'HEAD'), OWN)
})

test('a base branch that conflicts with the run\'s branch is told as a conflict and the merge undone: the branch, its commits and its uncommitted documents are as they were', async (t) => {
  const { seed, work, repository } = cloned(t)
  const own = commit(work, 'docs: say what the shop sells', { 'README.md': 'a shop of books\n', [PAY]: '# Pay\n' })
  write(work, { [PAY]: '# Pay by card\n', [DRAFT]: '# Checkout\n' })
  merges(seed, 'develop', { 'README.md': 'a shop of records\n', 'develop.md': 'merged\n' })
  const before = status(work)

  const taken = await repository.take({ own: OWN, base: 'develop', message: MESSAGE })

  assert.deepEqual(taken, { ok: false, conflict: true })
  assert.equal(head(work), own)
  assert.equal(status(work), before)
  assert.equal(textOf(work, 'README.md'), 'a shop of books\n')
  assert.equal(textOf(work, PAY), '# Pay by card\n')
  assert.equal(existsSync(join(work, 'develop.md')), false)
  assert.equal(existsSync(join(work, '.git', 'MERGE_HEAD')), false)
})

test('a merge Git does not start, a base branch origin does not give and a branch other than the run\'s give a reason of the engine\'s own, the working copy as it was', async (t) => {
  const { seed, work, repository } = cloned(t)
  const taking = async (/** @type {string} */ base, own = OWN) => repository.take({ own, base, message: MESSAGE })
  const start = head(work)
  merges(seed, 'main', { 'README.md': 'a shop of records\n' })
  // An uncommitted change to a file the base branch changed too: Git merges nothing over it.
  write(work, { 'README.md': 'a shop of books\n' })

  assert.deepEqual(await taking('main'), { ok: false, code: UNAVAILABLE, reason: NOT_MERGED })
  assert.equal(textOf(work, 'README.md'), 'a shop of books\n')
  assert.deepEqual(await taking('release'), { ok: false, code: UNAVAILABLE, reason: 'The base branch could not be fetched from origin.' })
  for (const base of ['refs/heads/main', 'main:main', '--upload-pack=touch', '']) {
    assert.deepEqual(await taking(base), { ok: false, code: UNAVAILABLE, reason: 'The configured base is not a branch name.' }, base)
  }
  // Another branch than the run's is checked out: nothing is merged into it.
  git(work, 'checkout', '-q', '--', 'README.md')
  assert.deepEqual(await taking('main', 'design/issue-7'), { ok: false, code: UNAVAILABLE, reason: 'Resume from the branch of this run; it is not checked out.' })
  assert.equal(head(work), start)
  assert.equal(status(work), '')
})
