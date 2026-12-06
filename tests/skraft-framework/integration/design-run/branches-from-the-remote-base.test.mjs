import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { createNodeAdapters } from '../../../../plugins/skraft-framework/engine/infrastructure/node-adapters.mjs'
import { envWithPath, git, PLUGIN_ROOT, skraft, tempFolder, toolFolders } from '../support/workspace.mjs'

const UNAVAILABLE = 'architecture-repository-unavailable'
const RUN = 'design/issue-42'

/**
 * A clone of a bare repository on disk whose `main` and `develop` both moved on after the clone:
 * the working copy's own `main` and what it remembers of origin are one commit behind.
 */
const cloned = (t) => {
  const root = tempFolder(t, 'skraft design ')
  const [origin, seed, work] = ['origin.git', 'seed', 'work'].map((name) => join(root, name))
  git(root, 'init', '-q', '--bare', '--initial-branch=main', origin)
  git(root, 'clone', '-q', origin, seed)
  writeFileSync(join(seed, '.gitignore'), 'target/')
  writeFileSync(join(seed, 'README.md'), 'hello\n')
  writeFileSync(join(seed, 'package.json'), '{"name":"shop","scripts":{"test":"node --test"}}\n')
  git(seed, 'add', '-A')
  git(seed, 'commit', '-q', '-m', 'chore: start')
  git(seed, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:develop')
  git(root, 'clone', '-q', '-c', 'core.autocrlf=false', origin, work)
  const tips = Object.fromEntries(['main', 'develop'].map((branch) => [branch, moveOn(seed, branch)]))
  const adapters = createNodeAdapters({ cwd: work, pluginRoot: PLUGIN_ROOT, home: join(root, 'home'), env: envWithPath(toolFolders()) })
  return { root, work, tips, cloneTip: git(work, 'rev-parse', 'HEAD'), repository: adapters.architectureRepository }
}

/** A commit origin gets on that branch after the working copy was cloned; its sha. */
const moveOn = (seed, branch) => {
  git(seed, 'switch', '-q', '-C', branch, `origin/${branch}`)
  writeFileSync(join(seed, `${branch}.md`), `merged on ${branch}\n`)
  git(seed, 'add', '-A')
  git(seed, 'commit', '-q', '-m', `docs: merged on ${branch}`)
  git(seed, 'push', '-q', 'origin', `HEAD:${branch}`)
  return git(seed, 'rev-parse', 'HEAD')
}

const branchOf = (cwd) => git(cwd, 'symbolic-ref', '--short', 'HEAD')
const branches = (cwd) => git(cwd, 'for-each-ref', '--format=%(refname:short)', 'refs/heads/').split(/\r?\n/)

test('a new design branch leaves from the base branch as origin has it now, not as the working copy remembers it', async (t) => {
  for (const base of ['main', 'develop']) {
    const { work, tips, cloneTip, repository } = cloned(t)
    writeFileSync(join(work, 'skraft-config.json'), '{}\n')

    assert.deepEqual(await repository.branch({ name: RUN, existing: false, base }), { ok: true })

    assert.equal(branchOf(work), RUN)
    assert.equal(git(work, 'rev-parse', 'HEAD'), tips[base], `the tip origin holds on ${base}`)
    assert.equal(readFileSync(join(work, `${base}.md`), 'utf8'), `merged on ${base}\n`)
    assert.equal(git(work, 'rev-parse', 'main'), cloneTip, 'the working copy\'s own main is left where it was')
    assert.equal(existsSync(join(work, 'skraft-config.json')), true, 'a file Git does not track stays')
  }
})

test('a run already on its branch stays there, whatever the working copy holds and without reaching origin', async (t) => {
  const { root, work, cloneTip, repository } = cloned(t)
  git(work, 'switch', '-q', '-c', RUN)
  appendFileSync(join(work, 'README.md'), 'being designed\n')
  git(work, 'remote', 'set-url', 'origin', join(root, 'gone.git'))

  for (const existing of [false, true]) assert.deepEqual(await repository.branch({ name: RUN, existing, base: 'main' }), { ok: true })

  assert.equal(branchOf(work), RUN)
  assert.equal(git(work, 'rev-parse', 'HEAD'), cloneTip)
})

test('a run that has a journal is never put back on a new branch: it resumes from the one it left', async (t) => {
  const { work, repository } = cloned(t)

  assert.deepEqual(await repository.branch({ name: RUN, existing: true, base: 'main' }),
    { ok: false, code: UNAVAILABLE, reason: 'Resume from the branch of this run; it is not checked out.' })

  assert.equal(branchOf(work), 'main')
  assert.deepEqual(branches(work), ['main'])
})

test('a branch of the run\'s name the working copy holds already is neither moved nor checked out', async (t) => {
  const { work, cloneTip, repository } = cloned(t)
  git(work, 'branch', RUN)

  assert.deepEqual(await repository.branch({ name: RUN, existing: false, base: 'main' }),
    { ok: false, code: UNAVAILABLE, reason: 'Git refused to create the run branch from the base branch; a branch of that name may exist already.' })

  assert.equal(branchOf(work), 'main')
  assert.equal(git(work, 'rev-parse', RUN), cloneTip)
})

test('tracked changes are committed or set aside before a run branches', async (t) => {
  const { work, repository } = cloned(t)
  const refused = { ok: false, code: UNAVAILABLE, reason: 'Tracked changes must be committed or set aside before starting a new run branch.' }
  const start = () => repository.branch({ name: RUN, existing: false, base: 'main' })

  appendFileSync(join(work, 'README.md'), 'edit\n')
  assert.deepEqual(await start(), refused, 'a change not staged')
  git(work, 'add', 'README.md')
  assert.deepEqual(await start(), refused, 'a staged change')
  git(work, 'reset', '-q', '--hard')
  appendFileSync(join(work, '.gitignore'), '\nskraft-config.local.json\nsecrets/\n')
  assert.deepEqual(await start(), refused, 'a line of .gitignore setup does not write')
  git(work, 'reset', '-q', '--hard')
  writeFileSync(join(work, '.gitignore'), 'skraft-config.local.json\n')
  assert.deepEqual(await start(), refused, 'a line of .gitignore removed')

  assert.equal(branchOf(work), 'main')
  assert.deepEqual(branches(work), ['main'])
})

test('a run branches right after setup: the lines setup lists in .gitignore are no change to set aside', async (t) => {
  const { work, tips, repository } = cloned(t)
  const setup = await skraft(work, ['init'], { env: envWithPath(toolFolders()) })
  assert.equal(setup.status, 0, setup.stderr)
  const ignored = readFileSync(join(work, '.gitignore'), 'utf8')
  assert.deepEqual(ignored.split('\n'), ['target/', 'skraft-config.local.json', '/.repl/node_modules/', ''])

  assert.deepEqual(await repository.branch({ name: RUN, existing: false, base: 'main' }), { ok: true })

  assert.equal(git(work, 'rev-parse', 'HEAD'), tips.main)
  assert.equal(readFileSync(join(work, '.gitignore'), 'utf8'), ignored, 'the lines follow the run on its branch')
})

test('a base that names no branch of origin starts no branch, and nothing Git printed is repeated', async (t) => {
  const { root, work, repository } = cloned(t)
  const refusal = async (base) => {
    const { ok, code, reason } = await repository.branch({ name: RUN, existing: false, base })
    return [ok, code, reason]
  }

  for (const base of ['refs/heads/main', 'main:main', '--upload-pack=touch', 'ma in', '']) {
    assert.deepEqual(await refusal(base), [false, UNAVAILABLE, 'The configured base is not a branch name.'], base)
  }
  assert.deepEqual(await refusal('release'), [false, UNAVAILABLE, 'The base branch could not be fetched from origin.'])
  git(work, 'remote', 'set-url', 'origin', join(root, 'gone.git'))
  assert.deepEqual(await refusal('main'), [false, UNAVAILABLE, 'The base branch could not be fetched from origin.'])

  assert.equal(branchOf(work), 'main')
  assert.deepEqual(branches(work), ['main'])
})
