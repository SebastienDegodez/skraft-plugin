import { SETUP_IGNORES } from '../../domain/config/git-ignore.mjs'
import { isRef } from '../../domain/config/skraft-config.mjs'
import { code } from '../../domain/reporting/markdown-safety.mjs'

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
const NOT_LISTED = 'The open design branches of origin could not be listed.'
const NO_FILES = 'The files of the base branch fetched from origin could not be listed.'
const NO_LOCAL_DESIGNS = 'The design branches of the working copy could not be listed.'
const TOO_MANY_DESIGNS = 'More than 100 designs are open on design branches; delete the merged branches, then retry.'
/** The most designs, one per commit a design branch is on, a delivery compares with the base branch. */
const MOST_DESIGNS = 100
const NOT_MERGED = "Git could not merge the base branch into the run's branch and stopped on no conflict: commit or set aside the changes the merge would overwrite, check that Git can commit here, then run again."
const NOT_CREATED = 'Git refused to create the run branch from the base branch; a branch of that name may exist already.'

/**
 * The branches of the working copy a design run works on and the base branch a delivery run reads, through Git alone. No Node API here.
 * @param {{ commandRunner: CommandRunner, sourceControl: Pick<import('../../application/ports/source-control.mjs').SourceControl, 'branch' | 'filesAt' | 'show'> }} deps
 * @returns {import('../../application/ports/architecture-repository.mjs').ArchitectureRepository}
 */
export const createGitArchitectureRepository = (deps) => Object.freeze({
  branch: (request) => branch(deps, request),
  concurrent: (request) => concurrent(deps.commandRunner, request),
  take: (request) => take(deps, request),
  snapshot: (request) => snapshot(deps, request),
  unmerged: (request) => unmerged(deps.commandRunner, request),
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

/**
 * The base branch as origin has it now: its commit, the files that commit holds and the text of each.
 * @param {Parameters<typeof createGitArchitectureRepository>[0]} deps @param {{ base: string }} request
 */
const snapshot = async ({ commandRunner, sourceControl }, { base }) => {
  const tip = await baseTip(commandRunner, base)
  if (!tip.ok) return tip
  const paths = await sourceControl.filesAt('.', tip.sha)
  if (paths === null) return failed(NO_FILES)
  return { ok: /** @type {const} */ (true), sha: tip.sha, paths, read: (/** @type {string} */ path) => sourceControl.show('.', tip.sha, path) }
}

/**
 * The base branch as origin has it now, merged into the run's branch: a fast-forward when the
 * branch holds no commit of its own, else a merge commit under that message. A merge Git does not
 * finish is undone, the branch and the working copy left as they were.
 * @param {Parameters<typeof createGitArchitectureRepository>[0]} deps @param {{ own: string, base: string, message: string }} request
 */
const take = async ({ commandRunner, sourceControl }, { own, base, message }) => {
  if (await sourceControl.branch('.') !== own) return failed(NOT_CHECKED_OUT)
  const tip = await baseTip(commandRunner, base)
  if (!tip.ok) return tip
  const merged = await git(commandRunner, ['merge', '--quiet', '--no-edit', '-m', message, '--end-of-options', tip.sha])
  return merged === null ? undone(commandRunner) : tip
}

/**
 * A merge Git did not finish, undone: a conflict when it left files unmerged, else a merge it
 * never started or could not commit.
 * @param {CommandRunner} runner
 * @returns {Promise<{ ok: false, conflict: true } | Refused>}
 */
const undone = async (runner) => {
  const unmerged = await git(runner, ['ls-files', '--unmerged'])
  await git(runner, ['merge', '--abort'])
  return unmerged ? { ok: false, conflict: true } : failed(NOT_MERGED)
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
  if (await fetch(runner, [base]) === null) return failed(NOT_FETCHED)
  const sha = (await git(runner, ['rev-parse', '--verify', '--quiet', 'FETCH_HEAD^{commit}']))?.trim()
  return sha ? { ok: true, sha } : failed(NO_COMMIT)
}

/** The branches of those names as origin holds them now, fetched without a local branch of them. @param {CommandRunner} runner @param {string[]} names */
const fetch = (runner, names) => git(runner, ['fetch', '--quiet', '--no-tags', '--no-recurse-submodules', 'origin', ...names.map((name) => `refs/heads/${name}`)])

// A line of `git ls-remote`: the commit, a tab, the reference.
const DESIGN_HEAD = /^([0-9a-f]{40,64})\trefs\/heads\/(design\/\S+)\r?$/gm

/**
 * Every design branch origin holds other than the run's own, each with what it changes since it
 * left the base branch as origin has it now; with no other, Git is asked nothing more.
 * @param {CommandRunner} runner @param {{ own: string, base: string }} request
 */
const concurrent = async (runner, { own, base }) => {
  const others = await otherDesigns(runner, own)
  if (others === null) return failed(NOT_LISTED)
  if (others.length === 0) return { ok: /** @type {const} */ (true), branches: [] }
  const tip = await baseTip(runner, base)
  return tip.ok ? compared(runner, tip.sha, others) : tip
}

/**
 * The design branches of origin and the commit each is on, the run's own aside; null when origin does not answer.
 * @param {CommandRunner} runner @param {string} own
 */
const otherDesigns = async (runner, own) => {
  const heads = await git(runner, ['ls-remote', '--heads', 'origin', 'refs/heads/design/*'])
  if (heads === null) return null
  return [...heads.matchAll(DESIGN_HEAD)].map(([, sha, name]) => ({ sha, name })).filter(({ name }) => name !== own)
}

/**
 * What each branch changes, its commits fetched first: the working copy may never have seen them.
 * A branch whose commit did not come, or that shares none with the base branch, cannot be compared.
 * @param {CommandRunner} runner @param {string} baseSha @param {Array<{ sha: string, name: string }>} others
 */
const compared = async (runner, baseSha, others) => {
  await fetch(runner, others.map(({ name }) => name))
  return changesOf(runner, baseSha, others, 'origin')
}

/**
 * @param {CommandRunner} runner @param {string} baseSha @param {Array<{ sha: string, name: string }>} designs
 * @param {string} holder who holds those branches, for the reason a person reads
 */
const changesOf = async (runner, baseSha, designs, holder) => {
  const branches = []
  for (const { sha, name } of designs) {
    const paths = await changes(runner, baseSha, sha)
    if (paths === null) return failed(`The design branch ${code(name)} of ${holder} could not be compared with the base branch.`)
    branches.push({ branch: name, paths })
  }
  return { ok: /** @type {const} */ (true), branches }
}

/**
 * The files the design branches change since each left the base branch at that commit, those of
 * origin and those the working copy alone holds: none for a branch that commit holds already.
 * @param {CommandRunner} runner @param {{ sha: string }} request
 */
const unmerged = async (runner, { sha }) => {
  const designs = await everyDesign(runner)
  if (!designs.ok) return designs
  const remote = designs.remote.length === 0 ? { ok: /** @type {const} */ (true), branches: [] } : await compared(runner, sha, designs.remote)
  if (!remote.ok) return remote
  const local = await changesOf(runner, sha, designs.local, 'the working copy')
  return local.ok ? { ok: /** @type {const} */ (true), paths: pathsOf([...remote.branches, ...local.branches]) } : local
}

/** @param {Array<{ paths: string[] }>} branches */
const pathsOf = (branches) => [...new Set(branches.flatMap(({ paths }) => paths))]

/**
 * The designs open on the design branches of origin, and those only the working copy holds: a
 * hundred at most between them. Branches on one commit are one design.
 * @param {CommandRunner} runner
 * @returns {Promise<{ ok: true, remote: Array<{ sha: string, name: string }>, local: Array<{ sha: string, name: string }> } | Refused>}
 */
const everyDesign = async (runner) => {
  const here = await localDesigns(runner)
  if (here === null) return failed(NO_LOCAL_DESIGNS)
  const listed = await otherDesigns(runner, '')
  if (listed === null) return failed(NOT_LISTED)
  const remote = onePerCommit(listed)
  const local = onePerCommit(here).filter(({ sha }) => !remote.some((design) => design.sha === sha))
  return remote.length + local.length > MOST_DESIGNS ? failed(TOO_MANY_DESIGNS) : { ok: true, remote, local }
}

/** @param {Array<{ sha: string, name: string }>} designs */
const onePerCommit = (designs) => [...new Map(designs.map((design) => [design.sha, design])).values()]

// A line of `git for-each-ref`: the commit, a space, the reference.
const LOCAL_BRANCH = /^([0-9a-f]{40,64}) refs\/heads\/(\S+)\r?$/gm

/** The design branches of the working copy and the commit each is on. @param {CommandRunner} runner */
const localDesigns = async (runner) => {
  const heads = await git(runner, ['for-each-ref', '--format=%(objectname) %(refname)', 'refs/heads/design/'])
  return heads === null ? null : [...heads.matchAll(LOCAL_BRANCH)].map(([, sha, name]) => ({ sha, name }))
}

/**
 * The paths a commit changes since its branch left the base branch (three dots): none once the
 * base branch holds it. Null-separated, so that Git quotes no name.
 * @param {CommandRunner} runner @param {string} baseSha @param {string} sha
 */
const changes = async (runner, baseSha, sha) => {
  const diff = await git(runner, ['diff', '--name-only', '--no-renames', '-z', `${baseSha}...${sha}`, '--'])
  return diff === null ? null : diff.split('\0').filter((path) => path !== '')
}
