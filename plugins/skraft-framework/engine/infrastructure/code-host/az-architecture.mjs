import { RESEARCH_MARKER } from '../../domain/architecture/research.mjs'
import { azureRepositoryKeyOf } from '../../domain/config/azure-remote.mjs'
import { STORY_TYPES, workItemReading } from '../../domain/pipeline/work-item.mjs'
import { keptCommentOf } from '../../domain/pipeline/work-item-comment.mjs'
import { commentsOf, keepComment, NO_SUCH_WORK_ITEM } from './az-boards.mjs'
import { QUIET, readJson, remoteOf, run, succeeded } from './az-cli.mjs'
import { readComment } from './az-read-back.mjs'
import { NO_HIERARCHY, storiesUnder, unread } from './epic-stories.mjs'

/**
 * @typedef {import('../../application/ports/command-runner.mjs').CommandRunner} CommandRunner
 * @typedef {import('../../application/ports/architecture-forge.mjs').ScopeIssue} ScopeIssue
 * @typedef {import('../../application/ports/architecture-forge.mjs').Unread} Unread
 * @typedef {import('./az-cli.mjs').Remote} Remote
 * @typedef {{ commandRunner: CommandRunner, remote: Remote }} Forge
 */

const NO_REMOTE = 'The working copy has no Git remote whose URL names an Azure DevOps organization, project and repository.'
const NO_WORK_ITEM = 'Azure DevOps has no work item of that number, or az may not read it.'
const UNREADABLE = 'Azure DevOps did not return a readable work item.'
const NOT_DESIGNED = 'The work item is neither a supported story, an Epic nor a Feature.'
const OTHER_PROJECT = 'The work item belongs to another project than the one the Git remote names.'
const NO_STATE = 'Azure DevOps did not return a readable work item state.'
const NO_COMMENTS = 'The comments of the work item could not be read.'

/**
 * ArchitectureForge on `az`, the Azure CLI with its azure-devops extension, through any host's
 * CommandRunner: the work items of Azure Boards, on the organization and the project the Git
 * remote names. Every failure is a fixed reason: no output of az reaches the caller. No Node API here.
 * @param {{ commandRunner: CommandRunner }} options
 * @returns {import('../../application/ports/architecture-forge.mjs').ArchitectureForge}
 */
export const createAzArchitecture = ({ commandRunner }) => Object.freeze({
  read: (number) => read(commandRunner, number),
  descendants: (number) => descendants(commandRunner, number),
  research: (number) => research(commandRunner, number),
  keepResearch: (request) => keepComment(commandRunner, request),
  readComment: (url) => readComment(commandRunner, url),
  takesRequestFile: true,
})

/** @param {CommandRunner} commandRunner @param {number} number */
const read = async (commandRunner, number) => {
  const remote = await remoteOf(commandRunner)
  if (remote === null) return unread(NO_REMOTE)
  const shown = await show({ commandRunner, remote }, number)
  return shown.ok ? scopeItem(shown.item, number, remote) : shown
}

/** The work item as az prints it, with the links to those under it. @param {Forge} forge @param {number} number @returns {Promise<{ ok: true, item: any } | Unread>} */
const show = async ({ commandRunner, remote }, number) => {
  const shown = await run(commandRunner, ['az', 'boards', 'work-item', 'show', `--id=${number}`, '--expand=relations', `--organization=${remote.organization}`, ...QUIET])
  if (!succeeded(shown)) return unread(NO_SUCH_WORK_ITEM.test(shown.stderr) ? NO_WORK_ITEM : UNREADABLE)
  return { ok: true, item: readJson(shown.stdout) }
}

/** The work item types a design reads: the stories, and the two that only group others. */
const DESIGNED_TYPES = Object.freeze([...STORY_TYPES, 'Epic', 'Feature'])

/** @param {any} item @param {number} number @param {Remote} remote @returns {{ ok: true, issue: ScopeIssue } | Unread} */
const scopeItem = (item, number, remote) => {
  const type = typeOf(item)
  if (type === null) return unread(UNREADABLE)
  if (!DESIGNED_TYPES.includes(type)) return unread(NOT_DESIGNED)
  const reading = workItemReading({ number, ...remote }, asStory(item))
  if (reading?.read !== 'issue') return unread(whyUnread(reading))
  return withState(reading.issue, item.fields, { story: STORY_TYPES.includes(type), repository: azureRepositoryKeyOf(remote).repository })
}

/** @param {any} item @returns {string | null} null when az printed no work item */
const typeOf = (item) => {
  const type = item?.fields?.['System.WorkItemType']
  return typeof type === 'string' ? type : null
}

/** @param {ReturnType<typeof workItemReading>} reading */
const whyUnread = (reading) => (reading?.read === 'other-project' ? OTHER_PROJECT : UNREADABLE)

/** The work item read as a story is: an Epic or a Feature has the same title, project and description. @param {any} item */
const asStory = (item) => ({ ...item, fields: { ...item.fields, 'System.WorkItemType': STORY_TYPES[0] } })

/**
 * @param {import('../../application/ports/code-host.mjs').Issue} issue @param {Record<string, unknown>} fields
 * @param {Pick<ScopeIssue, 'story' | 'repository'>} named @returns {{ ok: true, issue: ScopeIssue } | Unread}
 */
const withState = (issue, fields, named) => {
  const state = stateOf(fields['System.State'])
  if (state === null) return unread(NO_STATE)
  return { ok: true, issue: { ...issue, state, labels: tagsOf(fields['System.Tags']), ...named, forge: 'azure-devops' } }
}

/** The states that end a work item in the Agile, Scrum, CMMI and Basic processes (not measured: docs/v2/host-verification.md). */
const CLOSED_STATES = Object.freeze(['closed', 'done', 'completed', 'removed'])

/** @param {unknown} state @returns {'open' | 'closed' | null} null when the work item names none */
const stateOf = (state) => {
  if (typeof state !== 'string' || state.trim() === '') return null
  return CLOSED_STATES.includes(state.trim().toLowerCase()) ? 'closed' : 'open'
}

/** The tags of a work item, which Azure Boards writes in one field, a semicolon between them. @param {unknown} tags */
const tagsOf = (tags) => String(tags ?? '').split(';').map((tag) => tag.trim()).filter((tag) => tag !== '')

/** @param {CommandRunner} commandRunner @param {number} number */
const descendants = async (commandRunner, number) => {
  const remote = await remoteOf(commandRunner)
  if (remote === null) return unread(NO_REMOTE)
  return storiesUnder(number, (each, root) => withChildren({ commandRunner, remote }, each, root))
}

/**
 * A work item and the numbers of those under it. A story under the epic is asked for none: what
 * it holds is its tasks.
 * @param {Forge} forge @param {number} number @param {boolean} root
 */
const withChildren = async (forge, number, root) => {
  const shown = await show(forge, number)
  const found = shown.ok ? scopeItem(shown.item, number, forge.remote) : shown
  if (!found.ok || !shown.ok) return found
  if (!root && found.issue.story) return { ...found, children: [] }
  const children = childrenOf(shown.item.relations ?? [])
  return children === null ? unread(NO_HIERARCHY) : { ...found, children }
}

/** The link from a work item to one under it, and the number its address ends with. */
const CHILD = 'System.LinkTypes.Hierarchy-Forward'
const WORK_ITEM = /\/workItems\/(\d+)$/i

/** @param {unknown} relations @returns {number[] | null} null when they are no list; NaN for a link whose address names no work item */
const childrenOf = (relations) => {
  if (!Array.isArray(relations)) return null
  return relations.filter((relation) => relation?.rel === CHILD).map((relation) => Number(WORK_ITEM.exec(String(relation.url))?.[1]))
}

/**
 * The latest comment of the work item that opens with the research marker, as written or escaped
 * as HTML: the one a run rewrites. Who wrote it is not checked, as for any comment a run keeps.
 * @param {CommandRunner} commandRunner @param {number} number @returns {Promise<{ ok: true, body: string | null } | Unread>}
 */
const research = async (commandRunner, number) => {
  const remote = await remoteOf(commandRunner)
  if (remote === null) return unread(NO_REMOTE)
  const comments = await commentsOf(commandRunner, remote, number)
  if (comments === null) return unread(NO_COMMENTS)
  return { ok: true, body: keptCommentOf(remote, { number, marker: RESEARCH_MARKER, url: null }, comments)?.text ?? null }
}
