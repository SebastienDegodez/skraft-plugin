import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import { createNodeAdapters } from '../../../../plugins/skraft-framework/engine/infrastructure/node-adapters.mjs'
import { envWithPath, git, PLUGIN_ROOT, tempFolder, toolFolders } from '../support/workspace.mjs'

const UNAVAILABLE = 'architecture-repository-unavailable'
const BRIEF = 'docs/architecture/runs/epic-40/42-card-checkout.md'
const MAP = 'docs/architecture/context-map.md'

/** @param {string} folder @param {Record<string, string>} files */
const write = (folder, files) => {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    writeFileSync(join(folder, path), text)
  }
}

/** A commit of those files origin gets on that branch; its sha. */
const merge = (seed, branch, files) => {
  git(seed, 'switch', '-q', '-C', branch, `origin/${branch}`)
  write(seed, files)
  git(seed, 'add', '-A')
  git(seed, 'commit', '-q', '-m', `docs: merged on ${branch}`)
  git(seed, 'push', '-q', 'origin', `HEAD:${branch}`)
  return git(seed, 'rev-parse', 'HEAD')
}

/**
 * A clone of a bare repository on disk whose `main` and `develop` each got a design merged after
 * the clone: the working copy remembers neither, and holds a draft of its own.
 */
const cloned = (t) => {
  const root = tempFolder(t, 'skraft delivery ')
  const [origin, seed, work] = ['origin.git', 'seed', 'work'].map((name) => join(root, name))
  git(root, 'init', '-q', '--bare', '--initial-branch=main', origin)
  git(root, 'clone', '-q', origin, seed)
  write(seed, { 'README.md': 'hello\n', [MAP]: '# Context map\n' })
  git(seed, 'add', '-A')
  git(seed, 'commit', '-q', '-m', 'chore: start')
  git(seed, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:develop')
  git(root, 'clone', '-q', origin, work)
  const tips = Object.fromEntries(['main', 'develop'].map((branch) => [branch, merge(seed, branch, { [BRIEF]: `brief merged on ${branch}\n`, [MAP]: `# Context map\n\nmerged on ${branch}\n` })]))
  const adapters = createNodeAdapters({ cwd: work, pluginRoot: PLUGIN_ROOT, home: join(root, 'home'), env: envWithPath(toolFolders()) })
  return { root, work, tips, repository: adapters.architectureRepository }
}

test('a delivery reads the base branch as origin has it now: its commit, its files and their text, whatever the working copy holds, which it leaves as it is', async (t) => {
  for (const base of ['main', 'develop']) {
    const { work, tips, repository } = cloned(t)
    write(work, { [BRIEF]: 'a draft of the working copy\n', 'docs/architecture/runs/epic-40/43-refund.md': 'another draft\n' })
    rmSync(join(work, MAP))
    const before = [git(work, 'rev-parse', 'HEAD'), git(work, 'symbolic-ref', '--short', 'HEAD'), git(work, 'status', '--porcelain')]

    const snapshot = await repository.snapshot({ base })

    assert.deepEqual([snapshot.ok, snapshot.sha, [...snapshot.paths].sort()], [true, tips[base], ['README.md', MAP, BRIEF].sort()])
    assert.deepEqual([await snapshot.read(BRIEF), await snapshot.read(MAP)], [`brief merged on ${base}\n`, `# Context map\n\nmerged on ${base}\n`])
    assert.deepEqual([await snapshot.read('docs/architecture/runs/epic-40/43-refund.md'), await snapshot.read('docs/adr/adr-001-none.md')], [null, null], 'a file the base branch does not hold')
    assert.deepEqual([git(work, 'rev-parse', 'HEAD'), git(work, 'symbolic-ref', '--short', 'HEAD'), git(work, 'status', '--porcelain')], before)
  }
})

test('a base that names no branch of origin, or an origin out of reach, gives nothing to read, and nothing Git printed is repeated', async (t) => {
  const { root, work, repository } = cloned(t)

  for (const base of ['refs/heads/main', 'main:main', '--upload-pack=touch', 'ma in', '']) {
    assert.deepEqual(await repository.snapshot({ base }), { ok: false, code: UNAVAILABLE, reason: 'The configured base is not a branch name.' }, base)
  }
  assert.deepEqual(await repository.snapshot({ base: 'release' }), { ok: false, code: UNAVAILABLE, reason: 'The base branch could not be fetched from origin.' })
  git(work, 'remote', 'set-url', 'origin', join(root, 'gone.git'))
  assert.deepEqual(await repository.snapshot({ base: 'main' }), { ok: false, code: UNAVAILABLE, reason: 'The base branch could not be fetched from origin.' })
})
