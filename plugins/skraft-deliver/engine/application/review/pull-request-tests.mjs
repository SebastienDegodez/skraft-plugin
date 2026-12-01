import { PR_TESTS, RUN_MINUTES, WORKTREE, branchName, examined, failedHere, failing, noTests, onBase, summaryOf, testsOf, unexaminable, unprepared } from '../../domain/review/pull-request-tests.mjs'
import { installWorkflow } from '../architecture/ci-install.mjs'
import { loadConfig } from '../config/bases.mjs'

/**
 * The tests of a pull request, shown red on its base and green on it (#662): the review's stage
 * that calls no model. Each component's test command runs on the pull request, then, for those
 * that pass, on the base checked out in a worktree with the tests the pull request changes. The
 * check fails when tests pass on the base too, fail here, or do not run. Nothing is written on the
 * forge; what a person reads is the outcome's summary, and the commands' output goes to the
 * test log as it comes. Its workflow is put in a project as the delivery's is (ci-install.mjs), in
 * a file of its own.
 * @param {any} deps the configuration, git (commandRunner), the launcher, and the test log
 */
export const createPullRequestTests = (deps) => Object.freeze({
  /** @param {{ base?: unknown }} request base: the branch the pull request merges into */
  check: (request) => check(deps, request),
  /** @param {{ check?: boolean, force?: boolean }} [request] */
  install: (request = {}) => installWorkflow(deps, PR_TESTS, request),
})

const ASKED = 'a check takes the branch the pull request merges into, by its name'
const NOT_PROVED = 'the tests of the pull request do not fail on its base and pass on it: see the summary'
const RUN_MS = RUN_MINUTES * 60_000

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/** @param {any} request */
const asked = (request) => request !== null && typeof request === 'object' && Object.keys(request).every((key) => key === 'base') && branchName(request.base)

/** @param {any} deps @param {any} request */
const check = async (deps, request) => {
  if (!asked(request)) return failed('invalid-request', ASKED)
  const loaded = await loadConfig(deps)
  if (!loaded.ok) return failed('config-invalid', loaded.reason)
  const commits = await commitsOf(deps, request.base)
  if (commits === null) return failed('base-unreadable', `origin/${request.base} is not in the working copy: fetch it (actions/checkout with fetch-depth: 0)`)
  const components = await examine(deps, loaded.config.components, commits)
  const base = { branch: request.base, commit: commits.base }
  const told = { base, components, summary: summaryOf(base, components) }
  return failing(components) ? { ...failed('tests-not-proved', NOT_PROVED), ...told } : { ok: true, ...told }
}

/** @param {any} deps @param {string[]} argv @param {string} [cwd] */
const git = async (deps, argv, cwd = '.') => {
  const result = await deps.commandRunner.run({ argv: ['git', ...argv], cwd })
  return result.started && result.exitCode === 0 ? result.stdout : null
}

/** Where the pull request forks from its base, its own commit, and the files it adds or changes. @param {any} deps @param {string} branch */
const commitsOf = async (deps, branch) => {
  const base = (await git(deps, ['merge-base', 'HEAD', `refs/remotes/origin/${branch}`]))?.trim()
  const head = base ? (await git(deps, ['rev-parse', '--verify', 'HEAD^{commit}']))?.trim() : null
  const changed = head ? await git(deps, ['diff', '--name-only', '--no-renames', '--diff-filter=d', '-z', base, 'HEAD']) : null
  return changed === null || !base || !head ? null : { base, head, changed: changed.split('\0') }
}

/** @param {any} deps @param {import('../../domain/config/skraft-config.mjs').Component[]} components @param {{ base: string, head: string, changed: string[] }} commits */
const examine = async (deps, components, commits) => {
  const here = []
  for (const component of components) here.push(await runHere(deps, component, commits.changed))
  const toBase = here.filter((entry) => entry.verdict === null)
  const based = toBase.length === 0 ? [] : await runOnBase(deps, toBase, commits)
  return here.map((entry) => entry.verdict ?? based[toBase.indexOf(entry)])
}

/** A component's verdict once run here, or what the base still has to run. @param {any} deps @param {any} component @param {string[]} changed */
const runHere = async (deps, component, changed) => {
  const why = unexaminable(component)
  if (why !== null) return { component, tests: [], verdict: examined(component.name, 'not-examined', why) }
  const tests = testsOf(component, changed)
  if (tests.length === 0) return { component, tests, verdict: noTests(component) }
  return { component, tests, verdict: failedHere(component.name, await ran(deps, component.commands.test, component.root), tests) }
}

/**
 * The base checked out in a worktree with the tests of the components that passed here, each one
 * run there; the worktree is removed once made.
 * @param {any} deps @param {Array<{ component: any, tests: string[] }>} entries @param {{ base: string, head: string }} commits
 */
const runOnBase = async (deps, entries, commits) => {
  const added = await git(deps, ['worktree', 'add', '--detach', WORKTREE, commits.base]) !== null
  const ready = added && await git(deps, ['checkout', commits.head, '--', ...entries.flatMap(({ tests }) => tests)], WORKTREE) !== null
  const verdicts = ready ? await runEach(deps, entries) : entries.map(({ component, tests }) => unprepared(component.name, tests))
  if (added) await git(deps, ['worktree', 'remove', '--force', WORKTREE])
  return verdicts
}

/** @param {any} deps @param {Array<{ component: any, tests: string[] }>} entries */
const runEach = async (deps, entries) => {
  const verdicts = []
  for (const { component, tests } of entries) verdicts.push(onBase(component.name, await ran(deps, component.commands.test, inWorktree(component.root)), tests))
  return verdicts
}

/** @param {string} root */
const inWorktree = (root) => (root === '.' ? WORKTREE : `${WORKTREE}/${root}`)

/**
 * How a test command ended, its output written to the test log as it comes.
 * @param {any} deps @param {string} command @param {string} cwd @returns {Promise<import('../../domain/review/pull-request-tests.mjs').Ran>}
 */
const ran = async (deps, command, cwd) => {
  const launched = await deps.launcher.start({ command, cwd, timeoutMs: RUN_MS, onData: (/** @type {string} */ text) => deps.testLog.write(text) })
  if (!launched.ok) return 'unstarted'
  const result = await launched.program.done
  if (!result.started) return 'unstarted'
  if (result.timedOut) return 'unfinished'
  if (result.exitCode === null) return 'stopped'
  return result.exitCode === 0 ? 'passed' : 'failed'
}
