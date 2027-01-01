/**
 * The scenarios of a story designed component by component: each component's plan is a part, and
 * the story is its parts together, whose scenarios share one numbering.
 *
 * @typedef {import('../journal/run-state.mjs').Scenarios} Scenarios
 * @typedef {import('../journal/run-state.mjs').RunEvent} RunEvent
 * @typedef {Pick<Scenarios, 'list' | 'groups' | 'exemption' | 'skeleton' | 'oracles'>} Part
 * @typedef {{
 *   component: string, first: number, next: number, taken: number[], again: boolean,
 *   skeleton: { component: string, exemption: string } | null,
 * }} Numbering
 *   first: its first scenario; next: the first number no scenario of the story has; taken: the
 *   numbers of the other components; again: whether it listed scenarios before; skeleton: the
 *   component that holds the story's walking skeleton, with the exemption its plan declares, null
 *   when this one does.
 */

/**
 * The story's scenarios once a component recorded its plan, its earlier plan replaced. The
 * component whose turn comes first holds the walking skeleton, or the story's exemption of one.
 * @param {Scenarios | null} scenarios @param {RunEvent} event @param {string[]} order the components, in turn order
 * @returns {Scenarios}
 */
export const withPart = (scenarios, event, order) => {
  const { scenarios: list, groups, exemption, skeleton = null, oracles } = event
  const parts = { ...scenarios?.parts, [event.component]: { list, groups, exemption, skeleton, oracles: Object.fromEntries(oracles.map((/** @type {{ scenario: number }} */ oracle) => [oracle.scenario, oracle])) } }
  return { ...joined(order.flatMap((name) => (parts[name] === undefined ? [] : [parts[name]]))), parts, reds: scenarios?.reds ?? [], delivered: 0 }
}

/** @param {Part[]} parts at least one @returns {Part} */
const joined = (parts) => ({
  list: parts.flatMap(({ list }) => list).sort((a, b) => a.index - b.index),
  groups: parts.flatMap(({ groups }) => groups).map(({ scenarios }, at) => ({ index: at + 1, scenarios })),
  exemption: parts[0].exemption,
  skeleton: parts[0].skeleton,
  oracles: Object.assign({}, ...parts.map(({ oracles }) => oracles)),
})

/**
 * How a component numbers its scenarios, among those the story has.
 * @param {Scenarios} scenarios @param {string} component @param {string[]} order the components, in turn order
 * @returns {Numbering}
 */
export const numberingOf = ({ list, exemption }, component, order) => {
  const [own, others] = [true, false].map((same) => list.filter((scenario) => (scenario.component === component) === same).map(({ index }) => index))
  const next = Math.max(0, ...own, ...others) + 1
  return { component, first: own[0] ?? next, next, taken: others, again: own.length > 0, skeleton: order[0] === component ? null : { component: order[0], exemption } }
}

/**
 * The rows of a component's plan the story cannot take: one that is no number, one another
 * component has, one out of order.
 * @param {string} path @param {number[]} numbers @param {Pick<Numbering, 'next' | 'taken'>} numbering
 */
export const numberingFailures = (path, numbers, { next, taken }) => numbers.flatMap((number, at) => {
  if (number === 0) return [`${path}: row ${at + 1} has no scenario number (S${next})`]
  if (taken.includes(number)) return [`${path}: S${number} is a scenario of another component; number yours from S${next}`]
  return at > 0 && number <= numbers[at - 1] ? [`${path}: S${number} comes after S${numbers[at - 1]}; number your scenarios in the order DELIVER builds them`] : []
})
