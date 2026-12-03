/**
 * @typedef {import('../ports/architecture-forge.mjs').ArchitectureForge} ArchitectureForge
 * @typedef {import('../ports/architecture-forge.mjs').ScopeIssue} ScopeIssue
 * @typedef {{ issue?: unknown, epic?: unknown }} ScopeRequest
 * @typedef {{ ok: false, code: string, reason: string }} NoScope
 * @typedef {{ ok: true, root: ScopeIssue, stories: ScopeIssue[], excluded: Array<{ issue: number, reason: string }> }} Scope
 *   root: the issue or the epic the run is named after; stories: the open ones it designs;
 *   excluded: those of an epic it leaves out, each with why.
 */

/**
 * What a design run designs: one open story, or the open stories under an epic. Closed stories of
 * an epic are left out, never asked about; a label decides nothing.
 * @param {{ architectureForge: ArchitectureForge }} deps @param {ScopeRequest} request
 * @returns {Promise<Scope | NoScope>}
 */
export const checkScope = async ({ architectureForge }, request) => {
  const number = request.issue ?? request.epic
  if (!validRequest(request, number)) return noScope('invalid-scope', 'Choose exactly one positive issue or epic number.')
  const root = await architectureForge.read(/** @type {number} */ (number))
  if (!root.ok) return root
  if (!isOpen(root.issue)) return noScope('issue-not-open', 'The selected issue is not open.')
  return openStories(architectureForge, request, root.issue)
}

/** @param {ArchitectureForge} forge @param {ScopeRequest} request @param {ScopeIssue} root @returns {Promise<Scope | NoScope>} */
const openStories = async (forge, request, root) => {
  const scope = await storiesOf(forge, request, root)
  if (!scope.ok) return scope
  const stories = scope.stories.filter(isOpen)
  if (stories.length === 0) return noScope('no-open-story', 'No open story is available for design.')
  return { ok: true, root, stories, excluded: scope.stories.filter((story) => !isOpen(story)).map(exclusion) }
}

/** @param {ArchitectureForge} forge @param {ScopeRequest} request @param {ScopeIssue} issue */
const storiesOf = async (forge, request, issue) => {
  if (request.epic) return forge.descendants(issue.number)
  return issue.story ? { ok: /** @type {const} */ (true), stories: [issue] } : noScope('issue-not-a-story', 'Choose a story issue, or use the epic input to discover stories.')
}

/** @param {string} code @param {string} reason @returns {NoScope} */
const noScope = (code, reason) => ({ ok: false, code, reason })

/** Exactly one of the two, a positive whole number. @param {ScopeRequest} request @param {unknown} number */
const validRequest = (request, number) => Number.isSafeInteger(number) && /** @type {number} */ (number) > 0 && Boolean(request.issue) !== Boolean(request.epic)

/** @param {ScopeIssue} issue */
const isOpen = ({ state }) => state === 'open'

/** @param {ScopeIssue} issue */
const exclusion = ({ number }) => ({ issue: number, reason: 'Issue is not open; omit it.' })
