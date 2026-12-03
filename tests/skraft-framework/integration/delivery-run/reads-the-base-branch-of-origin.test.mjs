import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
  return { root, seed, work, tips, repository: adapters.architectureRepository }
}

/** A design branch that leaves from that commit with one more file, pushed to origin when a remote name is given. */
const designed = (folder, name, from, file, remote = null) => {
  git(folder, 'switch', '-q', '-C', name, from)
  write(folder, { [file]: `designed on ${name}\n` })
  git(folder, 'add', '-A')
  git(folder, 'commit', '-q', '-m', `docs: ${name}`)
  if (remote !== null) git(folder, 'push', '-q', remote, `HEAD:refs/heads/${name}`)
  return git(folder, 'rev-parse', 'HEAD')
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

test('the files of a design no one merged yet are those its branch changes since it left the base branch, on origin or in the working copy alone; a merged design changes nothing', async (t) => {
  const { seed, work, tips, repository } = cloned(t)
  const start = git(work, 'rev-parse', 'HEAD')
  designed(seed, 'design/issue-42', start, BRIEF.replace('42-card-checkout', '42-open'), 'origin')
  designed(seed, 'design/epic-40', tips.main, 'docs/architecture/runs/epic-40/43-refund.md', 'origin')
  designed(seed, 'feat/issue-44', tips.main, 'docs/architecture/runs/epic-40/44-elsewhere.md', 'origin')
  designed(work, 'design/issue-45', start, 'docs/architecture/runs/issue-45/45-local.md')
  designed(work, 'feat/issue-48', start, 'docs/architecture/runs/issue-48/48-local-feature.md')
  git(work, 'switch', '-q', 'main')
  const merged = designed(seed, 'design/issue-46', tips.main, 'docs/architecture/runs/issue-46/46-merged.md', 'origin')
  git(seed, 'push', '-q', 'origin', `${merged}:refs/heads/main`)

  const pending = await repository.unmerged({ sha: merged })

  assert.deepEqual([pending.ok, [...pending.paths].sort()], [true, [
    'docs/architecture/runs/epic-40/42-open.md', 'docs/architecture/runs/epic-40/43-refund.md', 'docs/architecture/runs/issue-45/45-local.md',
  ]])
  assert.deepEqual([git(work, 'symbolic-ref', '--short', 'HEAD'), git(work, 'status', '--porcelain')], ['main', ''])
})

test('design branches Git cannot list or compare, or more than a hundred of them, give nothing to rely on', async (t) => {
  const { root, work, tips, repository } = cloned(t)
  const refusal = async () => {
    const { ok, code, reason } = await repository.unmerged({ sha: tips.main })
    return [ok, code, reason]
  }
  git(work, 'fetch', '-q', 'origin', 'main')
  git(work, 'switch', '-q', '--orphan', 'design/issue-47')
  git(work, 'commit', '-q', '--allow-empty', '-m', 'docs: no history shared')
  assert.deepEqual(await refusal(), [false, UNAVAILABLE, 'The design branch `design/issue-47` of the working copy could not be compared with the base branch.'])

  git(work, 'switch', '-q', 'main')
  git(work, 'branch', '-q', '-D', 'design/issue-47')
  // A hundred designs, each on its own commit, in the working copy and on origin: a branch held twice is one design.
  git(work, 'switch', '-q', '--detach')
  for (let issue = 100; issue <= 200; issue += 1) {
    git(work, 'commit', '-q', '--allow-empty', '-m', `docs: design ${issue}`)
    git(work, 'branch', `design/issue-${issue}`)
  }
  git(work, 'switch', '-q', 'main')
  git(work, 'branch', '-q', '-m', 'design/issue-200', 'kept-aside')
  git(work, 'branch', '-q', '-m', 'design/issue-199', 'kept-here')
  git(work, 'push', '-q', 'origin', 'refs/heads/design/*:refs/heads/design/*', 'design/issue-100:refs/heads/design/twin-of-100')
  git(work, 'branch', '-q', '-m', 'kept-here', 'design/issue-199')
  git(work, 'branch', '-q', 'design/twin-of-199', 'design/issue-199')
  assert.deepEqual((await refusal()).slice(0, 2), [true, undefined], 'a hundred designs are compared')

  git(work, 'branch', '-q', '-m', 'kept-aside', 'design/issue-200')
  assert.deepEqual(await refusal(), [false, UNAVAILABLE, 'More than 100 designs are open on design branches; delete the merged branches, then retry.'])
  git(work, 'branch', '-q', '-D', 'design/issue-200')

  // Git lists no branch of a working copy whose HEAD it cannot read.
  const head = join(work, '.git', 'HEAD')
  const pointed = readFileSync(head, 'utf8')
  writeFileSync(head, 'not a head\n')
  assert.deepEqual(await refusal(), [false, UNAVAILABLE, 'The design branches of the working copy could not be listed.'])
  writeFileSync(head, pointed)

  git(work, 'remote', 'set-url', 'origin', join(root, 'gone.git'))
  assert.deepEqual(await refusal(), [false, UNAVAILABLE, 'The open design branches of origin could not be listed.'])
})
