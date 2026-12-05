import { CI_WORKFLOWS, kindOfWorkflow, latestRunOf, runBranch } from '../../domain/pipeline/ci-routes.mjs'
import { allowances, hostLaunch, isHost, promptOf, resumeTask, startTask } from '../../domain/pipeline/host-launch.mjs'
import { kindOf } from '../../domain/pipeline/run-kind.mjs'
import { ciForge } from '../architecture/ci-forge.mjs'
import { openActiveRun } from '../pipeline/active-run.mjs'

/**
 * @typedef {Parameters<typeof openActiveRun>[0] & Parameters<typeof ciForge>[0] & {
 *   sourceControl: Pick<import('../ports/source-control.mjs').SourceControl, 'branch'>,
 * }} CiLaunchDeps
 * @typedef {{ workflow: unknown, kind: unknown, host: unknown, issue?: unknown, epic?: unknown, workspace: unknown, plugin: unknown }} LaunchRequest
 * @typedef {{ ok: boolean, program: string | null, install: string | null, args: string[], code: string | null, reason: string }} CiLaunchOutcome
 */

/**
 * CI launch — how a CI job starts the host that conducts the agents, to start a run of its
 * workflow or to resume the one a reply answers: the program, the npm package the job installs
 * it from, and its arguments. Nothing is launched here. A start is refused while the remote holds
 * the branch of a run of the same issue: that run is answered, or its branch deleted.
 * @param {CiLaunchDeps} deps
 */
export const createCiLaunch = (deps) => Object.freeze({
  /** @param {LaunchRequest} request @returns {Promise<CiLaunchOutcome>} */
  launch: (request) => launch(deps, request),
})

/** Nothing to start, which fails the job. @param {string} code @param {string} reason @returns {CiLaunchOutcome} */
const refused = (code, reason) => ({ ok: false, program: null, install: null, args: [], code, reason })

/** Whether a path can be one argument of a launch written one argument per line. @param {unknown} text */
const lined = (text) => typeof text === 'string' && text !== '' && !/[\r\n]/.test(text)

/** The host is chosen among skraft's own, before anything is read. @param {CiLaunchDeps} deps @param {LaunchRequest} request @returns {Promise<CiLaunchOutcome>} */
const launch = async (deps, request) => {
  if (!isHost(request.host)) return refused('unknown-host', 'a run is launched on claude or copilot: the host asked for is neither')
  if (!CI_WORKFLOWS.includes(/** @type {any} */ (request.workflow)) || !lined(request.workspace) || !lined(request.plugin)) return refused('invalid-request', 'a launch names its workflow, design or delivery, the workspace and the plugin folder, each on one line')
  const asked = await tasked(deps, request)
  return 'task' in asked ? launched(/** @type {any} */ (request), asked) : asked
}

/** @param {CiLaunchDeps} deps @param {LaunchRequest} request */
const tasked = (deps, request) => {
  if (request.kind === 'start') return starting(deps, request)
  return request.kind === 'resume' ? resuming(deps, /** @type {any} */ (request.workflow)) : Promise.resolve(refused('invalid-request', 'a launch starts a run or resumes one'))
}

/** @param {{ host: string, workflow: any, kind: 'start' | 'resume', workspace: string, plugin: string }} request @param {{ task: string, what: string }} asked @returns {CiLaunchOutcome} */
const launched = ({ host, workflow, kind, workspace, plugin }, { task, what }) => {
  const more = allowances({ workflow, kind, plugin })
  const { program, install, args } = hostLaunch({ host, plugin, more, prompt: promptOf({ task, workspace, care: more.care }) })
  return { ok: true, program, install, args, code: null, reason: `${program} ${what}` }
}

/** A run is started for an issue of which the remote holds no run branch. @param {CiLaunchDeps} deps @param {LaunchRequest} request */
const starting = async (deps, request) => {
  const workflow = /** @type {import('../../domain/pipeline/ci-routes.mjs').CiWorkflow} */ (request.workflow)
  const scope = scopeOf(workflow, request)
  if (scope === null) return refused('invalid-request', 'a launch by hand names one issue, or for a design one epic, by its number')
  const forge = await ciForge(deps)
  if (!forge.ok) return refused(forge.code, forge.reason)
  const branch = runBranch(kindOfWorkflow(workflow), `${scope.epic ? 'epic' : 'issue'}-${scope.number}`)
  const held = await heldRun(forge.codeHost, branch)
  if (held === null) return { task: startTask(workflow, scope), what: `starts the ${workflow} of ${scope.epic ? 'epic ' : ''}#${scope.number}` }
  return 'code' in held ? held : refused('run-exists', `a ${workflow} run of #${scope.number} is on ${held.branch}: answer its question with /skraft-answer, or delete that branch on the remote to start again`)
}

/**
 * The latest run of the issue the remote holds, its first run's branch or a later one; null when it holds none.
 * @param {import('../ports/code-host.mjs').CodeHost} codeHost @param {string} branch the branch of the issue's first run
 */
const heldRun = async (codeHost, branch) => {
  const listed = await codeHost.remoteBranches(branch)
  if (!listed.ok) return refused('branches-unreadable', listed.reason)
  const held = latestRunOf(listed.branches, branch)
  return held === null ? null : { branch: held }
}

/** @param {import('../../domain/pipeline/ci-routes.mjs').CiWorkflow} workflow @param {LaunchRequest} request */
const scopeOf = (workflow, { issue, epic }) => {
  const named = [[false, issue], [true, epic]].filter(([, value]) => value !== undefined && value !== null)
  if (named.length !== 1 || !Number.isSafeInteger(named[0][1]) || Number(named[0][1]) <= 0) return null
  return named[0][0] && workflow === 'delivery' ? null : { epic: Boolean(named[0][0]), number: Number(named[0][1]) }
}

/** A run is resumed where it was restored, on its own branch, by its own workflow. @param {CiLaunchDeps} deps @param {import('../../domain/pipeline/ci-routes.mjs').CiWorkflow} workflow */
const resuming = async (deps, workflow) => {
  const opened = await openActiveRun(deps, null)
  if (!opened.ok) return refused('no-active-run', 'no run is restored in this working copy: nothing is resumed')
  const kind = kindOf(opened.journal.events[0])
  if (kind !== kindOfWorkflow(workflow)) return refused('not-this-workflow', `${opened.slug} is a ${kind} run: the ${workflow} workflow does not resume it`)
  const branch = runBranch(kind, opened.slug)
  if ((await deps.sourceControl.branch('.')) !== branch) return refused('not-on-run-branch', `run ${opened.slug} is resumed on ${branch}, which is not the branch checked out`)
  return { task: resumeTask(workflow), what: `resumes ${opened.slug}` }
}
