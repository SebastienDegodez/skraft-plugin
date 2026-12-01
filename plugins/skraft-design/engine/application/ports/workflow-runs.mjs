/**
 * The runs of a project's workflow on its forge, for the conductor to count what was launched.
 * @typedef {{ created: string, running: boolean, title: string }} WorkflowRun when the run was
 *   created, as an ISO date in UTC, whether it is still going (queued, waiting or in progress),
 *   and the title its workflow gives it
 * @typedef {{
 *   since: (workflow: string, day: string) => Promise<{ ok: true, runs: WorkflowRun[] } | { ok: false, reason: string }>,
 *   start: (workflow: string, input: string) => Promise<{ ok: true } | { ok: false, reason: string }>,
 * }} WorkflowRuns since: the runs of a workflow file created on that day (YYYY-MM-DD) or after;
 *   none for a workflow the repository does not hold. start: a run of a workflow file with one
 *   input, `name=value`
 */
export {}
