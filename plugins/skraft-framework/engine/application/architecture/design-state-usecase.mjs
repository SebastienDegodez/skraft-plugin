import { normalBody } from '../../domain/architecture/brief.mjs'
import { delivered, inProgress, ofHeld, ofStories, onTheWay, runBranches } from '../../domain/architecture/design-state.mjs'
import { ciForge } from './ci-forge.mjs'
import { heldFor } from './delivery-architecture.mjs'

/**
 * Design state — where the design of an issue stands (#662): delivered, in progress, designed,
 * stale or absent, with what was examined. A conductor asks it before it starts a design or a
 * delivery; nothing is written, launched or moved here. An issue with stories below it answers for
 * its open stories. What cannot be read is no state: the outcome names it and fails the job.
 * @param {any} deps
 */
export const createDesignState = (deps) => Object.freeze({
  /** @param {{ issue: number }} request */
  of: (request) => of(deps, request),
})

const ASKED = 'a design state is asked for one issue, by its number'

/** What the branch of every design run starts with. */
const RUN_BRANCHES = 'design/'

/** @param {string} code @param {string} reason */
const failed = (code, reason) => ({ ok: false, code, reason })

/** @param {import('../../domain/architecture/design-state.mjs').DesignState} state */
const seen = (state) => ({ ok: true, state })

/** @param {unknown} value */
const numbered = (value) => Number.isInteger(value) && Number(value) > 0

/** One reading for every story of the question. @param {() => Promise<any>} read */
const once = (read) => {
  let kept = null
  return () => (kept ??= read())
}

/** One reading per branch for every story of the question. @param {(branch: string) => Promise<any>} read */
const perBranch = (read) => {
  const kept = new Map()
  return (branch) => kept.get(branch) ?? kept.set(branch, read(branch)).get(branch)
}

/** @param {any} deps @param {any} request */
const of = async (deps, request) => {
  if (!numbered(request.issue)) return failed('invalid-request', ASKED)
  const forge = await ciForge(deps)
  if (!forge.ok) return failed(forge.code, forge.reason)
  const read = await forge.architecture.read(request.issue)
  if (!read.ok) return failed('forge-unreadable', read.reason)
  const found = read.issue.state === 'closed' ? seen(delivered(request.issue)) : await open({ ...deps, ...forge }, read.issue)
  return found.ok ? { ok: true, ...found.state } : found
}

/** An open issue answers for its open stories when it has stories, for itself otherwise. @param {any} deps the forge's adapters with the others @param {any} issue */
const open = async (deps, issue) => {
  const below = await deps.architecture.descendants(issue.number)
  if (!below.ok) return failed('forge-unreadable', below.reason)
  const listed = await deps.codeHost.remoteBranches(RUN_BRANCHES)
  if (!listed.ok) return failed('branches-unreadable', listed.reason)
  const scene = sceneOf(deps, listed.branches)
  return below.stories.length === 0 ? story(scene, issue) : stories(scene, issue.number, below.stories)
}

/** What a question reads once: the remote's run branches, the merged base, each run's pull request. @param {any} deps @param {string[]} branches */
const sceneOf = (deps, branches) => ({
  ...deps,
  branches,
  pullRequestOf: perBranch((branch) => deps.codeHost.findPullRequest(branch)),
  architectureRepository: {
    snapshot: once(() => deps.architectureRepository.snapshot({ base: deps.base })),
    unmerged: (/** @type {{ sha: string }} */ request) => deps.architectureRepository.unmerged(request),
  },
})

/** A design on the way, of the story or of a parent, comes before what is merged. @param {any} scene @param {any} issue */
const story = async (scene, issue) => {
  const above = await scene.codeHost.ancestors(issue.number)
  if (!above.ok) return failed('hierarchy-unreadable', above.reason)
  const live = await liveRun(scene, runBranches(scene.branches, [issue.number, ...above.ancestors]))
  if (!live.ok) return live
  return live.run === null ? merged(scene, issue, above.ancestors) : seen(inProgress(issue.number, live.run))
}

/** The first of the run branches whose design is on the way; none when each one is merged. @param {any} scene @param {string[]} branches */
const liveRun = async (scene, branches) => {
  for (const branch of branches) {
    const pull = await scene.pullRequestOf(branch)
    if (!pull.ok) return failed('pull-request-unreadable', pull.reason)
    if (onTheWay(pull.found)) return { ok: true, run: { branch, pull: pull.found } }
  }
  return { ok: true, run: null }
}

/** What the merged base holds for a story, read as a delivery reads it. @param {any} scene @param {any} issue @param {number[]} parents */
const merged = async (scene, issue, parents) => {
  const held = await heldFor(scene, scene.base, { ...issue, bodySha256: await scene.hasher.sha256(normalBody(issue.body)) })
  return 'unreadable' in held ? failed('architecture-unreadable', held.unreadable) : seen(ofHeld(issue.number, held, parents))
}

/** @param {any} scene @param {number} number @param {any[]} below the stories under the issue, closed ones too */
const stories = async (scene, number, below) => {
  const states = []
  for (const one of below.filter(({ state }) => state === 'open')) {
    const found = await story(scene, one)
    if (!found.ok) return found
    states.push(found.state)
  }
  return seen(ofStories(number, states))
}
