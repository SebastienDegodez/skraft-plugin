import { RESEARCH_MARKER } from '../../domain/architecture/research.mjs'
import { holdsMarker, OPENS } from '../../domain/pipeline/forge-comment.mjs'
import { NO_HIERARCHY, storiesUnder, unread } from './epic-stories.mjs'
import { api, keepIssueComment, NO_SUCH_ISSUE, readComment, readJsonLines, reviewedRemote, run, signedIn, succeeded } from './gh-code-host.mjs'

/**
 * @typedef {import('../../application/ports/command-runner.mjs').CommandRunner} CommandRunner
 * @typedef {import('../../application/ports/architecture-forge.mjs').ScopeIssue} ScopeIssue
 * @typedef {import('../../application/ports/architecture-forge.mjs').Unread} Unread
 * @typedef {import('./gh-code-host.mjs').Remote} Remote
 * @typedef {{ commandRunner: CommandRunner, remote: Remote }} Forge
 */

const NO_REMOTE = 'The working copy has no Git remote whose URL names a host and a repository.'
const NO_ISSUE = 'GitHub has no issue of that number in the repository.'
const PULL_REQUEST = 'The number names a pull request, not an issue.'
const UNREADABLE = 'GitHub did not return a readable issue.'
const ELSEWHERE = 'An issue under the epic belongs to another repository than the one the Git remote names; a design run reads one repository.'
const NO_COMMENTS = 'The comments of the issue could not be read.'

/**
 * ArchitectureForge on `gh`, the GitHub CLI, through any host's CommandRunner. An issue is read
 * on the repository gh would pick in a clone of a fork, as a pipeline run reads its story, and
 * the research comment is kept and read on that same repository. Every failure is a fixed
 * reason: no output of gh reaches the caller. No Node API here.
 * @param {{ commandRunner: CommandRunner }} options
 * @returns {import('../../application/ports/architecture-forge.mjs').ArchitectureForge}
 */
export const createGhArchitecture = ({ commandRunner }) => Object.freeze({
  read: (number) => read(commandRunner, number),
  descendants: (number) => descendants(commandRunner, number),
  research: (number) => research(commandRunner, number),
  keepResearch: (request) => keepIssueComment(commandRunner, request, reviewedRemote, OPENS),
  readComment: (url) => readComment(commandRunner, url, reviewedRemote),
  takesRequestFile: false,
})

/** @param {CommandRunner} commandRunner @param {number} number */
const read = async (commandRunner, number) => {
  const remote = await reviewedRemote(commandRunner)
  return remote === null ? unread(NO_REMOTE) : issueOf({ commandRunner, remote }, number)
}

/** What `gh issue view` prints of an issue a design starts from. */
const VIEWED = 'title,url,body,state,labels'

/** @param {Forge} forge @param {number} number @returns {Promise<{ ok: true, issue: ScopeIssue } | Unread>} */
const issueOf = async ({ commandRunner, remote }, number) => {
  const result = await run(commandRunner, ['gh', 'issue', 'view', String(number), `--repo=${remote.repository}`, `--json=${VIEWED}`])
  if (NO_SUCH_ISSUE.test(result.stderr)) return unread(NO_ISSUE)
  const viewed = succeeded(result) ? viewedOf(result.stdout) : null
  return viewed === null ? unread(UNREADABLE) : scopeIssue(viewed, number, remote)
}

/**
 * @typedef {{ title: string, url: string, body: string, state: unknown, labels: Array<{ name: string }> }} Viewed
 */

/** What gh printed; null unless it holds an issue's text and its labels. @param {string} text @returns {Viewed | null} */
const viewedOf = (text) => {
  const viewed = jsonOf(text)
  return isViewed(viewed) ? viewed : null
}

/** @param {string} text @returns {any} null when the text is no JSON */
const jsonOf = (text) => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** @param {any} viewed */
const isViewed = (viewed) => [viewed?.title, viewed?.url, viewed?.body].every((field) => typeof field === 'string')
  && Array.isArray(viewed.labels) && viewed.labels.every((/** @type {any} */ label) => typeof label?.name === 'string')

/** gh views the number of a pull request too, whose page is `/pull/<number>`. */
const PULL_PAGE = /\/pull\/\d+$/

/** The states gh prints of an issue (gh 2.92.0); a pull request has others. */
const STATES = new Map([['OPEN', /** @type {const} */ ('open')], ['CLOSED', /** @type {const} */ ('closed')]])

/**
 * The issue of the number asked: its page ends with that number, which an issue moved to another
 * repository no longer does.
 * @param {Viewed} viewed @param {number} number @param {Remote} remote @returns {{ ok: true, issue: ScopeIssue } | Unread}
 */
const scopeIssue = ({ title, url, body, state, labels }, number, remote) => {
  if (PULL_PAGE.test(url)) return unread(PULL_REQUEST)
  const read = STATES.get(/** @type {string} */ (state))
  if (read === undefined || !url.endsWith(`/issues/${number}`)) return unread(UNREADABLE)
  return { ok: true, issue: { number, title, url, body, state: read, labels: labels.map((label) => label.name), story: true, forge: 'github', repository: nameOf(remote) } }
}

/** `<owner>/<repo>` of the remote. @param {Remote} remote */
const ownerRepo = (remote) => remote.repository.slice(remote.host.length + 1)

/** The repository as a document names it: `<owner>/<repo>` on github.com, with its host elsewhere. @param {Remote} remote */
const nameOf = (remote) => (remote.host.toLowerCase() === 'github.com' ? ownerRepo(remote) : `${remote.host.toLowerCase()}/${ownerRepo(remote)}`)

/** @param {CommandRunner} commandRunner @param {number} number */
const descendants = async (commandRunner, number) => {
  const remote = await reviewedRemote(commandRunner)
  if (remote === null) return unread(NO_REMOTE)
  return storiesUnder(number, (each) => withSubIssues({ commandRunner, remote }, each))
}

/** An issue and the numbers of its sub-issues. @param {Forge} forge @param {number} number */
const withSubIssues = async (forge, number) => {
  const found = await issueOf(forge, number)
  if (!found.ok) return found
  const under = await subIssues(forge, number)
  return under.ok ? { ...found, children: under.numbers } : under
}

/**
 * The sub-issues of an issue, every page of them. One of another repository is no issue of this
 * one: its number would name a different issue here.
 * @param {Forge} forge @param {number} number @returns {Promise<{ ok: true, numbers: unknown[] } | Unread>}
 */
const subIssues = async (forge, number) => {
  const listed = await api(forge, `issues/${number}/sub_issues`, ['--paginate', '--jq=.[]'])
  const items = succeeded(listed) ? readJsonLines(listed.stdout) : null
  if (items === null) return unread(NO_HIERARCHY)
  const here = `/repos/${ownerRepo(forge.remote)}`.toLowerCase()
  if (!items.every((item) => String(item?.repository_url).toLowerCase().endsWith(here))) return unread(ELSEWHERE)
  return { ok: true, numbers: items.map((item) => item.number) }
}

/** @param {CommandRunner} commandRunner @param {number} number */
const research = async (commandRunner, number) => {
  const remote = await reviewedRemote(commandRunner)
  return remote === null ? unread(NO_REMOTE) : researchOn({ commandRunner, remote }, number)
}

/**
 * The signed-in user's latest comment of the issue that opens with the research marker: the one
 * a run rewrites, never someone else's nor a reply quoting it.
 * @param {Forge} forge @param {number} number @returns {Promise<{ ok: true, body: string | null } | Unread>}
 */
const researchOn = async (forge, number) => {
  const login = await signedIn(forge)
  const comments = login === null ? null : await commentsOf(forge, number)
  if (comments === null) return unread(NO_COMMENTS)
  const mine = comments.filter((comment) => comment.user?.login === login && holdsMarker(String(comment.body), { marker: RESEARCH_MARKER, markerAt: OPENS }))
  return { ok: true, body: mine.at(-1)?.body ?? null }
}

/** @param {Forge} forge @param {number} number */
const commentsOf = async (forge, number) => {
  const listed = await api(forge, `issues/${number}/comments`, ['--paginate', '--jq=.[]'])
  return succeeded(listed) ? readJsonLines(listed.stdout) : null
}
