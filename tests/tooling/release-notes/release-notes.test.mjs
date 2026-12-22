import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createGenerateNotes } from '../../../scripts/release-notes.mjs'

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const GENERATED = '## 9.9.9\n\n### ✨ Features\n\n* every commit'

const contextFor = (cwd, version) => ({
  cwd,
  nextRelease: { version, gitTag: `v${version}` },
  lastRelease: { gitTag: 'v1.18.2' },
  options: { repositoryUrl: 'https://github.com/acme/shop.git' },
})

const generate = createGenerateNotes({ fromCommits: async () => GENERATED, today: () => '2026-12-22' })

const withFolder = async (files, check) => {
  const cwd = mkdtempSync(join(tmpdir(), 'release notes '))
  try {
    mkdirSync(join(cwd, 'docs', 'releases'), { recursive: true })
    for (const [name, text] of Object.entries(files)) writeFileSync(join(cwd, 'docs', 'releases', name), text)
    await check(cwd)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

test('a version with a written note is released with that note, under the dated heading of the changelog', async () => {
  await withFolder({ '2.0.0.md': '\nThe engine decides.\n' }, async (cwd) => {
    assert.equal(
      await generate({}, contextFor(cwd, '2.0.0')),
      '# [2.0.0](https://github.com/acme/shop/compare/v1.18.2...v2.0.0) (2026-12-22)\n\nThe engine decides.\n',
    )
  })
})

test('a version without a written note keeps the notes generated from its commits', async () => {
  await withFolder({ '2.0.0.md': 'The engine decides.' }, async (cwd) => {
    assert.equal(await generate({}, contextFor(cwd, '2.0.1')), GENERATED)
  })
})

test('an empty written note is refused: a release never goes out without notes', async () => {
  await withFolder({ '2.0.0.md': '  \n' }, async (cwd) => {
    await assert.rejects(generate({}, contextFor(cwd, '2.0.0')), /docs\/releases\/2\.0\.0\.md is empty/)
  })
})

test('the release uses the written notes, and the 2.0.0 note carries no heading of its own', () => {
  const { plugins } = JSON.parse(readFileSync(join(repoRoot, '.releaserc.json'), 'utf8'))
  assert.ok(plugins.some((plugin) => Array.isArray(plugin) && plugin[0] === './scripts/release-notes.mjs'))
  assert.doesNotMatch(readFileSync(join(repoRoot, 'docs/releases/2.0.0.md'), 'utf8'), /^# /m)
})
