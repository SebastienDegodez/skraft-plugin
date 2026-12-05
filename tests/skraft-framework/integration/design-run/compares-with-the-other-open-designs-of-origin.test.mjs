import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { createNodeAdapters } from '../../../../plugins/skraft-framework/engine/infrastructure/node-adapters.mjs'
import { envWithPath, git, PLUGIN_ROOT, tempFolder, toolFolders } from '../support/workspace.mjs'

const UNAVAILABLE = 'architecture-repository-unavailable'
const OWN = 'design/issue-42'
const PAY = 'docs/architecture/contexts/checkout/event-model/pay.md'
const BILLING = 'docs/architecture/contexts/billing/tactical-design.md'
const RECEIPT = 'docs/architecture/contexts/checkout/event-model/reçu du client.md'
const MERGED = 'docs/architecture/contexts/shipping/tactical-design.md'
const MOVED = 'docs/architecture/contexts/delivery/tactical-design.md'

/**
 * A commit that adds the given files, and moves one when asked, pushed to origin as that branch; its sha.
 * @param {string} seed @param {string} branch @param {string[]} paths @param {[string, string] | null} [moved]
 */
const push = (seed, branch, paths, moved = null) => {
  if (moved) {
    mkdirSync(dirname(join(seed, ...moved[1].split('/'))), { recursive: true })
    git(seed, 'mv', ...moved)
  }
  for (const path of paths) {
    mkdirSync(dirname(join(seed, ...path.split('/'))), { recursive: true })
    writeFileSync(join(seed, ...path.split('/')), `${branch}\n`)
  }
  git(seed, 'add', '-A')
  git(seed, 'commit', '-q', '-m', `docs: ${branch}`)
  git(seed, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`)
  return git(seed, 'rev-parse', 'HEAD')
}

/**
 * A working copy on `main` of a bare repository on disk, cloned when origin held `main` and
 * `develop` alone, and a second clone that pushes to origin after that.
 */
const cloned = (t) => {
  const root = tempFolder(t, 'skraft design ')
  const [origin, seed, work] = ['origin.git', 'seed', 'work'].map((name) => join(root, name))
  git(root, 'init', '-q', '--bare', '--initial-branch=main', origin)
  git(root, 'clone', '-q', origin, seed)
  const start = push(seed, 'main', ['README.md'])
  git(seed, 'push', '-q', 'origin', 'HEAD:refs/heads/develop')
  git(root, 'clone', '-q', origin, work)
  const adapters = createNodeAdapters({ cwd: work, pluginRoot: PLUGIN_ROOT, home: join(root, 'home'), env: envWithPath(toolFolders()) })
  return { root, seed, work, start, repository: adapters.architectureRepository }
}

/**
 * The branch of that name the second clone starts, from a commit.
 * @param {string} seed @param {string} from @param {string} branch @param {string[]} paths @param {[string, string] | null} [moved]
 */
const design = (seed, from, branch, paths, moved = null) => {
  git(seed, 'switch', '-q', '--detach', from)
  return push(seed, branch, paths, moved)
}

test('the other open design branches of origin come with what each changes since it left the base branch, one merged into it with nothing', async (t) => {
  const { seed, work, start, repository } = cloned(t)
  // Pushed after the working copy was cloned: the run's own branch, three other designs, one of them merged since, and a branch that is no design.
  design(seed, start, OWN, [PAY])
  design(seed, start, 'design/issue-9', [BILLING])
  const merged = design(seed, start, 'design/issue-5', [MERGED])
  design(seed, start, 'feature/checkout', ['docs/architecture/contexts/checkout/tactical-design.md'])
  git(seed, 'switch', '-q', '--detach', merged)
  const main = push(seed, 'main', ['main.md'])
  design(seed, main, 'design/epic-7', [PAY, RECEIPT], [MERGED, MOVED])
  const before = git(work, 'rev-parse', 'HEAD')

  // design/issue-9 left main before main.md was merged: only what it added is its change. A document moved changes both its folders.
  assert.deepEqual(await repository.concurrent({ own: OWN, base: 'main' }), { ok: true, branches: [
    { branch: 'design/epic-7', paths: [PAY, RECEIPT, MOVED, MERGED] },
    { branch: 'design/issue-5', paths: [] },
    { branch: 'design/issue-9', paths: [BILLING] },
  ] })
  // Compared with another base, a branch changes what that base does not hold; another run's own branch is left out.
  assert.deepEqual(await repository.concurrent({ own: 'design/epic-7', base: 'develop' }), { ok: true, branches: [
    { branch: 'design/issue-42', paths: [PAY] },
    { branch: 'design/issue-5', paths: [MERGED] },
    { branch: 'design/issue-9', paths: [BILLING] },
  ] })

  assert.equal(git(work, 'symbolic-ref', '--short', 'HEAD'), 'main')
  assert.equal(git(work, 'rev-parse', 'HEAD'), before)
  assert.equal(git(work, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/'), 'main')
  // Only the design branches and the base branch were fetched.
  assert.equal(git(work, 'for-each-ref', '--format=%(refname)', 'refs/remotes/origin/feature/'), '')
})

test('a repository whose origin holds no other design branch has none to compare', async (t) => {
  const { seed, work, start, repository } = cloned(t)
  assert.deepEqual(await repository.concurrent({ own: OWN, base: 'main' }), { ok: true, branches: [] })
  design(seed, start, OWN, [PAY])
  design(seed, start, 'feature/checkout', [BILLING])
  design(seed, start, 'designs/issue-9', [BILLING])
  // No base branch is asked of origin either: there is nothing to compare with it.
  assert.deepEqual(await repository.concurrent({ own: OWN, base: 'release' }), { ok: true, branches: [] })
  assert.equal(git(work, 'for-each-ref', '--format=%(refname)', 'refs/remotes/origin/feature/', 'refs/remotes/origin/designs/'), '')
})

test('design branches Git cannot list or compare give a reason of the engine\'s own, and nothing Git printed is repeated', async (t) => {
  const { root, seed, work, start, repository } = cloned(t)
  const refusal = async (base) => {
    const { ok, code, reason } = await repository.concurrent({ own: OWN, base })
    return [ok, code, reason]
  }
  design(seed, start, 'design/issue-9', [BILLING])

  for (const base of ['refs/heads/main', 'main:main', '--upload-pack=touch', '']) {
    assert.deepEqual(await refusal(base), [false, UNAVAILABLE, 'The configured base is not a branch name.'], base)
  }
  assert.deepEqual(await refusal('release'), [false, UNAVAILABLE, 'The base branch could not be fetched from origin.'])
  // A design branch that shares no commit with the base branch cannot be compared with it.
  git(seed, 'switch', '-q', '--orphan', 'elsewhere')
  push(seed, 'design/issue-3', ['alone.md'])
  assert.deepEqual(await refusal('main'), [false, UNAVAILABLE, 'The design branch `design/issue-3` of origin could not be compared with the base branch.'])
  git(work, 'remote', 'set-url', 'origin', join(root, 'gone.git'))
  assert.deepEqual(await refusal('main'), [false, UNAVAILABLE, 'The open design branches of origin could not be listed.'])
})
