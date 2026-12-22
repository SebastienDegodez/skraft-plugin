// semantic-release plugin: the notes of a release.
//
// A version that has docs/releases/<version>.md is released with that text, in the GitHub release
// and in CHANGELOG.md. Every other version keeps the notes generated from its commits. Written
// for 2.0.0, whose generated notes would list the hundreds of commits of the V2 line.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const NOTES = 'docs/releases'

const fromCommits = async (config, context) => {
  const { generateNotes } = await import('@semantic-release/release-notes-generator')
  return generateNotes(config, context)
}

const webUrl = (repositoryUrl) =>
  repositoryUrl.replace(/^git\+/, '').replace(/^git@([^:]+):/, 'https://$1/').replace(/\/\/[^/@]+@/, '//').replace(/\.git$/, '')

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
  const compare = `${webUrl(options.repositoryUrl)}/compare/${lastRelease.gitTag}...${nextRelease.gitTag}`
  return `# [${nextRelease.version}](${compare}) (${deps.today()})\n\n${text}\n`
}

export const generateNotes = createGenerateNotes({
  fromCommits,
  today: () => new Date().toISOString().slice(0, 10),
})
