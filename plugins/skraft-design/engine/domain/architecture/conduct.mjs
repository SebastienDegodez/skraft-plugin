import { PLUGIN_SOURCE, setting } from './ci-settings.mjs'
import { latestRunBranch } from './reply-route.mjs'

/**
 * Conductor — what the board asks, compared with where each card stands (#662). The board is the
 * instruction, the remote and the merged base what was done: a card a person moved to Ready is
 * designed, delivered, or left to wait. Nothing here launches or moves anything: a decision says
 * what would be launched, and the summary is what a person reads of a shadow run.
 * - a story is delivered, whatever its design: with none the delivery designs it lightly, with a
 *   stale one the delivery asks before it relies on it; it waits while a design of it or of a
 *   parent, or a delivery of it, is on the way;
 * - an issue with stories below it is designed while one of its open stories has no design or a
 *   stale one; its stories are delivered one by one, each from Ready.
 *
 * @typedef {import('./design-state.mjs').DesignState} DesignState
 * @typedef {{ workflow: string, input: string }} Launch the workflow a decision would start, and its one input
 * @typedef {'deliver' | 'design' | 'wait' | 'nothing' | 'blocked' | 'unread'} Decision
 * @typedef {{
 *   issue: number, state: DesignState['state'] | null, design: string | null,
 *   decision: Decision, reason: string, launch: Launch | null,
 * }} Card design: what the design state examined; blocked: a person has to act before a launch
 *   would be accepted; unread: the card's state could not be read
 */

const CONDUCTOR_WORKFLOW = 'skraft-conductor.yml'

/** The conductor's own workflow, shipped beside the design's: where a project holds it, the command that writes it, what it reads. */
export const CONDUCTOR = Object.freeze({
  workflow: CONDUCTOR_WORKFLOW,
  file: `.github/workflows/${CONDUCTOR_WORKFLOW}`,
  command: 'ci-conduct-install',
  secrets: Object.freeze([
    setting('SKRAFT_BOARD_TOKEN', true, 'a token that reads the boards (projects) the issues are cards of, and the repository\'s issues and pull requests: the workflow\'s own token reads no board'),
  ]),
  variables: Object.freeze([
    setting('SKRAFT_CONDUCTOR_SCHEDULE', false, 'true for the survey to run on its schedule, every 15 minutes; by default it runs only when started by hand'),
    ...PLUGIN_SOURCE,
  ]),
})

/** The column a person moves a card to for skraft to take it. */
const READY = 'Ready'

/** What every branch of a delivery run starts with, and the runs of an issue among them. */
export const DELIVERY_BRANCHES = 'deliver/'
const DELIVERY_RUN = /^deliver\/issue-([1-9][0-9]*)(?:-run-([1-9][0-9]*))?$/

/** The workflows each plugin's ci-install writes in a project. */
const DESIGN_WORKFLOW = 'skraft-design.yml'
const DELIVERY_WORKFLOW = 'skraft-deliver.yml'

const ON_THE_WAY = 'its design is on the way'
const DELIVERED_ON = Object.freeze({
  designed: 'its design is merged',
  absent: 'it has no design: the delivery designs it lightly',
  stale: 'its design is stale: the delivery asks before it relies on it',
})

/**
 * The issues in Ready on a board, in the order of their numbers.
 * @param {Array<{ issue: number, statuses: string[] }>} cards each open issue with its column on every board it is on
 * @returns {number[]}
 */
export const readyCards = (cards) => cards
  .filter(({ statuses }) => statuses.includes(READY))
  .map(({ issue }) => issue)
  .sort((one, other) => one - other)

/**
 * What a survey looked at: a token that does not see a board reads every issue on none.
 * @param {Array<{ issue: number, statuses: string[] }>} cards @param {number} ready the cards surveyed
 */
export const examinedOf = (cards, ready) => ({ issues: cards.length, onBoard: cards.filter(({ statuses }) => statuses.length > 0).length, ready })

/** @param {Decision} decision @param {string} reason @param {Launch | null} [launch] */
const would = (decision, reason, launch = null) => ({ decision, reason, launch })

/** The latest delivery run of an issue among the remote's branches; null when none is. @param {string[]} branches @param {number} issue */
const deliveryRun = (branches, issue) => branches
  .map((branch) => DELIVERY_RUN.exec(branch))
  .filter((run) => run !== null && Number(run[1]) === issue)
  .sort((one, other) => Number(one?.[2] ?? 1) - Number(other?.[2] ?? 1))
  .at(-1)?.[0] ?? null

/** @param {DesignState} design @param {string[]} branches the remote's delivery branches */
const ofStory = ({ issue, state }, branches) => {
  const delivery = deliveryRun(branches, issue)
  if (delivery !== null) return would('wait', `a delivery run of #${issue} is on ${delivery}`)
  if (state === 'in-progress') return would('wait', ON_THE_WAY)
  return would('deliver', DELIVERED_ON[state], { workflow: DELIVERY_WORKFLOW, input: `issue=${issue}` })
}

/** Why open stories are designed. @param {number} issue @param {string} state absent or stale */
const toDesign = (issue, state) => (state === 'stale' ? `the design of open stories of #${issue} is stale` : `open stories of #${issue} have no design`)

/**
 * A launch is refused while a run branch of the issue is on the remote, the one a merged run left
 * behind too: a person deletes it first.
 * @param {DesignState} design @param {string[]} branches the remote's design run branches
 */
const ofStories = ({ issue, state }, branches) => {
  if (state === 'in-progress') return would('wait', ON_THE_WAY)
  if (state === 'designed') return would('nothing', 'its open stories are designed: each one is delivered from Ready')
  const left = latestRunBranch(branches, issue)
  if (left !== null) return would('blocked', `a merged design run left ${left} on the remote: delete that branch to design #${issue} again`)
  return would('design', toDesign(issue, state), { workflow: DESIGN_WORKFLOW, input: `epic=${issue}` })
}

/** @param {DesignState} design @param {{ design: string[], delivery: string[] }} branches */
const decisionOf = (design, branches) => {
  if (design.state === 'delivered') return would('nothing', 'nothing is left to do')
  return design.stories.length === 0 ? ofStory(design, branches.delivery) : ofStories(design, branches.design)
}

/**
 * What the conductor would do of a card in Ready.
 * @param {DesignState} design where its design stands @param {{ design: string[], delivery: string[] }} branches the remote's run branches
 * @returns {Card}
 */
export const decided = (design, branches) => ({ issue: design.issue, state: design.state, design: design.reason, ...decisionOf(design, branches) })

/** A card whose state could not be read. @param {number} issue @param {string} reason @returns {Card} */
export const unread = (issue, reason) => ({ issue, state: null, design: null, ...would('unread', reason) })

/** @param {Card[]} cards */
export const unreadAmong = (cards) => cards.filter(({ decision }) => decision === 'unread')

/** @param {Card} card */
const wouldCell = ({ decision, launch }) => {
  if (launch !== null) return `\`gh workflow run ${launch.workflow} -f ${launch.input}\``
  return decision === 'unread' ? 'nothing' : decision
}

/** @param {Card} card */
const rowOf = (card) => `| #${card.issue} | ${card.state === null ? 'not read' : `${card.state}: ${card.design}`} | ${wouldCell(card)} | ${card.reason} |`

/** @param {Card[]} cards */
const tableOf = (cards) => (cards.length === 0 ? [] : ['', '| Card | Design | Would | Why |', '| --- | --- | --- | --- |', ...cards.map(rowOf)])

const TITLE = '## skraft conductor (shadow)'

/** What a person reads of a survey that could not be made. @param {string} reason */
export const refusalSummary = (reason) => [TITLE, '', `Nothing was surveyed: ${reason}`, ''].join('\n')

/** @param {number} count */
const openIssues = (count) => `${count} open issue${count === 1 ? '' : 's'}`

/**
 * What a person reads of a shadow run, in Markdown: what was examined, then each card in Ready.
 * @param {{ issues: number, onBoard: number, ready: number }} examined @param {Card[]} cards
 */
export const summaryOf = (examined, cards) => [
  TITLE,
  '',
  'Nothing was launched or moved: this is what the conductor would do.',
  '',
  `Examined: ${openIssues(examined.issues)}, ${examined.onBoard} on a board, ${examined.ready} in Ready.`,
  ...tableOf(cards),
  '',
].join('\n')
