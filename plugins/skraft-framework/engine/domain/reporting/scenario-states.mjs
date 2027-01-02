import { runsUnder } from '../pipeline/component-files.mjs'

/**
 * Where each scenario of the story stands while its code is written, the walking skeleton first,
 * from what the run already kept: the red commit the journal recorded, the signed runs of the
 * engineer's attempts, the green commit the engine accepted. Nothing is run, and no agent is asked.
 *
 * `red`: its test is written and its last run did not pass; `green`: its last run passed. A run
 * tells of the scenarios its command names (`S<n>_`, the tag of its criterion, `@AC-<n>`, or the
 * walking skeleton); the whole suite of
 * a component, once it passes, tells of every scenario of that component. A run that fails tells
 * of a scenario only when it names no other: which one failed is not known.
 *
 * @typedef {import('../journal/run-state.mjs').Scenarios} Scenarios
 * @typedef {import('../evidence/run-trace.mjs').RunRecord} RunRecord
 * @typedef {{ run: RunRecord } | { group: number }} Proof
 *   run: a run that ended, in an attempt after the plan; group: the last group an accepted green commit delivered.
 * @typedef {'red' | 'green'} TestState
 * @typedef {{ index: number, title: string, component: string, state: TestState, delivered: boolean }} ScenarioState
 *   delivered: a green commit the engine accepted holds its code, whatever a later run says of its test.
 * @typedef {{
 *   skeleton: { state: TestState | 'exempt', exemption: string | null, delivered: boolean },
 *   list: ScenarioState[], reason: string,
 * }} ScenarioStates
 *   exemption: why the story has no walking skeleton (`library`), null when it has one; reason:
 *   why the runs of an attempt count for nothing, '' when they all read.
 */

/** The walking skeleton among the tests, whose scenarios go by their number. */
const SKELETON = 'skeleton'

/**
 * @param {Scenarios} scenarios @param {Proof[]} proofs in the order they came @param {Array<{ name: string, root: string }>} components
 * @returns {Omit<ScenarioStates, 'reason'>}
 */
export const scenarioStates = (scenarios, proofs, components) => {
  const green = greenTests(scenarios, proofs, components)
  /** @param {number | typeof SKELETON} id @returns {TestState} */
  const stateOf = (id) => (green.has(id) ? 'green' : 'red')
  const delivered = deliveredBy(scenarios, scenarios.delivered)
  return {
    skeleton: scenarios.exemption === 'none'
      ? { state: stateOf(SKELETON), exemption: null, delivered: delivered.includes(SKELETON) }
      : { state: 'exempt', exemption: scenarios.exemption, delivered: false },
    list: scenarios.list.map(({ index, title, component }) => ({ index, title, component, state: stateOf(index), delivered: delivered.includes(index) })),
  }
}

/**
 * The tests whose last proof says they pass.
 * @param {Scenarios} scenarios @param {Proof[]} proofs @param {Array<{ name: string, root: string }>} components
 */
const greenTests = (scenarios, proofs, components) => {
  /** @type {Set<number | string>} */
  const green = new Set()
  for (const proof of proofs) {
    if ('group' in proof) deliveredBy(scenarios, proof.group).forEach((id) => green.add(id))
    else readRun(green, proof.run, { scenarios, components })
  }
  return green
}

/** @param {Set<number | string>} green @param {RunRecord} run @param {{ scenarios: Scenarios, components: Array<{ name: string, root: string }> }} story */
const readRun = (green, run, story) => {
  const named = namedIn(run.command, story.scenarios)
  if (passed(run)) (named ?? suiteOf(run, story)).forEach((id) => green.add(id))
  else if (named?.length === 1) green.delete(named[0])
}

/** @param {RunRecord} run */
const passed = ({ started, exitCode, killed, timedOut }) => started && exitCode === 0 && !killed && !timedOut

/**
 * The tests a command names, each once: `S<n>_` or `test_s<n>_`, not inside a longer word, the
 * scenarios its tag filter keeps, and the walking skeleton; null when it names none and filters on
 * no criterion, so that it may be a whole suite.
 * @param {string} command @param {Scenarios} scenarios @returns {Array<number | string> | null}
 */
const namedIn = (command, scenarios) => {
  const numbers = [...command.matchAll(/(?<![A-Za-z0-9])(?:test_)?S(\d+)_/gi)].map(([, number]) => Number(number))
  const filters = [...command.matchAll(CRITERION)]
  const tagged = filters.filter(([, leftOut]) => leftOut === undefined).flatMap(([, , tag]) => taggedWith(tag, scenarios))
  const named = [...new Set([...numbers, ...tagged, ...(/walking[-_ ]?skeleton/i.test(command) ? [SKELETON] : [])])]
  return named.length > 0 || filters.length > 0 ? named : null
}

/** A criterion's tag in a filter (`@AC-4`, `Category=AC-4`), with what leaves it out (`not @AC-4`, `Category!=AC-4`) when something does. */
const CRITERION = /(\bnot\s+|!=)?(?<![\w@-])@?(ac[-_.:]?\d+)(?![\w-])/gi

/** The scenarios carrying that tag, whatever its case. @param {string} tag without its `@` @param {Scenarios} scenarios */
const taggedWith = (tag, { list }) => list.filter(({ tags }) => tags.some((own) => own.toLowerCase() === `@${tag.toLowerCase()}`)).map(({ index }) => index)

/**
 * The tests of the component whose whole suite the run is; none for any other run.
 * @param {RunRecord} run @param {{ scenarios: Scenarios, components: Array<{ name: string, root: string }> }} story
 */
const suiteOf = ({ gate, cwd }, { scenarios, components }) => {
  if (gate !== 'test') return []
  const names = components.filter((component) => runsUnder(cwd, component, components)).map(({ name }) => name)
  return withSkeleton(scenarios.list.filter(({ component }) => names.includes(component)).map(({ index }) => index))
}

/** The tests of the groups up to the one given. @param {Scenarios} scenarios @param {number} group */
const deliveredBy = ({ groups }, group) => withSkeleton(groups.filter(({ index }) => index <= group).flatMap(({ scenarios }) => scenarios))

/** The walking skeleton goes with S1, the scenario it walks. @param {number[]} indexes @returns {Array<number | string>} */
const withSkeleton = (indexes) => (indexes.includes(1) ? [SKELETON, ...indexes] : indexes)
