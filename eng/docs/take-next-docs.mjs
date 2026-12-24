#!/usr/bin/env node
// Puts the handbook pages of the next version into this checkout, for the `next` version of the
// site. `main` holds the frozen 2.x pages (docs/website/versioned_docs); the pages of the version
// being written live in docs/website/docs on its integration branch.
//
//   node eng/docs/take-next-docs.mjs origin/integration/v2.1
//
// Taken as they are on that branch: the pages in both languages, their order and their citations.
// Images and components are shared by both versions, so only those `main` does not have are added.
// Nothing changes, and it says why, while the branch has not received the 2.x release, once it is
// merged, or when it is gone. Prints `taken=true` or `taken=false`, for $GITHUB_OUTPUT.
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SITE = 'docs/website' // a git path: forward slashes on every OS
const FRENCH = `${SITE}/i18n/fr/docusaurus-plugin-content-docs`
const REPLACED = [`${SITE}/docs`, `${SITE}/book.yml`, `${SITE}/data`, `${FRENCH}/current`, `${FRENCH}/current.json`]
const SHARED = [`${SITE}/static`, `${SITE}/src`]

const run = (repoRoot, args) => spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
const succeeds = (repoRoot, args) => run(repoRoot, args).status === 0
const git = (repoRoot, args) => {
  const { status, stdout, stderr } = run(repoRoot, args)
  if (status !== 0) throw new Error(`take-next-docs: git ${args[0]} failed: ${(stderr ?? '').trim()}`)
  return stdout
}

const reasonToSkip = (repoRoot, ref) => {
  if (!succeeds(repoRoot, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`])) return `no such ref: ${ref}`
  if (succeeds(repoRoot, ['merge-base', '--is-ancestor', ref, 'HEAD'])) return `${ref} is already in this checkout`
  if (!succeeds(repoRoot, ['cat-file', '-e', `${ref}:${SITE}/versions.json`])) return `${ref} has no ${SITE}/versions.json: it has not received the 2.x release`
  return undefined
}

const pathsAt = (repoRoot, ref, paths) => git(repoRoot, ['ls-tree', '-r', '-z', '--name-only', ref, '--', ...paths]).split('\0').filter(Boolean)

const checkout = (repoRoot, ref, paths) => {
  if (paths.length > 0) git(repoRoot, ['checkout', ref, '--', ...paths])
}

/** @returns {{ taken: boolean, reason?: string }} */
export const takeNextDocs = ({ repoRoot, ref }) => {
  const reason = reasonToSkip(repoRoot, ref)
  if (reason) return { taken: false, reason }
  const replaced = REPLACED.filter((path) => succeeds(repoRoot, ['cat-file', '-e', `${ref}:${path}`]))
  for (const path of replaced) rmSync(join(repoRoot, ...path.split('/')), { recursive: true, force: true })
  checkout(repoRoot, ref, replaced)
  const here = new Set(pathsAt(repoRoot, 'HEAD', SHARED))
  checkout(repoRoot, ref, pathsAt(repoRoot, ref, SHARED).filter((path) => !here.has(path)))
  return { taken: true }
}

const main = ([ref]) => {
  if (!ref) throw new Error('Usage: node eng/docs/take-next-docs.mjs <git ref>')
  const { taken, reason } = takeNextDocs({ repoRoot: fileURLToPath(new URL('../../', import.meta.url)), ref })
  process.stderr.write(taken ? `next: the pages of ${ref}\n` : `next: the pages of this checkout (${reason})\n`)
  process.stdout.write(`taken=${taken}\n`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
  }
}
