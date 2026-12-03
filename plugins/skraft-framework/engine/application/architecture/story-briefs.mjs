import { briefFolder, briefName, citationProblem, citedPaths, identityGaps, isBriefOf, readBrief } from '../../domain/architecture/brief.mjs'
import { regularFile } from '../shared/workspace-reading.mjs'

/**
 * @typedef {{ workspace: import('../ports/workspace.mjs').ConfigSource }} BriefDeps
 * @typedef {import('../../domain/architecture/brief.mjs').Story} Story
 */

/**
 * Why the briefs a design pass leaves send its architect back: a story of the pass without its one
 * brief in the run's folder, a brief the engine cannot read or that designs another story than the
 * one the run read, a document or an ADR it may not cite.
 * @param {BriefDeps} deps @param {{ slug: string, stories: Story[] }} pass
 * @returns {Promise<string[]>}
 */
export const briefFailures = async ({ workspace }, { slug, stories }) => {
  const folder = briefFolder(slug)
  const names = ((await workspace.list(folder)) ?? []).map(({ name }) => name)
  const failures = []
  for (const story of stories) failures.push(...await storyFailures(workspace, story, { folder, names }))
  return failures
}

/** @param {BriefDeps['workspace']} workspace @param {Story} story @param {{ folder: string, names: string[] }} written */
const storyFailures = async (workspace, story, { folder, names }) => {
  const briefs = names.filter((name) => isBriefOf(name, story.number))
  if (briefs.length !== 1) return [briefCount(story.number, { folder, briefs })]
  const path = `${folder}/${briefs[0]}`
  const read = readBrief((await regularFile(workspace, path)) ?? '')
  if ('problem' in read) return [`${path}: the brief is unreadable: ${read.problem}.`]
  const gaps = identityGaps(read.brief, story)
  if (gaps.length > 0) return [`${path}: the brief header does not match the engine's identity; copy exactly ${gaps.join(', ')}.`]
  return citedFailures(workspace, path, citedPaths(read.brief))
}

/** @param {number} issue @param {{ folder: string, briefs: string[] }} found the files of the run's folder named as the story's brief */
const briefCount = (issue, { folder, briefs }) => (briefs.length === 0
  ? `Story #${issue} has no architecture brief: write it in ${folder}/, named ${briefName(issue)}.`
  : `Story #${issue} has ${briefs.length} architecture briefs in ${folder}/ (${[...briefs].sort().join(', ')}): keep one.`)

/** @param {BriefDeps['workspace']} workspace @param {string} path the brief @param {string[]} cited */
const citedFailures = async (workspace, path, cited) => {
  const failures = []
  for (const document of cited) {
    const problem = citationProblem(document, await regularFile(workspace, document))
    if (problem !== null) failures.push(`${path}: ${problem}.`)
  }
  return failures
}
