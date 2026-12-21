/**
 * The stories under an epic, however deep, as the adapters of an ArchitectureForge find them:
 * each issue read once, level by level, an issue two parents hold counted once.
 *
 * @typedef {import('../../application/ports/architecture-forge.mjs').ScopeIssue} ScopeIssue
 * @typedef {import('../../application/ports/architecture-forge.mjs').Unread} Unread
 * @typedef {(number: number, root: boolean) => Promise<{ ok: true, issue: ScopeIssue, children: unknown[] } | Unread>} Visit
 *   an issue and the numbers of those right under it, as its forge gives them.
 */

/** How many issues an epic may hold, itself included: a forge is asked once or twice per issue. */
const LIMIT = 1000
const TOO_WIDE = `The epic exceeds the ${LIMIT}-item discovery limit.`
export const NO_HIERARCHY = 'The epic hierarchy could not be read.'

/** Why a forge gave no scope, in the engine's words. @param {string} reason @returns {Unread} */
export const unread = (reason) => ({ ok: false, code: 'forge-unreadable', reason })

/**
 * Every story under the root: an issue under it that holds no other and that a design can start
 * from. The root is never one of them.
 * @param {number} root @param {Visit} visit @returns {Promise<{ ok: true, stories: ScopeIssue[] } | Unread>}
 */
export const storiesUnder = async (root, visit) => {
  const walk = { root, queue: [root], known: new Set([root]), stories: /** @type {ScopeIssue[]} */ ([]) }
  while (walk.queue.length > 0) {
    const step = await advance(walk, visit)
    if (!step.ok) return step
  }
  return { ok: true, stories: walk.stories }
}

/** @typedef {{ root: number, queue: number[], known: Set<number>, stories: ScopeIssue[] }} Walk */

/** Reads the next issue and queues those under it. @param {Walk} walk @param {Visit} visit @returns {Promise<{ ok: true } | Unread>} */
const advance = async (walk, visit) => {
  const number = /** @type {number} */ (walk.queue.shift())
  const found = await visit(number, number === walk.root)
  if (!found.ok) return found
  if (!found.children.every(isIssueNumber)) return unread(NO_HIERARCHY)
  if (number !== walk.root && found.children.length === 0 && found.issue.story) walk.stories.push(found.issue)
  return queued(walk, /** @type {number[]} */ (found.children))
}

/** @param {unknown} number */
const isIssueNumber = (number) => Number.isSafeInteger(number) && /** @type {number} */ (number) > 0

/** Queues the issues not met yet; an epic too wide stops before any of them is read. @param {Walk} walk @param {number[]} children @returns {{ ok: true } | Unread} */
const queued = (walk, children) => {
  for (const child of children) {
    if (walk.known.has(child)) continue
    walk.known.add(child)
    walk.queue.push(child)
  }
  return walk.known.size > LIMIT ? unread(TOO_WIDE) : { ok: true }
}
