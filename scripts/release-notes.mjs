// semantic-release plugin: the notes of a release.
//
// A version that has docs/releases/<version>.md is released with that text, in the GitHub release
// and in CHANGELOG.md; its relative images and links, which work in the repository, then point to the
// released tag. Every other version keeps the notes generated from its commits. Written
// for 2.0.0, whose generated notes would list the hundreds of commits of the V2 line.
import { existsSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

const NOTES = 'docs/releases'

const fromCommits = async (config, context) => {
  const { generateNotes } = await import('@semantic-release/release-notes-generator')
  return generateNotes(config, context)
}

const webUrl = (repositoryUrl) =>
  repositoryUrl.replace(/^git\+/, '').replace(/^git@([^:]+):/, 'https://$1/').replace(/\/\/[^/@]+@/, '//').replace(/\.git$/, '')

const atTag = (text, repository, tag) =>
  text.replace(/(!?)\[([^\]]*)\]\((\.\.?\/[^)]+)\)/g, (_, image, label, target) =>
    `${image}[${label}](${repository}/${image ? 'raw' : 'blob'}/${tag}/${posix.join(NOTES, target)})`)

/**
 * @param {{ fromCommits: (config: object, context: object) => Promise<string>, today: () => string }} deps
 */
export const createGenerateNotes = (deps) => async (config, context) => {
  const { cwd, nextRelease, lastRelease, options } = context
  const name = `${NOTES}/${nextRelease.version}.md`
  const file = join(cwd, ...name.split('/'))
  if (!existsSync(file)) return deps.fromCommits(config, context)
  const text = readFileSync(file, 'utf8').trim()
  if (text === '') throw new Error(`${name} is empty: write the note or delete the file`)
  const repository = webUrl(options.repositoryUrl)
  const compare = `${repository}/compare/${lastRelease.gitTag}...${nextRelease.gitTag}`
  return `# [${nextRelease.version}](${compare}) (${deps.today()})\n\n${atTag(text, repository, nextRelease.gitTag)}\n`
}

export const generateNotes = createGenerateNotes({
  fromCommits,
  today: () => new Date().toISOString().slice(0, 10),
})
