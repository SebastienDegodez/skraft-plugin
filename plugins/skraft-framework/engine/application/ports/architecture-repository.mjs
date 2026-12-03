/**
 * ArchitectureRepository — the branches of the working copy a design run works on.
 *
 * @typedef {{
 *   branch: (request: { name: string, existing: boolean, base: string }) => Promise<{ ok: true } | { ok: false, code: string, reason: string }>,
 *   concurrent: (request: { own: string, base: string }) => Promise<{ ok: true, branches: Array<{ branch: string, paths: string[] }> } | { ok: false, code: string, reason: string }>,
 * }} ArchitectureRepository
 *   branch: checks the working copy out on the run's branch: a new one from the base branch as
 *   the remote has it, or, for a run that already has a journal (existing), the one it left.
 *   concurrent: every design branch the remote holds other than the run's own, each with the
 *   paths it changes since it left the base branch as the remote has it: none once it is merged.
 */
export {}
