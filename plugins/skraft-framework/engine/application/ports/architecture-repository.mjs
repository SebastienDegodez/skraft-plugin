/**
 * ArchitectureRepository — the branches of the working copy a design run works on, and the base
 * branch a delivery run reads the architecture on.
 *
 * @typedef {{ ok: true, sha: string, paths: string[], read: (path: string) => Promise<string | null> }} Snapshot
 *   sha: the commit the remote has on the base branch; paths: the files it holds, relative to the
 *   repository; read: the text of one of them as that commit holds it, null when it holds none.
 * @typedef {{
 *   branch: (request: { name: string, existing: boolean, base: string }) => Promise<{ ok: true } | { ok: false, code: string, reason: string }>,
 *   concurrent: (request: { own: string, base: string }) => Promise<{ ok: true, branches: Array<{ branch: string, paths: string[] }> } | { ok: false, code: string, reason: string }>,
 *   take: (request: { own: string, base: string, message: string }) => Promise<{ ok: true, sha: string } | { ok: false, conflict: true } | { ok: false, conflict?: false, code: string, reason: string }>,
 *   snapshot: (request: { base: string }) => Promise<Snapshot | { ok: false, code: string, reason: string }>,
 *   unmerged: (request: { sha: string }) => Promise<{ ok: true, paths: string[] } | { ok: false, code: string, reason: string }>,
 * }} ArchitectureRepository
 *   branch: checks the working copy out on the run's branch: a new one from the base branch as
 *   the remote has it, or, for a run that already has a journal (existing), the one it left.
 *   concurrent: every design branch the remote holds other than the run's own, each with the
 *   paths it changes since it left the base branch as the remote has it: none once it is merged.
 *   take: merges the base branch as the remote has it into the run's own branch, checked out,
 *   under that commit message when the merge needs a commit; sha: the commit of the base branch
 *   it took. A merge that stops on a conflict is undone, and the branch is as it was.
 *   snapshot: the base branch as the remote has it now, whatever the working copy holds.
 *   unmerged: the files the design branches, of the remote and of the working copy, change since
 *   each left the base branch at that commit: none for a branch that commit holds already.
 */
export {}
