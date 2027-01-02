import { pathUnder } from '../config/relative-path.mjs'

/**
 * A story whose architecture brief gives its criteria to several components has its acceptance
 * tests written component by component: one acceptance designer each, one after the other, every
 * turn a visit of the same node. A round starts when the run enters the node; the run leaves the
 * node by its edge once the last component of the round is done.
 *
 * @typedef {{ component: string, feedback: string[] }} Turn
 *   feedback: what sent the round back, for this component.
 * @typedef {{ turns: Turn[], sentBy: 'review' | 'ask' | 'answer' | null, instruction: string | null }} Round
 * @typedef {{ component: string, round: Round, opens: boolean }} CurrentTurn
 *   opens: whether this visit starts the round, which its step.started journals.
 * @typedef {{ outputs: string[], visits: number[] }} TurnsTaken
 *   what a component's turns keep from one to the next: the outputs of its first one, and the
 *   visits of the node that were its own.
 */

/** Whether a component is a React front end, which has no walking skeleton beside other components. @param {{ stack: string }} component */
export const isFront = ({ stack }) => stack === 'react'

/**
 * The components of a story that each get an acceptance designer, in turn order: those a criterion
 * of its brief names, by name or by root, the back ends first; none
 * when a single one does, and the story is then designed whole.
 * @param {{ components: string[], criteria: Array<{ components: string[] }> }} brief
 * @param {readonly { name: string, root: string, stack: string }[]} components the components of the configuration
 * @returns {string[]}
 */
export const componentsToDesign = (brief, components) => {
  const covered = brief.components.filter((cited) => brief.criteria.some((criterion) => criterion.components.includes(cited)))
  const named = [...new Set(covered.flatMap((cited) => components.filter(({ name, root }) => name === cited || root === cited)))]
  return named.length < 2 ? [] : [...named.filter((component) => !isFront(component)), ...named.filter(isFront)].map(({ name }) => name)
}

/**
 * The first turn of a round: every component, or after a review the ones its findings concern,
 * each with its own; null when the story is designed whole.
 * @param {{ components: string[], base: Array<{ component: string | null, root: string }> }} run
 * @param {{ taken: Record<string, TurnsTaken> } | undefined} state the node's
 * @param {{ feedback: string[], sentBy: Round['sentBy'], instruction: string | null }} entry what sent the run there
 * @returns {CurrentTurn | null}
 */
export const firstTurn = (run, state, { feedback, sentBy, instruction }) => {
  if (run.components.length === 0) return null
  const holderOf = sentBy === 'review' ? findingHolder(run, state?.taken ?? {}) : () => null
  const held = feedback.map((line) => ({ line, holder: holderOf(line) }))
  const turns = run.components.map((component) => ({ component, feedback: held.filter(({ holder }) => holder === null || holder === component).map(({ line }) => line) }))
  const concerned = sentBy === 'review' ? turns.filter((turn) => turn.feedback.length > 0) : turns
  return { component: concerned[0].component, round: { turns: concerned, sentBy, instruction }, opens: true }
}

/** The turn that follows one, null after the round's last. @param {CurrentTurn} turn @returns {(CurrentTurn & { feedback: string[] }) | null} */
export const turnAfter = ({ component, round }) => {
  const next = round.turns[round.turns.findIndex((turn) => turn.component === component) + 1]
  return next === undefined ? null : { component: next.component, round, opens: false, feedback: next.feedback }
}

/** Where a review finding holds, as the engine writes it after the lenses that report it: `… at <path>:<line>: …`. */
const FINDING_AT = / at ([^/:][^:]*):\d+(?:-\d+)?: /

/**
 * Tells which component a finding concerns: the one whose plans it cites, or whose root holds the
 * file it cites; null when it cites none of them, or a file several components could own.
 * @param {Parameters<typeof firstTurn>[0]} run @param {Record<string, TurnsTaken>} taken
 * @returns {(line: string) => string | null}
 */
const findingHolder = (run, taken) => (line) => {
  const planned = Object.entries(taken).find(([, { outputs }]) => outputs.some((path) => line.includes(path) || line.includes(path.replace(/test-plan-([^/]*)$/, 'impl-plan-$1'))))
  const path = FINDING_AT.exec(line)?.[1]
  const holder = planned?.[0] ?? (path === undefined ? null : rootHolder(run.base, path))
  return holder !== null && run.components.includes(holder) ? holder : null
}

/** The component with the deepest root over a path, null when none has or two share it. @param {Parameters<typeof firstTurn>[0]['base']} base @param {string} path */
const rootHolder = (base, path) => {
  const over = base.filter(({ component, root }) => component !== null && pathUnder(path, root) !== null)
  const deepest = Math.max(...over.map(({ root }) => root.length))
  const holders = over.filter(({ root }) => root.length === deepest)
  return holders.length === 1 ? holders[0].component : null
}

/**
 * What the turns of a node keep once an attempt starts: the component's first outputs, and its visits.
 * @param {Record<string, TurnsTaken>} taken @param {{ component: string, visit: number, outputs: string[] }} started
 * @returns {Record<string, TurnsTaken>}
 */
export const withTurn = (taken, { component, visit, outputs }) => {
  const before = taken[component] ?? { outputs, visits: [] }
  return { ...taken, [component]: { ...before, visits: [...new Set([...before.visits, visit])] } }
}

/** Which pass of its component a visit is, the first one being 1. @param {TurnsTaken | undefined} taken @param {number} visit */
export const passOfTurn = (taken, visit) => (taken?.visits ?? []).filter((each) => each < visit).length + 1

/** How many passes a node made: its visits, or those of the component that had the most. @param {{ visit: number, taken: Record<string, TurnsTaken> }} state */
export const passesOf = ({ visit, taken }) => {
  const turns = Object.values(taken)
  return turns.length === 0 ? visit : Math.max(...turns.map(({ visits }) => visits.length))
}

/** The path of a component's own output: the story's, its name ending with the component's. @param {string} path @param {string} component */
export const turnOutput = (path, component) => path.replace(/(\.[^./]*)?$/, `-${component}$1`)
