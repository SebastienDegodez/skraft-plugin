import { readJson } from '../code-host/az-cli.mjs'

/**
 * The runs of a workflow of a GitHub repository, created on a day or after, in pages of 100 that
 * `gh api --paginate --slurp` prints as one array of answers.
 * Measured with gh 2.102.0 on github.com (#662): the pages, as one array, each
 * `{ total_count, workflow_runs }`, a run's `created_at` in UTC (`2026-11-26T22:04:57Z`) and a
 * finished run's `status` `completed`; a workflow file the repository does not hold fails with
 * exit code 1 and one page `{ message: 'Not Found', status: '404' }`. Not measured yet: a run
 * still going, and a run counted on a runner.
 *
 * @typedef {import('../../application/ports/workflow-runs.mjs').WorkflowRuns} WorkflowRuns
 * @typedef {{
 *   commandRunner: import('../../application/ports/command-runner.mjs').CommandRunner,
 *   codeHost: Pick<import('../../application/ports/code-host.mjs').CodeHost, 'repository'>,
 * }} Deps
 */
const CALL_TIMEOUT_MS = 120_000
const FINISHED = 'completed'
const NOT_FOUND = '404'

/** @param {Deps} deps @returns {WorkflowRuns} */
export const createWorkflowRuns = (deps) => Object.freeze({
  since: (workflow, day) => since(deps, workflow, day),
})

/** @param {Deps} deps @param {string} workflow @param {string} day */
const since = async (deps, workflow, day) => {
  const repository = await deps.codeHost.repository()
  const answer = repository === null ? null : await deps.commandRunner.run({ argv: argvOf(repository, workflow, day), cwd: '.', timeoutMs: CALL_TIMEOUT_MS })
  const runs = answer === null ? null : runsOf(answer)
  return runs === null ? { ok: false, reason: `GitHub did not return the runs of ${workflow}.` } : { ok: true, runs }
}

/** @param {{ host: string, repository: string }} repository `owner/name` on its host @param {string} workflow @param {string} day */
const argvOf = ({ host, repository }, workflow, day) => ['gh', 'api', `--hostname=${host}`, '--paginate', '--slurp', `repos/${repository}/actions/workflows/${workflow}/runs?per_page=100&created=>=${day}`]

/**
 * The runs of every page; none for a workflow the repository does not hold; null when gh failed
 * otherwise, or a page holds no runs.
 * @param {{ started: boolean, exitCode: number | null, stdout: string }} answer
 */
const runsOf = (answer) => {
  const pages = answer.started ? readJson(answer.stdout) : null
  if (!Array.isArray(pages) || pages.length === 0) return null
  if (answer.exitCode !== 0) return notHeld(pages) ? [] : null
  const listed = pages.map((page) => page?.workflow_runs)
  return listed.every(Array.isArray) ? listed.flat().map(runOf) : null
}

/** @param {any[]} pages */
const notHeld = (pages) => pages.length === 1 && pages[0]?.status === NOT_FOUND

/** @param {any} run @returns {import('../../application/ports/workflow-runs.mjs').WorkflowRun} */
const runOf = (run) => ({ created: String(run?.created_at), running: run?.status !== FINISHED })
