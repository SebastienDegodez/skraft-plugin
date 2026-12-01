/**
 * The runs of a project's workflow on its forge, for the conductor to count what was launched.
 * @typedef {{ created: string, running: boolean }} WorkflowRun when the run was created, as an
 *   ISO date in UTC, and whether it is still going (queued, waiting or in progress)
 * @typedef {{
 *   since: (workflow: string, day: string) => Promise<{ ok: true, runs: WorkflowRun[] } | { ok: false, reason: string }>,
 * }} WorkflowRuns since: the runs of a workflow file created on that day (YYYY-MM-DD) or after;
 *   none for a workflow the repository does not hold
 */
export {}
