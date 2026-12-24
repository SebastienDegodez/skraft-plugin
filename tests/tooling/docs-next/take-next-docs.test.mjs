import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { takeNextDocs } from '../../../eng/docs/take-next-docs.mjs'

const SITE = 'docs/website'
const NEXT = 'integration/next'

const git = (cwd, ...args) => {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8' })
  assert.equal(run.status, 0, run.stderr)
}

const write = async (repo, file, text) => {
  const path = join(repo, ...file.split('/'))
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

const read = (repo, file) => readFile(join(repo, ...file.split('/')), 'utf8')

const commit = (repo, message) => {
  git(repo, 'add', '-A')
  git(repo, 'commit', '-q', '-m', message)
}

/** A repo on `main` with a released site; `prepare` then writes what the next version's branch holds. */
const withSite = async ({ released = true, prepare = async () => {} }, run) => {
  const repo = await mkdtemp(join(tmpdir(), 'skraft-next-docs-'))
  try {
    git(repo, 'init', '-q', '-b', 'main')
    git(repo, 'config', 'user.email', 'test@example.com')
    git(repo, 'config', 'user.name', 'test')
    git(repo, 'config', 'core.autocrlf', 'false')
    await write(repo, `${SITE}/docs/a.md`, 'a, released\n')
    await write(repo, `${SITE}/docs/dropped.md`, 'dropped later\n')
    await write(repo, `${SITE}/versioned_docs/version-2.x/a.md`, 'a, frozen\n')
    await write(repo, `${SITE}/static/img/shared.txt`, 'shared, released\n')
    if (released) await write(repo, `${SITE}/versions.json`, '["2.x"]\n')
    commit(repo, 'release')
    git(repo, 'checkout', '-q', '-b', NEXT)
    await prepare(repo)
    git(repo, 'add', '-A')
    git(repo, 'commit', '-q', '--allow-empty', '-m', 'next')
    git(repo, 'checkout', '-q', 'main')
    await write(repo, 'main-only.txt', 'main moved on\n')
    commit(repo, 'main moves on')
    await run(repo)
  } finally {
    await rm(repo, { recursive: true, force: true })
  }
}

const nextPages = async (repo) => {
  await write(repo, `${SITE}/docs/a.md`, 'a, next\n')
  await rm(join(repo, ...`${SITE}/docs/dropped.md`.split('/')))
  await write(repo, `${SITE}/versioned_docs/version-2.x/a.md`, 'a, changed on the next branch\n')
  await write(repo, `${SITE}/static/img/shared.txt`, 'shared, next\n')
  await write(repo, `${SITE}/static/img/new.txt`, 'new, next\n')
}

test('the pages of `next` become those of its branch, a page it dropped included', async () => {
  await withSite({ prepare: nextPages }, async (repo) => {
    assert.equal(takeNextDocs({ repoRoot: repo, ref: NEXT }).taken, true)
    assert.equal(await read(repo, `${SITE}/docs/a.md`), 'a, next\n')
    assert.equal(existsSync(join(repo, SITE, 'docs', 'dropped.md')), false)
  })
})

test('the released version keeps its pages and the images it shares; an image only `next` has is added', async () => {
  await withSite({ prepare: nextPages }, async (repo) => {
    takeNextDocs({ repoRoot: repo, ref: NEXT })
    assert.equal(await read(repo, `${SITE}/versioned_docs/version-2.x/a.md`), 'a, frozen\n')
    assert.equal(await read(repo, `${SITE}/static/img/shared.txt`), 'shared, released\n')
    assert.equal(await read(repo, `${SITE}/static/img/new.txt`), 'new, next\n')
  })
})

test('a branch that does not have the release yet, that is merged or that is gone leaves the docs as they are', async () => {
  await withSite({ released: false, prepare: nextPages }, async (repo) => {
    assert.match(takeNextDocs({ repoRoot: repo, ref: NEXT }).reason, /versions\.json/)
    assert.equal(await read(repo, `${SITE}/docs/a.md`), 'a, released\n')
  })
  await withSite({ prepare: nextPages }, async (repo) => {
    git(repo, 'merge', '-q', '--no-edit', NEXT)
    assert.match(takeNextDocs({ repoRoot: repo, ref: NEXT }).reason, /already/)
    assert.match(takeNextDocs({ repoRoot: repo, ref: 'integration/gone' }).reason, /no such ref/)
  })
})
