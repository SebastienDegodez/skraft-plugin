import { CEILINGS, MODE, PAUSED, READY_BY } from '../config/ci-settings.mjs'
import { READY_LABEL, incompleteReason } from './epic-gate.mjs'
import { latestRunBranch } from './run-branches.mjs'

/**
 * Conductor — what the board asks, compared with where each card stands (#662). The board is the
 * instruction, the remote and the merged base what was done: a card a person moved to Ready is
 * designed, delivered, or left to wait. Nothing here launches or moves anything: a decision says
 * what would be launched, and the summary is what a person reads of a shadow run.
 * - a story is delivered, whatever its design: with none the delivery designs it lightly, with a
 *   stale one the delivery asks before it relies on it; it waits while a design of it or of a
 *   parent, or a delivery of it, is on the way;
 * - an issue with stories below it is designed while one of its open stories has no design or a
 *   stale one; its stories are delivered one by one, each from Ready;
 * - a card's Design field changes that: `full` designs a story before it is delivered, when it has
 *   no design or a stale one; `light` designs no issue with stories, each of them delivered with a
 *   light design; `auto`, or none, keeps the rules above; any other value blocks the card;
 * - a card that would launch waits while an issue it is blocked by is still open;
 * - one delivery at a time in a bounded context, by the contexts of a story's merged brief: a
 *   story waits while a delivery in one of its contexts is on the way, or comes first among the
 *   cards; a story whose brief names no context waits for none;
 * - a launch is held while the conductor is paused, once the day's launches of a design or a
 *   delivery reach their ceiling, or while as many runs as allowed are going; the cards in Ready
 *   take the launches left in the order of their numbers.
 *
 * With `readyBy: labels`, no board is read: the cards are the epics with a ready story, and one
 * whose stories are not all ready waits (see epic-gate).
 *
 * @typedef {import('./design-state.mjs').DesignState} DesignState
 * @typedef {{ workflow: string, input: string }} Launch the workflow a decision would start, and its one input
 * @typedef {'deliver' | 'design' | 'wait' | 'nothing' | 'blocked' | 'held' | 'unread' | 'launched' | 'launch-failed'} Decision
 * @typedef {{
 *   issue: number, state: DesignState['state'] | null, design: string | null,
 *   decision: Decision, reason: string, launch: Launch | null, contexts: string[],
 * }} Card design: what the design state examined; blocked: a person has to act before a launch
 *   would be accepted; held: a guard rail keeps its launch for later; unread: the card's state
 *   could not be read; launched, launch-failed: what acting on its launch did
 * @typedef {{ paused: boolean, dailyLaunches: number, runningRuns: number }} Rails what a project
 *   lets the conductor launch, in its repository variables
 * @typedef {{ today: number, running: number }} Launched the designs and deliveries started today,
 *   and those still going, whoever started them
 * @typedef {'shadow' | 'act'} Mode shadow: say what would be launched; act: launch it
 * @typedef {'board' | 'labels'} ReadyBy what makes an issue ready: a card a person moved, or labels
 */

/** The column a person moves a card to for skraft to take it. */
const READY = 'Ready'

/** What every branch of a delivery run starts with, and the runs of an issue among them. */
export const DELIVERY_BRANCHES = 'deliver/'
const DELIVERY_RUN = /^deliver\/issue-([1-9][0-9]*)(?:-run-([1-9][0-9]*))?$/

/** The workflows each plugin's ci-install writes in a project: what the conductor launches. */
const DESIGN_WORKFLOW = 'skraft-design.yml'
const DELIVERY_WORKFLOW = 'skraft-deliver.yml'
export const LAUNCHED_WORKFLOWS = Object.freeze([DESIGN_WORKFLOW, DELIVERY_WORKFLOW])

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

/** What a card's Design field may say; empty when the card has none. */
const CHOICES = Object.freeze(['', 'auto', 'full', 'light'])

/** @param {string} left @param {number} issue */
const leftBehind = (left, issue) => would('blocked', `a merged design run left ${left} on the remote: delete that branch to design #${issue} again`)

/** A story designed before it is delivered. @param {number} issue @param {string} state absent or stale @param {string[]} branches the remote's design branches */
const designedFirst = (issue, state, branches) => {
  const left = latestRunBranch(branches, issue)
  if (left !== null) return leftBehind(left, issue)
  return would('design', `its Design field is full and ${state === 'stale' ? 'its design is stale' : 'it has no design'}`, { workflow: DESIGN_WORKFLOW, input: `issue=${issue}` })
}

/** @param {DesignState} design @param {{ design: string[], delivery: string[] }} branches @param {string} choice */
const ofStory = ({ issue, state }, branches, choice) => {
  const delivery = deliveryRun(branches.delivery, issue)
  if (delivery !== null) return would('wait', `a delivery run of #${issue} is on ${delivery}`)
  if (state === 'in-progress') return would('wait', ON_THE_WAY)
  if (choice === 'full' && state !== 'designed') return designedFirst(issue, state, branches.design)
  return would('deliver', DELIVERED_ON[state], { workflow: DELIVERY_WORKFLOW, input: `issue=${issue}` })
}

/** Why open stories are designed. @param {number} issue @param {string} state absent or stale */
const toDesign = (issue, state) => (state === 'stale' ? `the design of open stories of #${issue} is stale` : `open stories of #${issue} have no design`)

/**
 * A launch is refused while a run branch of the issue is on the remote, the one a merged run left
 * behind too: a person deletes it first.
 * @param {DesignState} design @param {string[]} branches the remote's design run branches @param {string} choice
 */
const ofStories = ({ issue, state }, branches, choice) => {
  if (state === 'in-progress') return would('wait', ON_THE_WAY)
  if (choice === 'light') return would('nothing', 'its Design field is light: each open story is delivered from Ready, designed lightly')
  if (state === 'designed') return would('nothing', 'its open stories are designed: each one is delivered from Ready')
  const left = latestRunBranch(branches, issue)
  if (left !== null) return leftBehind(left, issue)
  return would('design', toDesign(issue, state), { workflow: DESIGN_WORKFLOW, input: `epic=${issue}` })
}

/** @param {DesignState} design @param {{ design: string[], delivery: string[] }} branches @param {string} choice */
const decisionOf = (design, branches, choice) => {
  if (design.state === 'delivered') return would('nothing', 'nothing is left to do')
  if (!CHOICES.includes(choice)) return would('blocked', 'its Design field is none of auto, full or light')
  return design.stories.length === 0 ? ofStory(design, branches, choice) : ofStories(design, branches.design, choice)
}

/**
 * What the conductor would do of a card in Ready.
 * @param {DesignState} design where its design stands @param {{ design: string[], delivery: string[] }} branches the remote's run branches
 * @param {string} [choice] what the card's Design field says, empty for none
 * @returns {Card}
 */
export const decided = (design, branches, choice = '') => ({ issue: design.issue, state: design.state, design: design.reason, contexts: design.contexts, ...decisionOf(design, branches, choice) })

/** A card whose state could not be read. @param {number} issue @param {string} reason @returns {Card} */
export const unread = (issue, reason) => ({ issue, state: null, design: null, contexts: [], ...would('unread', reason) })

/** An epic that waits for its stories: its design is not read. @param {import('./epic-gate.mjs').Epic} epic @returns {Card} */
export const incomplete = (epic) => ({ issue: epic.issue, state: null, design: null, contexts: [], ...would('wait', incompleteReason(epic)) })

/** @param {Card[]} cards */
export const unreadAmong = (cards) => cards.filter(({ decision }) => decision === 'unread')

const ASKED = Object.freeze(['mode', 'readyBy', 'paused', 'dailyLaunches', 'runningRuns'])
const UNKNOWN_KEYS = 'the conductor reads mode, readyBy, paused, dailyLaunches and runningRuns, nothing else.'
const MODES = new Map([['', 'shadow'], ['shadow', 'shadow'], ['act', 'act']])
const SOURCES = new Map([['', 'board'], ['board', 'board'], ['labels', 'labels']])
const PAUSED_VALUES = new Map([['', false], ['false', false], ['true', true]])
const WHOLE = /^[1-9][0-9]{0,2}$/
const MOST = 100

/** @param {{ variable: string, byDefault: number }} ceiling */
const wholeNumber = ({ variable, byDefault }) => `${variable} is a whole number from 1 to ${MOST}, or empty for ${byDefault}.`

/** A ceiling as a variable gives it: empty for its default; null for no ceiling. @param {unknown} value @param {{ byDefault: number }} ceiling */
const ceilingOf = (value, { byDefault }) => {
  if (value === undefined || value === '') return byDefault
  return typeof value === 'string' && WHOLE.test(value) && Number(value) <= MOST ? Number(value) : null
}

/** @param {Record<string, unknown>} request @param {boolean} paused */
const ceilingsOf = (request, paused) => {
  const dailyLaunches = ceilingOf(request.dailyLaunches, CEILINGS.dailyLaunches)
  if (dailyLaunches === null) return { ok: false, reason: wholeNumber(CEILINGS.dailyLaunches) }
  const runningRuns = ceilingOf(request.runningRuns, CEILINGS.runningRuns)
  if (runningRuns === null) return { ok: false, reason: wholeNumber(CEILINGS.runningRuns) }
  return { ok: true, rails: { paused, dailyLaunches, runningRuns } }
}

/**
 * The guard rails a project set in its repository variables, as the workflow passes them: each
 * one empty, or absent, for its default.
 * @param {Record<string, unknown>} request @returns {{ ok: true, rails: Rails } | { ok: false, reason: string }}
 */
export const railsOf = (request) => {
  if (Object.keys(request).some((key) => !ASKED.includes(key))) return { ok: false, reason: UNKNOWN_KEYS }
  const paused = request.paused === undefined ? false : PAUSED_VALUES.get(/** @type {string} */ (request.paused))
  if (paused === undefined) return { ok: false, reason: `${PAUSED} is true, false or empty.` }
  return ceilingsOf(request, paused)
}

/**
 * What a project asks of the conductor in its repository variables: its mode, shadow by default,
 * what makes an issue ready, a board by default, and its guard rails.
 * @param {Record<string, unknown>} request @returns {{ ok: true, mode: Mode, readyBy: ReadyBy, rails: Rails } | { ok: false, reason: string }}
 */
export const askedOf = (request) => {
  const mode = request.mode === undefined ? 'shadow' : MODES.get(/** @type {string} */ (request.mode))
  if (mode === undefined) return { ok: false, reason: `${MODE} is shadow, act or empty.` }
  const readyBy = request.readyBy === undefined ? 'board' : SOURCES.get(/** @type {string} */ (request.readyBy))
  if (readyBy === undefined) return { ok: false, reason: `${READY_BY} is board, labels or empty.` }
  const rails = railsOf(request)
  return rails.ok ? { ...rails, mode: /** @type {Mode} */ (mode), readyBy: /** @type {ReadyBy} */ (readyBy) } : rails
}

const DAY_MS = 86_400_000

/**
 * The day a survey runs, UTC, and the day before: the runs read start on it, so that a run still
 * going, which started hours before at most, is among them.
 * @param {Date} now
 */
export const daysOf = (now) => ({ today: now.toISOString().slice(0, 10), since: new Date(now.getTime() - DAY_MS).toISOString().slice(0, 10) })

/** @param {Array<{ created: string, running: boolean }>} runs since the day before @param {string} today @returns {Launched} */
export const launchedOf = (runs, today) => ({ today: runs.filter(({ created }) => created.startsWith(today)).length, running: runs.filter(({ running }) => running).length })

/** The title the design's and the delivery's workflows give a run they were launched with: `skraft-deliver issue #42`. */
const RUN_TITLE = /^skraft-(?:design|deliver) (?:epic|issue) #([1-9][0-9]*)$/

/**
 * The title of the run still going of each issue, as the workflows title them; a title they do
 * not give names no issue (NaN, which no card has).
 * @param {Array<{ running: boolean, title: string }>} runs @returns {Map<number, string>}
 */
export const goingOf = (runs) => new Map(runs
  .filter(({ running }) => running)
  .map(({ title }) => /** @type {[number, string]} */ ([Number(RUN_TITLE.exec(title)?.[1]), title])))

/**
 * A card that would launch waits while a run of its issue is queued or going: the run's branch is
 * not on the remote yet.
 * @param {Card[]} cards @param {Map<number, string>} going @returns {Card[]}
 */
export const waitingOn = (cards, going) => cards.map((card) => (card.launch !== null && going.has(card.issue)
  ? { ...card, ...would('wait', `a run of #${card.issue} is queued or going: ${going.get(card.issue)}`) }
  : card))

/**
 * A card that would launch waits while an issue it is blocked by is still open.
 * @param {Card[]} cards @param {Map<number, number[]>} blockers the issues still open each card is blocked by @returns {Card[]}
 */
export const unblocked = (cards, blockers) => cards.map((card) => {
  const open = [...(blockers.get(card.issue) ?? [])].sort((one, other) => one - other)
  return card.launch === null || open.length === 0 ? card : { ...card, ...would('wait', `it is blocked by ${open.map((issue) => `#${issue}`).join(', ')}, still open`) }
})

/** The issues a delivery run is on the way for, by its branches on the remote. @param {string[]} branches the remote's delivery branches */
export const deliveriesOn = (branches) => branches.map((branch) => DELIVERY_RUN.exec(branch)).filter((run) => run !== null).map((run) => Number(/** @type {RegExpExecArray} */ (run)[1]))

/** The issues a delivery still queued or going was launched for, by its title. @param {Map<number, string>} going */
export const deliveriesGoing = (going) => [...going].filter(([, title]) => title.startsWith(`${DELIVERY_WORKFLOW.replace('.yml', '')} `)).map(([issue]) => issue)

/**
 * The delivery a card is held by, among those on the way and the cards before it; null when its
 * contexts are free.
 * @param {Card} card @param {Map<string, { issue: number, first: boolean }>} taken
 */
const heldIn = (card, taken) => {
  const context = card.contexts.find((name) => taken.has(name))
  if (context === undefined) return null
  const { issue, first } = /** @type {{ issue: number, first: boolean }} */ (taken.get(context))
  return `a delivery of #${issue} ${first ? 'comes first' : 'is on the way'} in ${context}`
}

/**
 * One delivery at a time in a bounded context: a card that would deliver a story waits while one
 * of its contexts is taken, by a delivery on the way or by a card before it, which takes its own.
 * @param {Card[]} cards in the order of their numbers @param {Map<string, number>} busy each context a delivery on the way holds, and its issue
 * @returns {Card[]}
 */
export const oneByContext = (cards, busy) => {
  const taken = new Map([...busy].map(([context, issue]) => [context, { issue, first: false }]))
  return cards.map((card) => {
    if (card.launch?.workflow !== DELIVERY_WORKFLOW) return card
    const held = heldIn(card, taken)
    if (held !== null) return { ...card, ...would('wait', held) }
    for (const context of card.contexts) taken.set(context, { issue: card.issue, first: true })
    return card
  })
}

/** @param {Card} card @returns {Card} */
export const launchedCard = (card) => ({ ...card, decision: 'launched' })

/** @param {Card} card @param {string} reason @returns {Card} */
export const failedLaunch = (card, reason) => ({ ...card, decision: 'launch-failed', reason })

/** @param {Card[]} cards */
export const failedLaunches = (cards) => cards.filter(({ decision }) => decision === 'launch-failed')

/** How many launches are left. @param {Rails} rails @param {Launched} launched */
const roomOf = ({ paused, dailyLaunches, runningRuns }, launched) => (paused ? 0 : Math.max(0, Math.min(dailyLaunches - launched.today, runningRuns - launched.running)))

/** The rail that holds a launch: the pause, else the ceiling with the fewest launches left. @param {Rails} rails @param {Launched} launched */
const heldBy = (rails, launched) => {
  if (rails.paused) return `the conductor is paused (${PAUSED})`
  if (rails.dailyLaunches - launched.today <= rails.runningRuns - launched.running) return `${rails.dailyLaunches} launches a day at most (${CEILINGS.dailyLaunches.variable})`
  return `${rails.runningRuns} runs at once at most (${CEILINGS.runningRuns.variable})`
}

/** @param {Card} card @param {string} why @returns {Card} */
const held = (card, why) => ({ ...card, decision: 'held', reason: `${card.reason}; held: ${why}`, launch: null })

/**
 * The cards once the guard rails are applied: those that would launch take the launches left, in
 * their order, and the others are held.
 * @param {Card[]} cards in the order of their numbers @param {Rails} rails @param {Launched} launched @returns {Card[]}
 */
export const railed = (cards, rails, launched) => {
  const launching = cards.filter(({ launch }) => launch !== null).slice(0, roomOf(rails, launched))
  const why = heldBy(rails, launched)
  return cards.map((card) => (card.launch === null || launching.includes(card) ? card : held(card, why)))
}

const CELLS = Object.freeze({ 'unread': 'nothing', 'launch-failed': 'launch failed' })

/** @param {Card} card */
const wouldCell = ({ decision, launch }) => {
  if (launch !== null && decision !== 'launch-failed') return `\`gh workflow run ${launch.workflow} -f ${launch.input}\``
  return CELLS[/** @type {keyof typeof CELLS} */ (decision)] ?? decision
}

/** @param {Card} card */
const rowOf = (card) => `| #${card.issue} | ${card.state === null ? 'not read' : `${card.state}: ${card.design}`} | ${wouldCell(card)} | ${card.reason} |`

/** How a summary opens, by mode. */
const HEADS = Object.freeze({
  shadow: Object.freeze({ title: '## skraft conductor (shadow)', column: 'Would' }),
  act: Object.freeze({ title: '## skraft conductor', column: 'Did' }),
})

const SHADOWED = 'Nothing was launched or moved: this is what the conductor would do.'

/** What each source of the cards calls them, for a person. */
export const NAMED = Object.freeze({ board: 'cards in Ready', labels: 'epics with a ready story' })
const ASKING = Object.freeze({ board: NAMED.board, labels: 'epics whose stories are all ready' })

/** @param {{ mode: Mode, readyBy: ReadyBy }} asked */
const saidOf = ({ mode, readyBy }) => (mode === 'act' ? `What the ${ASKING[readyBy]} asked was launched; nothing was moved.` : SHADOWED)

/** @param {Card[]} cards @param {Mode} mode */
const tableOf = (cards, mode) => (cards.length === 0 ? [] : ['', `| Card | Design | ${HEADS[mode].column} | Why |`, '| --- | --- | --- | --- |', ...cards.map(rowOf)])

/** What a person reads of a survey that could not be made. @param {string} reason @param {Mode} [mode] */
export const refusalSummary = (reason, mode = 'shadow') => [HEADS[mode].title, '', `Nothing was surveyed: ${reason}`, ''].join('\n')

/**
 * @typedef {{ issues: number, onBoard: number, ready: number } | { issues: number, epics: number, complete: number }} Examined
 *   what a survey looked at, on the boards or by the labels
 */

/** @param {number} count */
const openIssues = (count) => `${count} open issue${count === 1 ? '' : 's'}`

/** @param {Examined} examined */
const examinedLine = (examined) => ('epics' in examined
  ? `Examined: ${openIssues(examined.issues)}, ${examined.epics} epic${examined.epics === 1 ? '' : 's'} with a story labelled ${READY_LABEL}, ${examined.complete} complete.`
  : `Examined: ${openIssues(examined.issues)}, ${examined.onBoard} on a board, ${examined.ready} in Ready.`)

/** @param {Rails} rails @param {Launched} launched */
const railsLines = (rails, launched) => [
  `Launches: ${launched.today} today, ${rails.dailyLaunches} at most a day; ${launched.running} running, ${rails.runningRuns} at most at once.`,
  ...(rails.paused ? [`Paused: nothing would be launched (${PAUSED}).`] : []),
]

/**
 * What a person reads of a survey, in Markdown: what was examined and the guard rails, then each
 * card and what was, or would be, launched of it.
 * @param {Examined} examined @param {Card[]} cards
 * @param {{ mode: Mode, readyBy: ReadyBy, rails: Rails }} asked @param {Launched} launched
 */
export const summaryOf = (examined, cards, { mode, readyBy, rails }, launched) => [
  HEADS[mode].title,
  '',
  saidOf({ mode, readyBy }),
  '',
  examinedLine(examined),
  ...railsLines(rails, launched),
  ...tableOf(cards, mode),
  '',
].join('\n')
