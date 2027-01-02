import { ADOPTED } from './signature.mjs'
import { instructionOf } from '../decisions/questions.mjs'
import { withPart } from '../pipeline/component-scenarios.mjs'
import { withTurn } from '../pipeline/component-turns.mjs'
/**
 * @typedef {{ type: string, at: string, prev: string | null, [field: string]: any }} RunEvent
 * @typedef {{ repository: string, sha: string, dirty: Array<{ path: string, hash: string | null }> }} Head
 *   the HEAD of one repository when an attempt started, and the files then already changed
 *   (relative to the working copy), with the hash of their content (null: deleted).
 * @typedef {{
 *   visit: number, attempt: number, phase: string, agent: string | null, gates: string[] | null,
 *   question: string | null, outputs: string[], missing: string[], feedback: string[], instruction: string | null,
 *   sentBy: 'review' | 'ask' | 'answer' | null, heads: Head[], component: string | null,
 * }} OpenAttempt
 *   component: the one the attempt works for, null when it works for the whole story.
 *   sentBy: the kind of node whose failures or refusal opened this visit, null otherwise;
 *   instruction: the human's answer to a block that opened this visit, apart from its feedback.
 * @typedef {{
 *   visit: number, attempt: number, outputs: string[], documents: string[], heads: Head[], firstHeads: Head[], gates: string[] | null,
 *   sentBy: 'review' | 'ask' | 'answer' | null,
 *   open: OpenAttempt | null, last: RunEvent | null, previous: RunEvent | null,
 *   round: import('../pipeline/component-turns.mjs').Round | null, taken: Record<string, import('../pipeline/component-turns.mjs').TurnsTaken>,
 * }} NodeState
 *   round, taken: on a node that works component by component, the round it is in and what each
 *   component keeps from one turn to the next; outputs then holds those of every component.
 *   visit: how many times the run entered the node; attempt: within that visit. outputs: the
 *   paths of the node's first dispatch, which every later one reuses. documents: every document of
 *   the tracking folder the node's attempts wrote, outputs included. heads: the first
 *   attempt's of this visit; firstHeads: those of the node's first visit, from which a delivery
 *   reopened after a block lists the commits of the earlier visits' attempts. sentBy: what sent
 *   the run back into this visit, kept for each of its attempts. gates: the gates a step of an earlier engine ran, kept to tell a retired node.
 * @typedef {{ scenario: number, sha: string, subject: string, component: string, files: string[] }} Oracle
 *   the red commit holding a scenario's acceptance test: files relative to the working copy.
 * @typedef {{
 *   list: import('../pipeline/scenarios.mjs').StoryScenario[], exemption: import('../pipeline/scenarios.mjs').Exemption,
 *   groups: import('../pipeline/scenarios.mjs').DeliveryGroup[],
 *   oracles: Record<number, Oracle>, skeleton: Oracle | null, reds: Oracle[], delivered: number,
 *   parts?: Record<string, import('../pipeline/component-scenarios.mjs').Part>,
 * }} Scenarios
 *   the story's scenarios as the last plan the acceptance designer wrote lists them, the groups
 *   its implementation plan delivers them in, the one red holding every scenario's acceptance
 *   test (kept by scenario), the same red as the walking skeleton's (null for a story exempt of
 *   one), every red of acceptance tests any plan recorded (kept past a REVISE: the files no green
 *   changes), and delivered: the last group a delivery pass made pass, 0 while none did.
 *   parts: the plan of each component, for a story designed component by component.
 *   last and previous: this visit's last two step.recorded.
 * @typedef {{
 *   key: string, kind: import('../decisions/questions.mjs').QuestionKind, step: string, visit: number,
 *   text: string, options: string[], refusals: string[], header: string, subjects: string[],
 *   answer: string | null, reason: string | null,
 *   incident?: import('../pipeline/incidents.mjs').Incident, incidents?: import('../pipeline/incidents.mjs').FailureIncident[],
 * }} AskedQuestion
 *   step: the node it is about (an ask node, or the node the machine could not run); subjects:
 *   what it asks about (the ADRs to ratify).
 * @typedef {{
 *   story: { issue?: number | null, title?: string | null } | null,
 *   base: Array<{ component: string | null, root: string, repository: string, ref: string, source: 'flag' | 'component' | 'config' | 'default', sha: string }>,
 *   artifacts: string[],
 *   components: string[],
 *   start: string | null,
 *   closed: string[],
 *   nodes: Record<string, NodeState>,
 *   last: RunEvent | null,
 *   traversals: Record<string, number>,
 *   phaseStarted: Record<string, string>,
 *   finished: RunEvent | null,
 *   stopped: RunEvent | null,
 *   attempts: number,
 *   costUsd: number | null,
 *   questions: Record<string, AskedQuestion>,
 *   question: AskedQuestion | null,
 *   scenarios: Scenarios | null,
 * }} RunState
 *   components: those that each get an acceptance designer, in turn order; none when the story is designed whole;
 *   last: the run's last step.recorded; traversals: how often each edge `from->to` was taken;
 *   phaseStarted: when the first step of each phase started
 *   questions: by key; question: the last one asked whose answer is not
 *   acted on yet (a step recorded after it, or a RETRY, acts on it).
 */

/** @param {string} from @param {string} to */
export const edgeKey = (from, to) => `${from}->${to}`

/**
 * The state of a run, derived from its events: nothing else is stored.
 * @param {RunEvent[]} events a journal Init started: its first event is `run.started`
 * @returns {RunState}
 */
export const deriveRun = ([started, ...events]) => {
  const run = initialRun(started)
  for (const event of events) apply(run, event)
  return run
}

/**
 * The node whose attempt is open, with that attempt; null between steps.
 * @param {RunState} run @returns {{ step: string, open: OpenAttempt } | null}
 */
export const openNode = (run) => {
  const found = Object.entries(run.nodes).find(([, state]) => state.open !== null)
  return found === undefined ? null : { step: found[0], open: /** @type {OpenAttempt} */ (found[1].open) }
}

/** @param {RunEvent} started @returns {RunState} */
const initialRun = (started) => ({
  story: started.story,
  base: started.base,
  artifacts: started.artifacts,
  components: [],
  start: started.start ?? null,
  ...untraversed(),
  ...untimed(),
  ...unfinished(),
})

/** @returns {Pick<RunState, 'closed' | 'nodes' | 'last' | 'traversals'>} */
const untraversed = () => ({
  closed: [],
  nodes: {},
  last: null,
  traversals: {},
})

/** @returns {Pick<RunState, 'phaseStarted'>} */
const untimed = () => ({
  phaseStarted: {},
})

/** @returns {Pick<RunState, 'finished' | 'stopped' | 'attempts' | 'costUsd' | 'questions' | 'question' | 'scenarios'>} */
const unfinished = () => ({
  finished: null,
  stopped: null,
  attempts: 0,
  costUsd: null,
  questions: {},
  question: null,
  scenarios: null,
})

/**
 * A run is stopped only while its last event of the run is run.stopped: an adoption of the
 * journal is no event of the run.
 * @param {RunState} run @param {RunEvent} event
 */
const apply = (run, event) => {
  if (event.type === ADOPTED) return
  run.stopped = event.type === 'run.stopped' ? event : null
  ON_EVENT[event.type]?.(run, event)
}

/** @param {RunState} run @param {RunEvent} event */
const started_ = (run, event) => {
  run.nodes[event.step] = enteredNode(run.nodes[event.step], event)
  run.phaseStarted[event.phase] ??= event.at
  run.finished = null
  run.attempts += 1
}

/** @param {NodeState | undefined} before @param {RunEvent} event @returns {NodeState} */
const enteredNode = (before, event) => {
  const open = openAttempt(event)
  return {
    visit: event.visit,
    attempt: event.attempt,
    ...keptFrom(before, open),
    ...thisVisit(before, open, event),
    ...turnsOf(before, open, event),
    previous: null,
  }
}

/** What a node keeps from its first attempt on. @param {NodeState | undefined} before @param {OpenAttempt} open @returns {Pick<NodeState, 'outputs' | 'documents' | 'firstHeads'>} */
const keptFrom = (before, open) => {
  if (before === undefined) return { outputs: open.outputs, documents: [], firstHeads: open.heads }
  const outputs = open.component === null ? before.outputs : [...new Set([...before.outputs, ...open.outputs])]
  return { outputs, documents: before.documents, firstHeads: before.firstHeads }
}

/** @param {NodeState | undefined} before @param {OpenAttempt} open @param {RunEvent} event @returns {Pick<NodeState, 'round' | 'taken'>} */
const turnsOf = (before, { component, visit, outputs }, event) => {
  const { round, taken } = before ?? { round: null, taken: {} }
  return { round: event.round ?? round, taken: component === null ? taken : withTurn(taken, { component, visit, outputs }) }
}

/** @param {RunEvent} event @returns {OpenAttempt} */
const openAttempt = (event) => ({
  visit: event.visit,
  attempt: event.attempt,
  phase: event.phase,
  ...nodeOf(event),
  outputs: event.outputs ?? [],
  missing: event.missing,
  feedback: event.feedback,
  ...causeOf(event),
  heads: event.heads,
})

/** What opened the attempt's visit: the kind of node, a human's instruction. @param {RunEvent} event */
const causeOf = (event) => ({ instruction: event.instruction ?? null, sentBy: event.sentBy ?? null })

/** What the open node is: its agent, its gates or its question. @param {RunEvent} event */
const nodeOf = (event) => ({ agent: event.agent ?? null, component: event.component ?? null, gates: event.gates ?? null, question: event.question ?? null })

/**
 * A new visit starts from the attempt's heads and feedback; a later attempt keeps the visit's.
 * @param {NodeState | undefined} before @param {OpenAttempt} open
 * @param {RunEvent} event the step.started of the attempt
 * @returns {Pick<NodeState, 'heads' | 'sentBy' | 'gates' | 'open' | 'last'>}
 */
const thisVisit = (before, open, event) => {
  if (before?.visit !== open.visit) return { heads: open.heads, sentBy: open.sentBy, gates: open.gates, open, last: null }
  return { heads: before.heads, sentBy: before.sentBy, gates: open.gates, open, last: before.last }
}

/** @param {RunState} run @param {RunEvent} event */
const recorded = (run, event) => {
  const node = run.nodes[event.step]
  node.previous = node.last
  node.last = event
  node.documents = [...new Set([...node.documents, ...(event.documents ?? [])])]
  addTotals(run, event)
  node.open = null
  run.last = event
  run.traversals[edgeKey(event.step, event.next)] = (run.traversals[edgeKey(event.step, event.next)] ?? 0) + 1
  run.question = null
  run.scenarios = scenariosAfter(run.scenarios, event, run.components)
}

/**
 * The story's scenarios after a step: a plan the acceptance designer wrote starts them over with
 * the red it records, kept by scenario; a green counts its group delivered.
 * @param {Scenarios | null} scenarios @param {RunEvent} event @param {string[]} components @returns {Scenarios | null}
 */
const scenariosAfter = (scenarios, event, components) => {
  const planned = event.scenarios ? replanned(scenarios, event, components) : scenarios
  if (planned === null) return null
  return { ...planned, oracles: withOracles(planned.oracles, event.oracles), reds: withReds(planned.reds, event.oracles), delivered: Math.max(planned.delivered, event.green?.group ?? 0) }
}

/** The story's scenarios as a recorded plan leaves them: started over, or the part of its component replaced. @param {Scenarios | null} scenarios @param {RunEvent} event @param {string[]} components */
const replanned = (scenarios, event, components) => (event.component === undefined ? plannedFrom(event, scenarios?.reds ?? []) : withPart(scenarios, event, components))

/** A plan a step recorded, which starts the story's scenarios over, the reds of earlier plans kept. @param {RunEvent} event @param {Oracle[]} reds @returns {Scenarios} */
const plannedFrom = (event, reds) => ({ list: event.scenarios, exemption: event.exemption, groups: event.groups ?? [], oracles: {}, skeleton: event.skeleton ?? null, reds, delivered: 0 })

/** The reds recorded so far and the one a plan's pass just recorded, each once. @param {Oracle[]} reds @param {Oracle[] | undefined} recorded */
const withReds = (reds, recorded = []) => [...reds, ...recorded.filter(({ sha }) => !reds.some((red) => red.sha === sha)).slice(0, 1)]

/** @param {Record<number, Oracle>} oracles @param {Oracle[] | undefined} recorded */
const withOracles = (oracles, recorded = []) => (recorded.length === 0 ? oracles : { ...oracles, ...Object.fromEntries(recorded.map((oracle) => [oracle.scenario, oracle])) })

/** What a recorded step adds to the run's cost. @param {RunState} run @param {RunEvent} event */
const addTotals = (run, event) => {
  if (typeof event.cost === 'number') run.costUsd = (run.costUsd ?? 0) + event.cost
}

/** @param {RunState} run @param {RunEvent} event */
const asked = (run, event) => {
  const { key, kind, step, visit, text, options, refusals, header, subjects } = event
  run.questions[key] = { key, kind, step, visit, text, options, refusals, header, subjects, answer: null, reason: null }
  if (event.incident) Object.assign(run.questions[key], { incident: event.incident, incidents: event.incidents ?? [] })
  if (event.questions) run.questions[key].questions = event.questions
  if (event.facts) run.questions[key].facts = event.facts
  if (event.block) run.questions[key].block = event.block
  run.question = run.questions[key]
}

/**
 * Who may answer a question: a host's dialog or a button a person pressed in its pane (`host`), a
 * typed `skraft decide` (`decide`), a person confirming in Copilot's dialog (`host-confirmed`), a
 * person confirming at an interactive terminal prompt (`cli-tty`), a reply in a comment from someone the forge
 * says may write to the repository (`pr-comment`, with its `author`). Decide records no other provenance.
 */
export const HUMAN_PROVENANCES = Object.freeze(['host', 'decide', 'host-confirmed', 'cli-tty', 'pr-comment'])

/**
 * An environment question answered RETRY needs nothing more: the open step runs again. An
 * instruction to a blocked question gives the node it runs again a new loop budget: no edge into
 * it counts as taken any more.
 * @param {RunState} run @param {RunEvent} event
 */
const answered = (run, event) => {
  const question = run.questions[event.key]
  question.answer = event.answer
  question.reason = event.reason
  question.author = event.author ?? null
  if (question.kind === 'unforeseen' && event.answer.startsWith('RETRY')) retryIncident(run, question, event)
  if (question.kind === 'environment' && event.answer === 'RETRY') run.question = null
  if (instructionOf(question) !== null) untraverse(run, question.step)
}

/** @param {RunState} run @param {AskedQuestion} question @param {RunEvent} event */
const retryIncident = (run, question, event) => {
  const open = /** @type {OpenAttempt} */ (run.nodes[question.step].open)
  if (event.reason !== null) open.feedback = [...(open.feedback ?? []), event.reason]
  run.question = null
}

/** @param {RunState} run @param {string} step */
const untraverse = (run, step) => {
  for (const key of Object.keys(run.traversals)) if (key.endsWith(edgeKey('', step))) delete run.traversals[key]
}

/** @param {RunState} run @param {RunEvent} event */
const closed = (run, event) => {
  run.closed.push(event.phase)
}

/** @param {RunState} run @param {RunEvent} event */
const finished = (run, event) => {
  run.finished = event
}

/** What a run hands its agents is theirs to read from then on, each file once; a delivery's brief says which components are designed apart. @param {RunState} run @param {RunEvent} event */
const bound = (run, event) => {
  run.artifacts = [...new Set([...run.artifacts, ...event.artifacts])]
  run.components = event.components ?? []
}

/**
 * A pass of a design run accounted for: the next one has its own ceilings, so every edge is as never
 * taken but those leaving the node that ends the passes, whose ceiling bounds the passes themselves.
 * @param {RunState} run @param {RunEvent} event
 */
const passCompleted = (run, event) => {
  for (const key of Object.keys(run.traversals)) if (!key.startsWith(edgeKey(event.step, ''))) delete run.traversals[key]
}

/**
 * A design run that took its base branch again designs again from its first step: no node is the
 * last one, no phase is closed, no edge is taken and no question waits; each node keeps the passes
 * it made, so that the next one is a new pass, and the step of the question answered REFRESH is
 * open no more.
 * @param {RunState} run @param {RunEvent} event
 */
const refreshed = (run, event) => {
  Object.assign(run, untraversed(), { nodes: ended(run.nodes), base: event.base, question: null })
}

/** The nodes with no step left open. @param {RunState['nodes']} nodes @returns {RunState['nodes']} */
const ended = (nodes) => Object.fromEntries(Object.entries(nodes).map(([id, node]) => [id, { ...node, open: null }]))

/** @type {Readonly<Record<string, (run: RunState, event: RunEvent) => void>>} */
const ON_EVENT = Object.freeze({
  __proto__: null,
  'step.started': started_,
  'step.recorded': recorded,
  'phase.closed': closed,
  'question.asked': asked,
  'question.answered': answered,
  'run.finished': finished,
  'architecture.bound': bound,
  'architecture.pass-completed': passCompleted,
  'run.refreshed': refreshed,
})
