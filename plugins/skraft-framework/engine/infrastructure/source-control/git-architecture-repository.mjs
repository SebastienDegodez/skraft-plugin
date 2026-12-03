import { SETUP_IGNORES } from '../../domain/config/git-ignore.mjs'
import { isRef } from '../../domain/config/skraft-config.mjs'

/** @typedef {import('../../application/ports/command-runner.mjs').CommandRunner} CommandRunner */
/** @typedef {{ ok: false, code: string, reason: string }} Refused */

// Git asks no one for a password here: a fetch that would prompt fails instead of waiting.
const NO_PROMPT = Object.freeze({ GIT_TERMINAL_PROMPT: '0', GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' })
const CALL_TIMEOUT_MS = 120_000

const NOT_CHECKED_OUT = 'Resume from the branch of this run; it is not checked out.'
const TRACKED_CHANGES = 'Tracked changes must be committed or set aside before starting a new run branch.'
const NOT_A_BRANCH = 'The configured base is not a branch name.'
const NOT_FETCHED = 'The base branch could not be fetched from origin.'
const NO_COMMIT = 'The base branch fetched from origin has no readable commit.'
const NOT_CREATED = 'Git refused to create the run branch from the base branch; a branch of that name may exist already.'

/**
 * The branches of the working copy a design run works on, through Git alone. No Node API here.
 * @param {{ commandRunner: CommandRunner, sourceControl: Pick<import('../../application/ports/source-control.mjs').SourceControl, 'branch'> }} deps
 * @returns {import('../../application/ports/architecture-repository.mjs').ArchitectureRepository}
 */
export const createGitArchitectureRepository = (deps) => Object.freeze({
  branch: (request) => branch(deps, request),
})

/** @param {string} reason @returns {Refused} */
const failed = (reason) => ({ ok: false, code: 'architecture-repository-unavailable', reason })

/** What Git printed, null when it failed. @param {CommandRunner} runner @param {string[]} args */
const git = async (runner, args) => {
  const result = await runner.run({ argv: ['git', ...args], cwd: '.', env: NO_PROMPT, timeoutMs: CALL_TIMEOUT_MS })
  return result.started && result.exitCode === 0 ? result.stdout : null
}

/** @param {string} text */
const lines = (text) => text.split(/\r?\n/).filter((line) => line !== '')

/**
 * The run's branch checked out: the one the working copy is on already, else a new one from the
 * base branch as origin has it now. A run that has a journal left its branch: no other is made.
 * @param {Parameters<typeof createGitArchitectureRepository>[0]} deps @param {{ name: string, existing: boolean, base: string }} request
 */
const branch = async ({ commandRunner, sourceControl }, { name, existing, base }) => {
  if (await sourceControl.branch('.') === name) return { ok: /** @type {const} */ (true) }
  if (existing) return failed(NOT_CHECKED_OUT)
  if (!await clean(commandRunner)) return failed(TRACKED_CHANGES)
  const tip = await baseTip(commandRunner, base)
  if (!tip.ok) return tip
  const created = await git(commandRunner, ['switch', '--quiet', '-c', name, tip.sha])
  return created === null ? failed(NOT_CREATED) : { ok: /** @type {const} */ (true) }
}

/** Whether no tracked file is changed, staged or not, the lines of setup in `.gitignore` aside. @param {CommandRunner} runner */
const clean = async (runner) => (await git(runner, ['diff', '--quiet', '--', '.', ':(exclude).gitignore'])) !== null
  && (await git(runner, ['diff', '--cached', '--quiet'])) !== null
  && onlySetupIgnores(runner)

/**
 * Setup lists the developer's own configuration and the REPL library's packages in `.gitignore`:
 * those lines are no change to set aside. Any other line added, and any line removed, is one.
 * @param {CommandRunner} runner
 */
const onlySetupIgnores = async (runner) => {
  const patch = await git(runner, ['diff', '--unified=0', '--no-color', '--no-ext-diff', '--', '.gitignore'])
  if (patch === null) return false
  const edits = editsOf(lines(patch))
  return edits.removed.every((line) => edits.added.includes(line))
    && edits.added.every((line) => edits.removed.includes(line) || SETUP_IGNORES.includes(line))
}

/**
 * The lines a patch adds and removes: those of its hunks, after the file header. A last line
 * that gains its newline is removed and added again, unchanged.
 * @param {string[]} patch
 */
const editsOf = (patch) => {
  const hunks = patch.slice(Math.max(0, patch.findIndex((line) => line.startsWith('@@'))))
  const marked = (/** @type {string} */ mark) => hunks.filter((line) => line.startsWith(mark)).map((line) => line.slice(1))
  return { added: marked('+'), removed: marked('-') }
}

/** @param {string} base */
const isBranchName = (base) => isRef(base) && !base.startsWith('refs/') && !base.includes(':')

/**
 * The commit origin holds on the base branch, fetched now: what the working copy remembers of
 * origin may be behind what was merged since.
 * @param {CommandRunner} runner @param {string} base
 * @returns {Promise<{ ok: true, sha: string } | Refused>}
 */
const baseTip = async (runner, base) => {
  if (!isBranchName(base)) return failed(NOT_A_BRANCH)
  const fetched = await git(runner, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', 'origin', `refs/heads/${base}`])
  if (fetched === null) return failed(NOT_FETCHED)
  const sha = (await git(runner, ['rev-parse', '--verify', '--quiet', 'FETCH_HEAD^{commit}']))?.trim()
  return sha ? { ok: true, sha } : failed(NO_COMMIT)
}
