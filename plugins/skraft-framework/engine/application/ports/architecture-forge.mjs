/**
 * ArchitectureForge — the issues a design run designs, read from the forge of the working copy,
 * and the research it keeps on the one it started from.
 *
 * @typedef {{
 *   number: number, title: string, url: string, body: string, state: 'open' | 'closed', labels: string[],
 *   story: boolean, forge: 'github' | 'azure-devops', repository: string,
 * }} ScopeIssue
 *   story: an issue a design can start from by itself, false for one that only groups others (an
 *   epic, a feature); repository: the repository the forge names it in, with its host when that
 *   is not the forge's public one.
 * @typedef {{ ok: false, code: string, reason: string }} Unread
 * @typedef {{
 *   read: (number: number) => Promise<{ ok: true, issue: ScopeIssue } | Unread>,
 *   descendants: (number: number) => Promise<{ ok: true, stories: ScopeIssue[] } | Unread>,
 *   research: (number: number) => Promise<{ ok: true, body: string | null } | Unread>,
 *   keepResearch: (request: import('./code-host.mjs').IssueCommentRequest) => Promise<{ ok: true, url: string } | import('./code-host.mjs').Failed>,
 *   readComment: (url: string) => Promise<import('./code-host.mjs').CommentReading>,
 *   takesRequestFile: boolean,
 * }} ArchitectureForge
 *   read: the issue of that number. descendants: every story under an epic, however deep.
 *   research: the research comment an earlier design run left on the issue, null when it left none.
 *   keepResearch: rewrites that comment, or posts it, on the repository the issue is read on, which
 *   in a clone of a fork is not the one the working copy pushes to; readComment: the comment at a
 *   URL keepResearch gave, read back there; takesRequestFile: whether the forge's client sends the
 *   comment as a JSON request file.
 */
export {}
