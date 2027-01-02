import { cell } from './markdown-safety.mjs'
import { agentModels, modelName } from './agent-models.mjs'
import { forgeWrites, forgeWritesTable } from './forge-writes.mjs'
import { acceptedFindings, acceptedTable } from './accepted-findings.mjs'
import { commitRows, commitsTable, incidentRows, incidentsTable, refusalRows, refusalsTable, waitingLines, waitingOn } from './run-failures.mjs'
import { precheckRows, prechecksTable } from './run-prechecks.mjs'
import { REFRESHED } from '../architecture/refresh.mjs'

/**
 * The run report: time, cost and retries of each step, and every answer a human gave, read from
 * the journal alone. A step started again (a retry, or a new visit the gates, a review or a human
 * sent back) counts one retry, the first start of each component of a step that works one by one none.
 *
 * @typedef {import('../journal/run-state.mjs').RunEvent} RunEvent
 * @typedef {{
 *   step: string, phase: string, visits: number, attempts: number, retries: number,
 *   durationMs: number, costUsd: number | null, outcome: string | null,
 * }} StepReport
 *   outcome: what its last attempt recorded, null while an attempt is open, `refreshed` for a step the
 *   run left open when it took its base branch again.
 * @typedef {{ attempts: number, retries: number, durationMs: number, costUsd: number | null }} ReportTotals
 * @typedef {{ key: string, kind: string, step: string, answer: string, reason: string | null, by: string, model?: string | null, cost?: number | null, costUnit?: string | null }} HumanAnswer
 *   step: the node the question was about; by: how the journal knows a person gave it.
 * @typedef {import('./agent-models.mjs').AgentModel} AgentModel
 * @typedef {import('./forge-writes.mjs').ForgeWrite} ForgeWrite
 * @typedef {{
 *   steps: StepReport[], totals: ReportTotals, answers: HumanAnswer[], accepted: import('./accepted-findings.mjs').AcceptedFinding[], agents: AgentModel[], writes: ForgeWrite[],
 *   prechecks: import('./run-prechecks.mjs').PrecheckRow[],
 *   waiting: import('./run-failures.mjs').Waiting | null, commits: import('./run-failures.mjs').CommitRow[], refusals: import('./run-failures.mjs').RefusalRow[], incidents: import('./run-failures.mjs').IncidentRow[],
 *   startedAt: string | null, elapsedMs: number,
 * }} RunReport
 *   steps: in the order they first started; answers: in the order they were given; accepted: the
 *   findings a human accepted at a review's ceiling, in journal order; writes: each
 *   write on the forge with its outcome, in journal order; agents: what
 *   each agent ran on, in the order it first started; startedAt: the first event's; elapsedMs:
 *   from the first event to the last.
 * @typedef {{ step: string, phase: string, visits: number, attempts: number, durationMs: number, costUsd: number | null, outcome: string | null, open: boolean, turns: Record<string, number> }} Row
 *   turns: how many passes each component had, for a step that works one component at a time
 */

export const RUN_REPORT_FILE = 'run-report.md'

/** @param {RunEvent[]} events the run's journal @returns {RunReport} */
export const runReport = (events) => {
  /** @type {Map<string, Row>} */
  const rows = new Map()
  for (const event of events) ON_EVENT[event.type]?.(rows, event)
  const steps = [...rows.values()].map(stepOf)
  return { steps, totals: totalsOf(steps), answers: answersOf(events), accepted: acceptedFindings(events), agents: agentModels(events), writes: forgeWrites(events), prechecks: precheckRows(events), ...failuresOf(events), startedAt: events[0]?.at ?? null, elapsedMs: elapsedOf(events) }
}

/**
 * What the run tells of its failures and of the question it waits on.
 * @param {RunEvent[]} events @returns {Pick<RunReport, 'waiting' | 'commits' | 'refusals' | 'incidents'>}
 */
const failuresOf = (events) => ({ waiting: waitingOn(events), commits: commitRows(events), refusals: refusalRows(events), incidents: incidentRows(events) })

/** Each answer a human gave, with the question it answers. @param {RunEvent[]} events @returns {HumanAnswer[]} */
const answersOf = (events) => {
  const asked = new Map(events.filter((event) => event.type === 'question.asked').map((event) => [event.key, event]))
  return events.filter((event) => event.type === 'question.answered').map(({ key, answer, reason, by, model, cost, costUnit }) => {
    const { kind, step } = /** @type {RunEvent} */ (asked.get(key))
    return { key, kind, step, answer, reason, by, ...(kind === 'unforeseen' ? { model: model ?? null, cost: cost ?? null, costUnit: costUnit ?? null } : {}) }
  })
}

/** @param {Map<string, Row>} rows @param {RunEvent} event */
const started = (rows, event) => {
  const row = rows.get(event.step) ?? /** @type {Row} */ ({ step: event.step, phase: event.phase, visits: 0, attempts: 0, durationMs: 0, costUsd: null, outcome: null, turns: {} })
  if (event.component !== undefined && event.attempt === 1) row.turns[event.component] = (row.turns[event.component] ?? 0) + 1
  row.visits = event.component === undefined ? event.visit : Math.max(...Object.values(row.turns))
  row.attempts += 1
  row.open = true
  rows.set(event.step, row)
}

/** @param {Map<string, Row>} rows @param {RunEvent} event */
const recorded = (rows, event) => {
  const row = /** @type {Row} */ (rows.get(event.step))
  row.durationMs += event.durationMs ?? 0
  row.costUsd = addCost(row.costUsd, event.cost)
  row.outcome = event.outcome
  row.open = false
}

/** What a step left open shows once its run took the base branch again and started over. */
const REFRESHED_OUTCOME = 'refreshed'

/** A run that starts over leaves no step open: REFRESH ended the one a question held. @param {Map<string, Row>} rows */
const refreshed = (rows) => {
  for (const row of rows.values()) if (row.open) Object.assign(row, { open: false, outcome: REFRESHED_OUTCOME })
}

/** @type {Readonly<Record<string, (rows: Map<string, Row>, event: RunEvent) => void>>} */
const ON_EVENT = Object.freeze({ __proto__: null, 'step.started': started, 'step.recorded': recorded, [REFRESHED]: refreshed })

/** @param {number | null} total @param {unknown} cost @returns {number | null} */
const addCost = (total, cost) => (typeof cost === 'number' ? (total ?? 0) + cost : total)

/** @param {Row} row @returns {StepReport} */
const stepOf = ({ step, phase, visits, attempts, durationMs, costUsd, outcome, open, turns }) => ({
  step, phase, visits, attempts, retries: attempts - Math.max(1, Object.keys(turns).length), durationMs, costUsd, outcome: open ? null : outcome,
})

/** @param {StepReport[]} steps @returns {ReportTotals} */
const totalsOf = (steps) => ({
  attempts: sum(steps.map((step) => step.attempts)),
  retries: sum(steps.map((step) => step.retries)),
  durationMs: sum(steps.map((step) => step.durationMs)),
  costUsd: steps.reduce((/** @type {number | null} */ total, step) => addCost(total, step.costUsd), null),
})

/** @param {number[]} values */
const sum = (values) => values.reduce((total, value) => total + value, 0)

/** @param {RunEvent[]} events */
const elapsedOf = (events) => (events.length === 0 ? 0 : Date.parse(events[events.length - 1].at) - Date.parse(events[0].at))

/**
 * run-report.md: the status line, one row per step, the totals, the question the run waits on, each
 * commit it checked and its verdict, the failures sent back to an agent and the incidents asked of
 * a human, what each agent ran on, the answers humans gave, the findings they accepted, each write
 * on the forge with its outcome, each pre-check an agent ran inside its attempt, when the run
 * started.
 * @param {{ slug: string, status: string, report: RunReport }} report
 */
export const renderRunReport = ({ slug, status, report }) => [
  '<!-- markdownlint-disable-file -->',
  `# Run report — ${slug}`,
  '', status, '',
  ...reportTable(report),
  '',
  ...sectionsOf(report),
  `Started at ${report.startedAt}; ${durationText(report.elapsedMs)} from the first event to the last.`,
  '',
].join('\n')

/** The titled tables under the steps, each only when it has rows, the question the run waits on first. @param {RunReport} report */
const sectionsOf = (report) => [
  ...(report.waiting === null ? [] : ['## Waiting on', '', ...waitingLines(report.waiting), '']),
  ...section('## Commits', report.commits, commitsTable),
  ...section('## Refusals', report.refusals, refusalsTable),
  ...section('## Incidents', report.incidents, incidentsTable),
  ...section('## Agents', report.agents, agentsTable),
  ...section('## Human answers', report.answers.filter(({ kind }) => kind !== 'unforeseen'), answersTable),
  ...section('## Automated judgments', report.answers.filter(({ kind }) => kind === 'unforeseen'), judgmentsTable),
  ...section('## Accepted findings', report.accepted, acceptedTable),
  ...section('## Forge writes', report.writes, forgeWritesTable),
  ...section('## Pre-checks', report.prechecks, prechecksTable),
]

/**
 * A titled table, none for no rows.
 * @template T @param {string} title @param {T[]} rows @param {(rows: T[]) => string[]} table
 */
const section = (title, rows, table) => (rows.length === 0 ? [] : [title, '', ...table(rows), ''])

/**
 * The table of a report: one row per step, then the totals, then what a cost means when one
 * was told; in the language given, English unless a story's description asks another.
 * @param {RunReport} report @param {import('./language.mjs').Language} [language]
 */
export const reportTable = ({ steps, totals }, language = 'en') => [
  TABLE_WORDS[language].header,
  '| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |',
  ...steps.map((step) => `| ${step.step} | ${step.phase} | ${step.visits} | ${step.attempts} | ${step.retries} | ${durationText(step.durationMs)} | ${costText(step.costUsd)} | ${step.outcome ?? TABLE_WORDS[language].running} |`),
  `| Total | | | ${totals.attempts} | ${totals.retries} | ${durationText(totals.durationMs)} | ${costText(totals.costUsd)} | |`,
  ...(totals.costUsd === null ? [] : ['', TABLE_WORDS[language].cost]),
]

/**
 * What each agent ran on: its family and tier, the host that started it, the models that host
 * tries or the one it ran on, the effort; `-` for what the journal does not name.
 * @param {AgentModel[]} agents
 */
const agentsTable = (agents) => [
  '| Step | Agent | Family | Tier | Host | Model | Effort |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...agents.map((row) => `| ${row.step} | ${row.agent} | ${[row.family, row.tier, row.host, modelName(row), row.effort].map(orDash).join(' | ')} |`),
]

/** @param {string | null} value */
const orDash = (value) => value ?? '-'

/**
 * The answers humans gave, one row each; the reason a refusal carries after its answer.
 * @param {HumanAnswer[]} answers
 */
export const answersTable = (answers) => [
  '| Question | Step | Answer | By |',
  '| --- | --- | --- | --- |',
  ...answers.map(({ key, step, answer, reason, by }) => `| ${key} | ${step} | ${cell(reason === null ? answer : `${answer}: ${reason}`)} | ${by} |`),
]

/** Judgment costs remain separate from agent USD totals; nano-AIU is not USD. @param {HumanAnswer[]} answers */
const judgmentsTable = (answers) => [
  '| Question | Step | Action | By | Model | Cost | Unit |',
  '| --- | --- | --- | --- | --- | ---: | --- |',
  ...answers.map(({ key, step, answer, reason, by, model, cost, costUnit }) => `| ${key} | ${step} | ${cell(reason === null ? answer : `${answer}: ${reason}`)} | ${by} | ${cell(model ?? '-')} | ${cost ?? '-'} | ${cell(costUnit ?? '-')} |`),
]

/**
 * Only the Claude Code mod tells a cost in USD: the session's cost after an agent minus before
 * it, which counts whatever else that session did meanwhile.
 */
export const COST_NOTE = 'Costs are approximate (~): each is what the Claude Code session cost while the agent ran, so it includes anything else exchanged in that session meanwhile.'

/** The header, a step still running and the note on costs of the report table, per language. */
const TABLE_WORDS = Object.freeze({
  en: Object.freeze({ header: '| Step | Phase | Visits | Attempts | Retries | Time | Cost | Outcome |', running: 'in progress', cost: COST_NOTE }),
  fr: Object.freeze({
    header: '| Étape | Phase | Visites | Tentatives | Reprises | Durée | Coût | Résultat |',
    running: 'en cours',
    cost: 'Les coûts sont approximatifs (~) : chacun est ce que la session Claude Code a coûté pendant que l\'agent tournait ; il inclut donc tout autre échange de cette session pendant ce temps.',
  }),
})

/** `~$0.42`, approximate (COST_NOTE); `-` when no cost was told. @param {number | null} costUsd */
export const costText = (costUsd) => (costUsd === null ? '-' : `~$${costUsd.toFixed(2)}`)

/** `12 s`, `3 min 05 s`, `1 h 02 min`. @param {number} ms */
export const durationText = (ms) => {
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds} s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} min ${twoDigits(seconds % 60)} s`
  return `${Math.floor(minutes / 60)} h ${twoDigits(minutes % 60)} min`
}

/** @param {number} value */
const twoDigits = (value) => String(value).padStart(2, '0')
