import { allowances, RESUME_TASK, SCOPE, started } from '../../domain/architecture/ci-task.mjs'
import { hostLaunch, isHost, promptOf } from '../../domain/architecture/host-launch.mjs'
import { latestRunBranch, PLUGIN, RUN_BRANCHES, runBranch } from '../../domain/architecture/reply-route.mjs'
import { ciForge } from './ci-forge.mjs'

/**
 * CI run — how a CI job starts the host that conducts the agents (#662): the program, the npm
 * package the job installs it from, its arguments and its prompt, to start a run or to resume the one a reply answers. The job starts
 * the program itself; nothing is launched here. A start is refused while the remote holds a
 * branch of a run of the same issue: that run is answered, or its branch deleted.
 * @param {any} deps
 */
export const createCiRun = (deps) => Object.freeze({
  /** @param {{ kind: string, host: string, issue?: number, epic?: number, workspace: string, plugin: string }} request */
  launch: (request) => launch(deps, request),
})

/** Nothing to start, which fails the job. @param {string} code @param {string} reason */
const refused = (code, reason) => ({ ok: false, program: null, install: null, args: [], code, reason })

/** Whether a path can be one argument of a launch written one argument per line. @param {unknown} text */
const lined = (text) => typeof text === 'string' && text !== '' && !/[\r\n]/.test(text)

/** The host is chosen among skraft's own, before anything is read. @param {any} deps @param {any} request */
const launch = async (deps, request) => {
  if (!isHost(request.host)) return refused('unknown-host', 'a run is launched on claude or copilot: the host asked for is neither')
  if (!lined(request.workspace) || !lined(request.plugin)) return refused('invalid-request', 'a launch names the workspace and the plugin folder, each on one line')
  const asked = await tasked(deps, request)
  return asked.ok ? launched(request, asked) : asked
}

/** @param {any} deps @param {any} request */
const tasked = (deps, request) => {
  if (request.kind === 'start') return starting(deps, request)
  return request.kind === 'resume' ? resuming(deps) : refused('invalid-request', 'a launch starts a run or resumes one')
}

/** @param {any} request @param {{ task: string, what: string }} asked */
const launched = ({ host, kind, workspace, plugin }, { task, what }) => {
  const more = allowances({ kind, plugin })
  const { program, install, args } = hostLaunch({ host, plugin, more, prompt: promptOf({ task, workspace, care: more.care }) })
  return { ok: true, program, install, args, code: null, reason: `${program} ${what}` }
}

/** A run is started for an issue no run of this plugin holds a branch of. @param {any} deps @param {any} request */
const starting = async (deps, request) => {
  const scope = started(request)
  if (scope === null) return refused('invalid-request', SCOPE)
  const forge = await ciForge(deps)
  if (!forge.ok) return refused(forge.code, forge.reason)
  const listed = await forge.codeHost.remoteBranches(RUN_BRANCHES)
  if (!listed.ok) return refused('branches-unreadable', listed.reason)
  return fresh(scope, latestRunBranch(listed.branches, scope.number))
}

/** @param {{ number: number, label: string, task: string }} scope @param {string | null} branch the issue's latest run on the remote */
const fresh = (scope, branch) => (branch === null
  ? { ok: true, task: scope.task, what: `starts a ${PLUGIN} run of ${scope.label}` }
  : refused('run-exists', `a ${PLUGIN} run of #${scope.number} is on ${branch}: answer its question with /skraft-answer, or delete that branch on the remote to start again`))

/** A run is resumed where it was restored, on its own branch. @param {any} deps */
const resuming = async (deps) => {
  const slug = await deps.activePipeline.current()
  if (slug === null) return refused('no-active-run', 'no run is restored in this working copy: nothing is resumed')
  const branch = runBranch(slug)
  return (await deps.sourceControl.branch('.')) === branch
    ? { ok: true, task: RESUME_TASK, what: `resumes run ${slug}` }
    : refused('not-on-run-branch', `run ${slug} is resumed on ${branch}, which is not the branch checked out`)
}
