/**
 * IssueHierarchy — the issues above an issue on the forge: its parent, that parent's own, and so on.
 *
 * @typedef {{ ancestors: (number: number) => Promise<{ ok: true, ancestors: number[] } | { ok: false, reason: string }> }} IssueHierarchy
 *   ancestors: nearest first, none for an issue that is no sub-issue.
 */
export {}
