import { field, linkedAdrs } from '../decisions/adr.mjs'
import { branchSlug } from '../pipeline/slug.mjs'
import { briefFolder } from './brief.mjs'

/**
 * A delivery's light design: with no brief merged for its story, a light designer writes one on
 * the delivery's branch before DISTILL, under the plan the engine gives it, and the ADRs it needs.
 * A person reads it when it wrote an ADR, assumed something the story leaves open, or went beyond
 * a light design (lightDesignReasons, each read without a model); the engine settles it otherwise.
 *
 * @typedef {import('./brief.mjs').Brief} Brief
 * @typedef {{ issue: number, forge: string, repository: string, bodySha256: string, brief: string, components: Array<{ name: string, root: string, stack: string }> }} LightPlan
 *   the story's identity as the brief copies it, where the brief goes, and the components it may cite
 * @typedef {{ brief: Brief, text: string, adrs: Array<{ path: string, text: string }> }} LightDesign
 *   text: the brief's whole text; adrs: the ADRs the light design wrote
 */

/** Where the run keeps the plan of its light design, relative to its tracking folder. */
export const LIGHT_DESIGN_FILE = 'plans/light-design.json'

/** Why a light design cannot be checked or read: the delivery wrote no plan of it. */
export const NO_PLAN = `${LIGHT_DESIGN_FILE} is missing: the light design runs after the delivery read the base branch`

/** The answers of the light design review. */
export const APPROVED = 'APPROVED'
export const REVISE = 'REVISE'
export const DESIGN = 'DESIGN'

export const NOTHING_TO_READ = 'The light design wrote no ADR, assumed nothing and stays a light design.'
export const DESIGN_ASKED = 'A person asked for a design of the story before its delivery.'
export const STOPPED_LIGHT = 'A person stopped the delivery at its light design.'

/** What a person's REVISE hands the light designer. @param {string} reason */
export const corrections = (reason) => `A person read the light design and asks for these corrections: ${reason}`

export const LIGHT_LIMITS = Object.freeze({ adrs: 2, criteria: 8, components: 3, contexts: 2, useCases: 6 })

/**
 * The plan of the light design of a story.
 * @param {string} slug the run's slug
 * @param {{ number: number, title: string, forge: string, repository: string, bodySha256: string }} story as the run kept it when it started
 * @param {ReadonlyArray<{ name: string, root: string, stack: string }>} components the components of skraft-config.json
 * @returns {LightPlan}
 */
export const lightPlan = (slug, { number, title, forge, repository, bodySha256 }, components) => ({
  issue: number, forge, repository, bodySha256, brief: `${briefFolder(slug)}/${number}-${branchSlug(title) || 'story'}.md`,
  components: components.map(({ name, root, stack }) => ({ name, root, stack })),
})

/** The story a plan names, as a brief's identity reads it. @param {LightPlan} plan */
export const plannedStory = ({ issue, forge, repository, bodySha256 }) => ({ number: issue, forge, repository, bodySha256 })

const AMENDS_LINE = /\*\*Amends:\*\*\s*\[?ADR-(\d+)/gi
const NEW_MARK = /\(new\)/i

/**
 * What takes a light design beyond one: an ADR that replaces or amends a decision already taken, a
 * bounded context the context map does not hold yet, more ADRs or a bigger story than a light design carries.
 * @param {LightDesign} design @returns {string[]} one sentence each, none when it stays a light design
 */
export const lightDesignReasons = ({ brief, text, adrs }) => [
  ...adrs.flatMap(replacing),
  ...(NEW_MARK.test(sectionOf(text, 'Context')) ? ['the brief names a bounded context the context map does not hold'] : []),
  ...over(adrs.length, LIGHT_LIMITS.adrs, (count) => `it wrote ${count} ADRs`),
  ...over(brief.criteria.length, LIGHT_LIMITS.criteria, (count) => `the story has ${count} acceptance criteria`),
  ...over(brief.components.length, LIGHT_LIMITS.components, (count) => `it changes ${count} components`),
  ...over(itemsOf(sectionOf(text, 'Context')).length, LIGHT_LIMITS.contexts, (count) => `it touches ${count} bounded contexts`),
  ...over(itemsOf(sectionOf(text, 'Use cases')).length, LIGHT_LIMITS.useCases, (count) => `it adds or changes ${count} use cases`),
]

/** The text of a `## <heading>` section of the brief, empty without one. @param {string} text @param {string} heading */
const sectionOf = (text, heading) => new RegExp(`^## ${heading}[^\\n]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(text)?.[1] ?? ''

/** The top-level items of a section's list, each on one line, without its bullet. @param {string} section */
const itemsOf = (section) => section.split('\n').filter((line) => /^[-*] /.test(line)).map((line) => line.slice(2).trim())

/** @param {{ path: string, text: string }} adr */
const replacing = ({ path, text }) => {
  const numbers = [...linkedAdrs(text).map(({ number }) => number), ...[...text.matchAll(AMENDS_LINE)].map((match) => Number(match[1]))]
  return [...new Set(numbers)].map((number) => `${path} replaces or amends ADR-${String(number).padStart(3, '0')}, a decision already taken`)
}

/** @param {number} count @param {number} limit @param {(count: number) => string} sentence */
const over = (count, limit, sentence) => (count > limit ? [`${sentence(count)}, more than ${limit}`] : [])

const NONE = /^none\.?$/i
const ASSUMPTIONS_LENGTH = 1500

/**
 * What the light design assumed where the story leaves a choice open: each item of its brief's
 * `## Assumptions`, numbered, as many whole items as fit, then how many more the brief holds; null
 * when it assumed nothing.
 * @param {string} text the brief's whole text
 */
export const assumptionsOf = (text) => {
  const stated = assumedItems(text)
  if (stated.length === 0) return null
  const shown = fitting(stated.map((item, index) => `(${index + 1}) ${item}`))
  return [...shown, ...(shown.length < stated.length ? [`and ${stated.length - shown.length} more in the brief`] : [])].join('; ')
}

/** Each thing the light design assumed, as its brief's `## Assumptions` lists it; none when it assumed nothing. @param {string} text */
export const assumedItems = (text) => {
  const section = sectionOf(text, 'Assumptions')
  const items = itemsOf(section)
  return items.length > 0 ? items : [section.replace(/\s+/g, ' ').trim()].filter((one) => one !== '' && !NONE.test(one))
}

/** The leading items whose total length fits, at least one. @param {string[]} items */
const fitting = (items) => {
  let length = 0
  return items.filter((item, index) => {
    length += item.length + 2
    return index === 0 || length <= ASSUMPTIONS_LENGTH
  })
}

/**
 * What a person reads of a light design: what it wrote, what it assumed, what takes it beyond a light design.
 * @param {LightPlan} plan @param {LightDesign['adrs']} adrs
 * @param {{ reasons: string[], assumed: string | null, onMerge?: boolean }} doubts onMerge: APPROVED has the ADRs accepted for the merge of the pull request (CI)
 */
export const reviewText = (plan, adrs, { reasons, assumed, onMerge = false }) => [
  `The light design of #${plan.issue} wrote ${plan.brief}${adrsWritten(adrs)}.`,
  ...(assumed === null ? [] : [`Where the story leaves a choice open, it assumed: ${assumed} ${REVISE} with your answer when one is wrong.`]),
  ...(reasons.length === 0 ? [] : [`It goes beyond a light design: ${reasons.join('; ')}; ${DESIGN} is advised.`]),
  `${APPROVED} ${approves(adrs.length, onMerge)} to DISTILL; ${REVISE} sends the light design back with your corrections; `
    + `${DESIGN} pauses the delivery until a design run merges a brief for the story (skraft design --issue ${plan.issue}); STOP ends the delivery.`,
].join(' ')

/** What APPROVED does of the ADRs the light design wrote. @param {number} count @param {boolean} onMerge */
const approves = (count, onMerge) => {
  if (count === 0) return 'goes on'
  return onMerge ? 'has them accepted when the pull request merges and goes on' : 'ratifies them and goes on'
}

/** The ADRs the light design wrote, each with its decision; nothing when it wrote none. @param {LightDesign['adrs']} adrs */
const adrsWritten = (adrs) => {
  if (adrs.length === 0) return ''
  const count = adrs.length === 1 ? 'one ADR' : `${adrs.length} ADRs`
  return ` and ${count} that DISTILL and DELIVER will rely on: ${adrs.map(({ path, text }) => `${path}: ${field(text, 'decision') ?? 'no decision line'}`).join('; ')}`
}
