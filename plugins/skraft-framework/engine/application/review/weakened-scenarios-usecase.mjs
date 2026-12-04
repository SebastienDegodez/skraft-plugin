import { english, findingsOf, scenariosOf, summaryOf } from '../../domain/review/weakened-scenarios.mjs'
import { ASKED, askedRightly, forkOf, git, unfetched } from './pull-request-base.mjs'

/**
 * The scenarios a pull request weakens (#662): the review's stage that calls no model reads, with
 * git, the `.feature` files the pull request adds, changes or deletes, on the base and on the
 * pull request, and says each scenario, `Then` or row of `Examples` of the base the pull request
 * removes or changes. Nothing is written on the forge; a person reads the summary, and a
 * comparison that finds something is no failure.
 * @param {any} deps git (commandRunner)
 */
export const createWeakenedScenarios = (deps) => Object.freeze({
  /** @param {{ base?: unknown }} request base: the branch the pull request merges into */
  check: (request) => check(deps, request),
})

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/** @param {any} deps @param {any} request */
const check = async (deps, request) => {
  if (!askedRightly(request)) return failed('invalid-request', ASKED)
  const fork = await forkOf(deps, request.base)
  const files = fork === null ? null : await featuresOf(deps, fork.base)
  if (files === null) return failed('base-unreadable', unfetched(request.base))
  const read = await readAll(deps, fork, files)
  if (!read.ok) return read
  return compared({ branch: request.base, commit: fork.base }, files, read)
}

/** The `.feature` files the pull request adds (A), changes (M) or deletes (D), by path. @param {any} deps @param {string} base */
const featuresOf = async (deps, base) => {
  const listed = await git(deps, ['diff', '--name-status', '--no-renames', '-z', base, 'HEAD', '--', '*.feature'])
  if (listed === null) return null
  const parts = listed.split('\0').filter((part) => part !== '')
  return parts.filter((_, at) => at % 2 === 1).map((path, at) => ({ path, status: parts[at * 2] })).sort((one, other) => one.path.localeCompare(other.path))
}

/**
 * Each side's text of every file, the base's of those changed or deleted, the pull request's of
 * those added or changed.
 * @param {any} deps @param {{ base: string, head: string }} fork @param {Array<{ path: string, status: string }>} files
 */
const readAll = async (deps, fork, files) => {
  const sides = { based: [], held: [] }
  for (const { path, status } of files) {
    const read = await sidesOf(deps, fork, path, status)
    if (read === null) return failed('scenarios-unreadable', `git did not show ${path}`)
    if (read.base !== null) sides.based.push({ file: path, text: read.base })
    if (read.head !== null) sides.held.push({ file: path, text: read.head })
  }
  return { ok: true, ...sides }
}

/** @param {any} deps @param {{ base: string, head: string }} fork @param {string} path @param {string} status */
const sidesOf = async (deps, fork, path, status) => {
  const base = status === 'A' ? '' : await git(deps, ['show', `${fork.base}:${path}`])
  const head = status === 'D' ? '' : await git(deps, ['show', `${fork.head}:${path}`])
  if (base === null || head === null) return null
  return { base: status === 'A' ? null : base, head: status === 'D' ? null : head }
}

/**
 * @param {{ branch: string, commit: string }} base @param {Array<{ path: string }>} files
 * @param {{ based: Array<{ file: string, text: string }>, held: Array<{ file: string, text: string }> }} read
 */
const compared = (base, files, { based, held }) => {
  const notExamined = [...new Set([...based, ...held].filter(({ text }) => !english(text)).map(({ file }) => file))].sort()
  const examined = (/** @type {{ file: string }} */ { file }) => !notExamined.includes(file)
  const baseScenarios = based.filter(examined).map(({ file, text }) => ({ file, scenarios: scenariosOf(text) }))
  const findings = findingsOf(baseScenarios, held.filter(examined).flatMap(({ text }) => scenariosOf(text)))
  const summary = summaryOf(base, { findings, compared: baseScenarios.length, files: files.length, notExamined })
  return { ok: true, base, files: files.map(({ path }) => path), notExamined, findings, summary }
}
