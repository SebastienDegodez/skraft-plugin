import { createInit } from '../../application/pipeline/init-usecase.mjs'
import { createDeliveryRun } from '../../application/architecture/delivery-run-usecase.mjs'
import { createDesignRun } from '../../application/architecture/design-run-usecase.mjs'
import { createQuestionComments } from '../../application/publish/question-comments-usecase.mjs'
import { createObserve } from '../../application/pipeline/observe-usecase.mjs'
import { createDecide } from '../../application/decisions/decide-usecase.mjs'
import { createCommentAnswer } from '../../application/decisions/comment-answer-usecase.mjs'
import { createCiCheck } from '../../application/publish/ci-check-usecase.mjs'
import { createCiScope } from '../../application/publish/ci-scope-usecase.mjs'
import { createCiKeep } from '../../application/publish/ci-keep-usecase.mjs'
import { createCiRestore } from '../../application/publish/ci-restore-usecase.mjs'
import { createCiLaunch } from '../../application/publish/ci-launch-usecase.mjs'
import { createCiConsent } from '../../application/config/ci-consent-usecase.mjs'
import { createCiInstall } from '../../application/config/ci-install-usecase.mjs'
import { createWeakenedScenarios } from '../../application/review/weakened-scenarios-usecase.mjs'
import { createKeptMessages } from '../../application/review/kept-messages-usecase.mjs'
import { createPullRequestTests } from '../../application/review/pull-request-tests-usecase.mjs'
import { createConductor } from '../../application/architecture/conduct-usecase.mjs'
import { createDesignState } from '../../application/architecture/design-state-usecase.mjs'
import { createConfigureComponents } from '../../application/config/configure-components-usecase.mjs'
import { createPrecheck } from '../../application/pipeline/precheck-usecase.mjs'
import { createDoctor } from '../../application/diagnostics/doctor-usecase.mjs'
import { createWorkflowCommands } from '../../application/workflow/workflow-commands-usecase.mjs'
import { createDraftPublication } from '../../application/publish/draft-publication-usecase.mjs'
import { createPublish } from '../../application/publish/publish-usecase.mjs'
import { createAdoptJournal } from '../../application/journal/adopt-usecase.mjs'
import { createMigrate } from '../../application/migration/migrate-usecase.mjs'
import { answersTable, costText, reportTable } from '../../domain/reporting/run-report.mjs'
import { prechecksTable } from '../../domain/reporting/run-prechecks.mjs'
import { decideUsage } from '../../domain/decisions/questions.mjs'
import { createAgentLoop } from './agent-loop.mjs'
import { reviewThroughLoop } from './review-loop.mjs'
import { serveMcp } from './mcp-server.mjs'

/**
 * @typedef {{ out: (line: string) => void, err: (line: string) => void }} Console
 * @typedef {Parameters<typeof createInit>[0] & Parameters<typeof createDoctor>[0] & Parameters<typeof createConfigureComponents>[0] & Parameters<typeof createWorkflowCommands>[0] & import('./agent-loop.mjs').LoopAdapters & Parameters<typeof createPublish>[0] & Parameters<typeof createAdoptJournal>[0]} CliAdapters
 * @typedef {{
 *   pluginVersion: () => string, workingCopyName: () => string, adapters: (agentHost?: import('../../domain/config/model-assignment.mjs').Host) => CliAdapters, command: () => string,
 *   confirm: (question: string) => Promise<boolean | null>, then?: import('./agent-loop.mjs').LoopThen,
 *   readFile?: (path: string) => Promise<string | null>,
 *   testLog?: { write: (text: string) => void },
 *   loop?: Pick<import('./agent-loop.mjs').LoopDeps, 'host' | 'only'>,
 * } & Partial<import('./mcp-server.mjs').McpServices>} CliServices
 *   adapters: for the host whose agents the run starts, none to check for both; command: how an
 *   agent runs this command line, `node "<absolute path of skraft.mjs>"`; confirm: the person's
 *   yes to a question asked at the terminal, null when no one can type there; then: what a loop
 *   step names to run next, the command lines of `command` when absent; loop: the host that
 *   conducts the agent loop and the one kind of run it conducts there, Copilot and any run when absent;
 *   readFile: a file a CI workflow saved for a command (a reply's comment), null when it cannot be read.
 *   testLog: where `ci tests` writes the output of the test commands as it comes (stderr).
 * @typedef {(args: string[], services: CliServices, console: Console) => Promise<number> | number} Command
 * @typedef {ReturnType<typeof createWorkflowCommands>} WorkflowCommands
 * @typedef {(commands: WorkflowCommands, request: { json: boolean, services: CliServices }, console: Console) => Promise<number>} WorkflowAction
 */

/**
 * Every command, its handler and its usage lines, in one table: the dispatch, the usage the engine
 * prints and `skraft commands --json` (read by the `skraft` command of @skraft/cli for its help
 * and completion) all come from it, so they cannot drift apart.
 * @typedef {{ synopsis?: string, summary?: string }} UsageLine
 * @typedef {(args: string[], services: CliServices, console: Console) => number | Promise<number>} Handler
 */

const SUMMARY_COLUMN = 73

/**
 * @param {string[]} args command-line arguments after the script path
 * @param {CliServices} services
 * @param {Console} console
 * @returns {Promise<number>} exit code
 */
export const runCli = async ([command, ...rest], services, console) => (COMMANDS.get(command) ?? unknown)(rest, services, console)

/**
 * Options as `--name value` pairs and `--flag`s; undefined when one is unknown or repeated
 * without being listed as repeatable.
 * @param {string[]} args
 * @param {{ values?: string[], flags?: string[], repeated?: string[] }} spec
 * @returns {Record<string, string | string[] | true> | undefined}
 */
// Stryker disable next-line ArrayDeclaration: a default lists no option; a name it would hold matches no argument a caller passes
const optionsOf = (args, { values = [], flags = [], repeated = [] }) => {
  /** @type {Record<string, string | string[] | true>} */
  const options = {}
  for (let index = 0; index < args.length; ) {
    const name = args[index]
    if (name in options && !repeated.includes(name)) return undefined
    const option = readOption(args, index, { values, flags, repeated })
    if (option === undefined) return undefined
    options[name] = collected(options[name], option.value, repeated.includes(name))
    index += option.width
  }
  return options
}

/**
 * The option at `index`: true for a flag, else the next argument unless it is missing or an
 * option itself; `width` is how many arguments it takes. Undefined when it is unknown or lacks
 * its value.
 * @param {string[]} args
 * @param {number} index
 * @param {{ values: string[], flags: string[], repeated: string[] }} spec
 * @returns {{ value: string | true, width: number } | undefined}
 */
const readOption = (args, index, { values, flags, repeated }) => {
  const name = args[index]
  const next = args[index + 1]
  if (flags.includes(name)) return { value: true, width: 1 }
  const valued = next !== undefined && !next.startsWith('--')
  if (valued && (repeated.includes(name) || values.includes(name))) return { value: next, width: 2 }
  return undefined
}

/**
 * A repeatable option keeps every value in order; any other keeps its one value.
 * @param {string | string[] | true | undefined} previous @param {string | true} value @param {boolean} repeatable
 */
const collected = (previous, value, repeatable) =>
  repeatable ? [.../** @type {string[]} */ (previous ?? []), /** @type {string} */ (value)] : value

/** @type {Command} */
const version = (_args, services, console) => {
  console.out(services.pluginVersion())
  return 0
}

/**
 * `journal show [--last <n>] [--json]` reads the active pipeline's journal; `journal adopt
 * [--pr <number>]` takes the person's yes at their terminal first.
 * @type {Command}
 */
const journalCommand = (args, services, console) =>
  args[0] === 'show' ? journalShow(args.slice(1), services, console) : journalAdopt(args, services, console)

/** How many entries `journal show` prints without `--last`. */
const JOURNAL_ROWS = 20

/** A chain whose state makes `journal show` exit 1. */
const BROKEN_CHAINS = new Set(['tampered', 'unverifiable'])

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const journalShow = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--last'], flags: ['--json'] })
  if (options === undefined || !isOptionalCount(options['--last'])) return usage(console)
  const shown = await createObserve(services.adapters()).journal({ last: Number(options['--last'] ?? JOURNAL_ROWS) })
  print(options['--json'] === true, shown, journalLines, console)
  return BROKEN_CHAINS.has(shown.chain.state) ? 1 : 0
}

/** @param {import('../../application/pipeline/observe-usecase.mjs').JournalView} shown */
const journalLines = ({ slug, chain, entries, total }) => [
  `${skraftOf(slug)}: journal ${chain.state}${chain.lines > 0 ? `, ${chain.lines} lines` : ''}${chain.unverified > 0 ? `, ${chain.unverified} unverified` : ''}`,
  ...(chain.reason ? [chain.reason] : []),
  ...(total > entries.length ? [`last ${entries.length} of ${total} entries`] : []),
  ...entries.map(entryLine),
]

/** A step recorded, or a human decision with who confirmed it. @param {import('../../domain/reporting/journal-entries.mjs').JournalEntry} entry */
const entryLine = (entry) => (entry.kind === 'step'
  ? `${entry.line}  ${entry.at}  ${entry.step} (${entry.phase}, pass ${entry.pass}, attempt ${entry.attempt}): ${entry.outcome}${entry.next ? ` → ${entry.next}` : ''}`
  : `${entry.line}  ${entry.at}  ${entry.key}: ${entry.answer} (by ${entry.by})`)

/** @type {Command} */
const journalAdopt = async (args, services, console) => {
  const target = adoptionTarget(args)
  if (target === undefined) return usage(console)
  const adoption = createAdoptJournal(services.adapters())
  const preview = await adoption.preview(target)
  if (!preview.ok) return answer(preview, console)
  const refusal = await adoptionRefused(services.confirm, preview)
  if (refusal !== null) return answer({ ok: false, reason: refusal }, console)
  return answer(await adoption.adopt(preview, target), console)
}

/**
 * The journal `journal adopt` names: the active pipeline's, or a pull request's review journal.
 * @param {string[]} args @returns {{ pr?: number } | undefined} undefined for a malformed line
 */
const adoptionTarget = (args) => {
  const options = args[0] === 'adopt' ? optionsOf(args.slice(1), { values: ['--pr'] }) : undefined
  if (options === undefined) return undefined
  if (options['--pr'] === undefined) return {}
  return /^[1-9]\d*$/.test(String(options['--pr'])) ? { pr: Number(options['--pr']) } : undefined
}

/**
 * Why nothing is adopted without the person's yes at the terminal to the lines it leaves
 * unverified; null once they gave it.
 * @param {CliServices['confirm']} confirm @param {{ slug: string, unverifiedLines: string }} preview
 */
const adoptionRefused = async (confirm, { slug, unverifiedLines }) => {
  const yes = await confirm(`skraft journal adopt: sign the journal of ${slug} on from here with a key of this machine, leaving unverified ${unverifiedLines}? [y/N] `)
  if (yes === null) return 'skraft journal adopt takes a person\'s yes: run it yourself in an interactive terminal; nothing was adopted'
  return yes ? null : 'not confirmed; nothing was adopted'
}

/** `init` with no argument or an option first configures the components; with a slug it starts a pipeline. @type {Command} */
const initOrConfigure = (args, services, console) =>
  args.length === 0 || args[0].startsWith('--') ? configure(args, services, console) : init(args, services, console)

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const configure = async (args, services, console) => {
  const options = optionsOf(args, { repeated: ['--add'] })
  if (options === undefined) return usage(console)
  const folders = /** @type {string[]} */ (options['--add'] ?? [])
  return answer(await createConfigureComponents(services.adapters()).configure({ workingCopyName: services.workingCopyName(), folders }), console)
}

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const init = async ([slug, ...rest], services, console) => {
  const options = optionsOf(rest, { values: ['--issue', '--title', '--base'], flags: ['--from-artifacts'] })
  if (options === undefined || !isOptionalCount(options['--issue'])) return usage(console)
  const request = { slug: slug ?? null, story: storyOf(options), base: options['--base'] ?? null, fromArtifacts: options['--from-artifacts'] === true }
  return answer(await createInit(services.adapters()).init(request), console)
}

/**
 * `design`: starts the design run of one story, or of the open stories of an epic, or resumes it.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const design = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--issue', '--epic', '--mode'], flags: ['--json'] })
  const scope = options === undefined ? null : designScopeOf(options)
  if (options === undefined || scope === null) return usage(console)
  const outcome = await createDesignRun(services.adapters()).start({ ...scope, ...modeOf(options) })
  print(options['--json'] === true, outcome, designLines, console)
  return outcome.status === 'ready' ? 0 : 1
}

/** The one issue or epic the options name by a count; null with neither, both, or anything else than a count. @param {Record<string, string | string[] | true>} options */
const designScopeOf = (options) => {
  const named = ['issue', 'epic'].filter((key) => options[`--${key}`] !== undefined)
  if (named.length !== 1) return null
  const number = String(options[`--${named[0]}`])
  return /^[1-9]\d*$/.test(number) ? { [named[0]]: Number(number) } : null
}

/**
 * `deliver`: starts the delivery run of one story, or resumes it.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const deliver = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--issue', '--mode'], flags: ['--json'] })
  if (options === undefined || !/^[1-9]\d*$/.test(String(options['--issue']))) return usage(console)
  const outcome = await createDeliveryRun(services.adapters()).start({ issue: Number(options['--issue']), ...modeOf(options) })
  print(options['--json'] === true, outcome, designLines, console)
  return outcome.status === 'ready' ? 0 : 1
}

/** The mode `--mode` names, for the run to check; nothing without one. @param {Record<string, string | string[] | true>} options */
const modeOf = (options) => (options['--mode'] === undefined ? {} : { mode: options['--mode'] })

/** @param {import('../../application/architecture/design-run-usecase.mjs').DesignOutcome} outcome */
const designLines = ({ status, slug, code, reason }) => [`${skraftOf(slug)}: ${status}${code ? ` (${code})` : ''} — ${reason}`]

/** `--issue` or `--last`, when given, is a positive whole number with no leading zero. @param {string | string[] | true | undefined} value */
const isOptionalCount = (value) => value === undefined || /^[1-9]\d*$/.test(String(value))

/** The story `--issue` and `--title` name; null with neither. @param {Record<string, string | string[] | true>} options */
const storyOf = (options) => {
  const issue = options['--issue']
  const title = /** @type {string | undefined} */ (options['--title'])
  return issue === undefined && title === undefined ? null : { issue: Number(issue) || null, title: title ?? null }
}

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const status = async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--json'] })
  if (options === undefined) return usage(console)
  const view = await createObserve(services.adapters()).view()
  print(options['--json'] === true, view, statusLines, console)
  return view.status === 'tampered' ? 1 : 0
}

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const report = async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--json'] })
  if (options === undefined) return usage(console)
  const shown = await createObserve(services.adapters()).report()
  print(options['--json'] === true, shown, reportLines, console)
  return shown.status === 'tampered' ? 1 : 0
}

/** @param {Awaited<ReturnType<ReturnType<typeof createObserve>['report']>>} shown */
const reportLines = (shown) => [
  `${skraftOf(shown.slug)}: ${shown.status}`,
  ...(shown.steps.length > 0 ? reportTable(shown) : []),
  ...(shown.answers.length > 0 ? answersTable(shown.answers) : []),
  ...(shown.prechecks.length > 0 ? prechecksTable(shown.prechecks) : []),
  ...(shown.reason ? [shown.reason] : []),
]

/** @param {Awaited<ReturnType<ReturnType<typeof createObserve>['view']>>} view */
const statusLines = (view) => [
  `${skraftOf(view.slug)}: ${view.status}`,
  ...view.phases.map(({ phase, state }) => `${phase}  ${state}`),
  ...(view.current ? [currentLine(view.current)] : []),
  ...(view.scenarios ? scenarioLines(view.scenarios) : []),
  ...(view.question ? [answerLine(view.question)] : []),
  ...(view.costUsd !== null ? [`cost: ${costText(view.costUsd)}`] : []),
  ...(view.reason ? [view.reason] : []),
]

/**
 * The walking skeleton then each scenario, with where its test stands, then why the runs of an
 * attempt count for nothing.
 * @param {NonNullable<import('../../application/pipeline/observe-usecase.mjs').RunView['scenarios']>} scenarios
 */
const scenarioLines = ({ skeleton, list, reason }) => [
  `walking skeleton  ${skeleton.state === 'exempt' ? `none (${skeleton.exemption})` : testState(skeleton)}`,
  ...list.map((scenario) => `S${scenario.index}  ${testState(scenario)}  ${scenario.title} (${scenario.component})`),
  ...(reason ? [`runs not counted: ${reason}`] : []),
]

/** @param {{ state: string, delivered: boolean }} test */
const testState = ({ state, delivered }) => (delivered ? `${state}, delivered` : state)

/**
 * The node the run stands on: a question node by its question, an agent node by its agent and
 * attempt.
 * @param {NonNullable<import('../../application/pipeline/observe-usecase.mjs').RunView['current']>} current
 */
const currentLine = ({ step, agent, question, visit, attempt }) => {
  const pass = visit > 1 ? `, pass ${visit}` : ''
  if (agent !== null) return `agent: ${agent} (${step}${pass}, attempt ${attempt})`
  return `question: ${question} (${step}${pass})`
}

/** How to answer the question the run waits on. @param {NonNullable<import('../../application/pipeline/observe-usecase.mjs').RunView['question']>} question */
const answerLine = (question) =>
  // Stryker disable next-line StringLiteral: no question has more than one refusal, so the separator is never printed
  `answer: skraft decide ${question.key} ${decideUsage(question)}${question.refusals.length > 0 ? ` (--reason <text> with ${question.refusals.join(' or ')})` : ''}`

/** `decide [<key>] <answer> [--reason <text>]`. @param {string[]} args @param {CliServices} services @param {Console} console */
const decide = (args, services, console) => decideOn(services.adapters(), args, services, console)

/**
 * The answer recorded on the run whose adapters are given: the active pipeline's.
 * @param {CliAdapters} adapters @param {string[]} args @param {CliServices} services @param {Console} console
 */
const decideOn = async (adapters, args, services, console) => {
  const asked = decisionOf(args)
  if (asked === undefined) return usage(console)
  const { key, given, options } = asked
  const confirmation = terminalConfirmation(services.confirm)
  return answer(await createDecide({ ...adapters, confirmation }).decide({ key, answer: given, reason: options['--reason'] ?? null }), console)
}

/**
 * The DecisionConfirmation of the command line: the person confirms the answer at an
 * interactive terminal prompt; without one, or without a yes, nothing is recorded.
 * @param {CliServices['confirm']} confirm
 * @returns {import('../../application/ports/decision-confirmation.mjs').DecisionConfirmation}
 */
const terminalConfirmation = (confirm) => ({
  by: 'cli-tty',
  confirm: async ({ key, answer: given }) => confirmedOf(await confirm(`skraft decide: record ${given} for ${key}? [y/N] `)),
})

/**
 * The key, the answer and the options of `decide`; undefined when malformed.
 * @param {string[]} args
 */
const decisionOf = (args) => {
  const flag = args.findIndex((arg) => arg.startsWith('--'))
  const words = flag < 0 ? args : args.slice(0, flag)
  const options = optionsOf(args.slice(words.length), { values: ['--reason'] })
  if (options === undefined || words.length < 1 || words.length > 2) return undefined
  const [key, given] = words.length === 2 ? words : [null, words[0]]
  return { key, given, options }
}

/** `publish`: no argument. @param {string[]} args @param {CliServices} services @param {Console} console */
const publish = async (args, services, console) => {
  if (args.length > 0) return usage(console)
  return answer(await createPublish(services.adapters()).publish(), console)
}

/**
 * `draft [--json]`: the draft pull request of a run that waits on a person for a decision its
 * documents explain.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const draft = async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--json'] })
  if (options === undefined) return usage(console)
  const outcome = await createDraftPublication(services.adapters()).publish()
  if (options['--json'] !== true) return answer(outcome, console)
  console.out(JSON.stringify(outcome, null, 2))
  return outcome.ok ? 0 : 1
}

/**
 * `ci <action>`: what a CI workflow asks of the engine. `ci reply`: a `/skraft-answer` comment its
 * author posted, which the engine records only when it answers the question the run waits on and
 * the forge says the author may write to the repository. No MCP tool offers it to a model.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ci = async (args, services, console) => {
  const [action, ...rest] = args
  const run = CI_ACTIONS.get(action)
  return run === undefined ? usage(console) : run(rest, services, console)
}

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const ciReply = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--author', '--comment-file'], flags: ['--json'] })
  if (options === undefined || typeof options['--author'] !== 'string' || typeof options['--comment-file'] !== 'string') return usage(console)
  const body = (await services.readFile?.(options['--comment-file'])) ?? null
  const outcome = body === null
    ? { ok: false, slug: null, key: null, code: 'comment-unreadable', reason: 'the comment file cannot be read' }
    : await createCommentAnswer(services.adapters()).answer({ author: options['--author'], body })
  print(options['--json'] === true, outcome, ({ ok, slug, code, reason }) => [`${skraftOf(slug)}: ${ok ? 'answered' : 'refused'}${code ? ` (${code})` : ''} — ${reason}`], console)
  return outcome.ok ? 0 : 1
}

/** `ci check`: what the job ends on, failed while the run waits on a question no comment asks. @param {string[]} args @param {CliServices} services @param {Console} console */
const ciCheck = async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--json'] })
  if (options === undefined) return usage(console)
  const outcome = await createCiCheck(services.adapters()).check()
  print(options['--json'] === true, outcome, ({ ok, slug, code, reason }) => [`${skraftOf(slug)}: ${ok ? 'passed' : 'failed'}${code ? ` (${code})` : ''} — ${reason}`], console)
  return outcome.ok ? 0 : 1
}

const SCOPE_VALUES = ['--workflow', '--event', '--issue', '--epic', '--author', '--number', '--comment-file']

/**
 * `ci scope`: what the event that woke a CI workflow asks of it, decided before anything is
 * installed. stdout holds only the step's outputs, one `name=value` per line for $GITHUB_OUTPUT;
 * the reason goes to stderr; a scope the workflow cannot decide exits 1.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciScope = async (args, services, console) => {
  const options = optionsOf(args, { values: SCOPE_VALUES, flags: ['--pull-request'] })
  if (options === undefined || options['--workflow'] === undefined || options['--event'] === undefined) return usage(console)
  const outcome = await createCiScope(services.adapters()).scope(await scopeEvent(options, services))
  for (const line of outputLines(outcome)) console.out(line)
  console.err(`skraft ci scope: ${outcome.code ?? 'run'} — ${outcome.reason}`)
  return outcome.ok ? 0 : 1
}

/** The scope as a step's outputs, an absent value empty. @param {import('../../application/publish/ci-scope-usecase.mjs').CiScopeOutcome} outcome */
const outputLines = ({ run, kind, branch, lane }) => [`run=${run}`, `kind=${kind ?? ''}`, `branch=${branch ?? ''}`, `lane=${lane ?? ''}`]

/** The event as the scope reads it, the comment read from the file the job saved. @param {Record<string, string | string[] | true>} options @param {CliServices} services */
const scopeEvent = async (options, services) => {
  const file = options['--comment-file']
  const body = typeof file === 'string' ? await services.readFile?.(file) : undefined
  const number = /^[1-9]\d*$/.test(String(options['--number'])) ? Number(options['--number']) : undefined
  return { workflow: options['--workflow'], event: options['--event'], issue: options['--issue'], epic: options['--epic'], author: options['--author'], number, body, pullRequest: options['--pull-request'] === true }
}

/**
 * `ci keep`: the run's branch pushed and the name its tracking folder is kept under, for the
 * job's upload step: stdout holds only `name=` and `path=`, empty when nothing is kept.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciKeep = async (args, services, console) => {
  if (args.length > 0) return usage(console)
  const outcome = await createCiKeep(services.adapters()).keep()
  console.out(`name=${outcome.name ?? ''}`)
  console.out(`path=${outcome.folder ?? ''}`)
  console.err(`skraft ci keep: ${outcome.code ?? 'kept'} — ${outcome.reason}`)
  return outcome.ok ? 0 : 1
}

/** `ci restore --branch <branch>`: the run a reply resumes, back in the tracking folder of a fresh runner. @param {string[]} args @param {CliServices} services @param {Console} console */
const ciRestore = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--branch'] })
  if (options === undefined || typeof options['--branch'] !== 'string') return usage(console)
  const outcome = await createCiRestore(services.adapters()).restore({ branch: options['--branch'] })
  console.out(`${skraftOf(outcome.slug)}: ${outcome.ok ? 'restored' : 'refused'}${outcome.code ? ` (${outcome.code})` : ''} — ${outcome.reason}`)
  return outcome.ok ? 0 : 1
}

const LAUNCH_VALUES = ['--workflow', '--kind', '--host', '--issue', '--epic', '--workspace', '--plugin']

/**
 * `ci launch`: what a CI job starts the host with. stdout holds the npm package to install on
 * its first line, then the program, then one argument per line; the reason goes to stderr.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciLaunch = async (args, services, console) => {
  const options = optionsOf(args, { values: LAUNCH_VALUES })
  if (options === undefined) return usage(console)
  const number = (/** @type {string} */ key) => (/^[1-9]\d*$/.test(String(options[key])) ? Number(options[key]) : options[key])
  const request = { workflow: options['--workflow'], kind: options['--kind'], host: options['--host'], issue: number('--issue'), epic: number('--epic'), workspace: options['--workspace'], plugin: options['--plugin'] }
  const outcome = await createCiLaunch(services.adapters()).launch(request)
  if (outcome.ok) for (const line of [outcome.install, outcome.program, ...outcome.args]) console.out(String(line))
  console.err(`skraft ci launch: ${outcome.code ?? 'ready'} — ${outcome.reason}`)
  return outcome.ok ? 0 : 1
}

/** `ci consent`: the job's publication consent, in its own skraft-config.local.json. @param {string[]} args @param {CliServices} services @param {Console} console */
const ciConsent = async (args, services, console) => (args.length > 0 ? usage(console) : answer(await createCiConsent(services.adapters()).consent(), console))

/**
 * `ci install [pr-checks | conductor] [--check] [--force] [--json]`: the plugin's CI workflows of the
 * runs, of the checks of every pull request, or of the conductor, in the project, word for word,
 * and the secrets and variables they read.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciInstall = async (args, services, console) => {
  const set = ['pr-checks', 'conductor'].includes(args[0]) ? args[0] : 'runs'
  const options = optionsOf(set === 'runs' ? args : args.slice(1), { flags: ['--check', '--force', '--json'] })
  if (options === undefined) return usage(console)
  const outcome = await createCiInstall(services.adapters()).install({ check: options['--check'] === true, force: options['--force'] === true, set })
  print(options['--json'] === true, outcome, installLines, console)
  return outcome.ok ? 0 : 1
}

/** @param {import('../../application/config/ci-install-usecase.mjs').CiInstallOutcome} outcome */
const installLines = ({ reason, files, secrets, variables }) => [
  reason, ...files.map(({ file, state }) => `${file}: ${state}`),
  ...secrets.map(({ name, required, purpose }) => `secret ${name}${required ? '' : ' (optional)'}: ${purpose}`),
  ...variables.map(({ name, purpose }) => `variable ${name} (optional): ${purpose}`),
]

/**
 * `ci scenarios --base <branch> [--json]`: the scenarios a pull request weakens, compared with the
 * branch it merges into. stdout holds the summary in Markdown, for $GITHUB_STEP_SUMMARY; a
 * weakened scenario fails nothing, an unreadable base exits 1.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciScenarios = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--base'], flags: ['--json'] })
  if (options === undefined || typeof options['--base'] !== 'string') return usage(console)
  return checked(options['--json'] === true, await createWeakenedScenarios(services.adapters()).check({ base: options['--base'] }), console)
}

/**
 * `ci messages --pull-request <n> [--json]`: each message the merge of a pull request keeps, judged
 * by the commit convention. stdout holds the summary in Markdown; a message that breaks it exits 1.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciMessages = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--pull-request'], flags: ['--json'] })
  const pull = options?.['--pull-request']
  if (options === undefined || typeof pull !== 'string' || !/^[1-9][0-9]*$/.test(pull)) return usage(console)
  return checked(options['--json'] === true, await createKeptMessages(services.adapters()).check({ pullRequest: Number(pull) }), console)
}

/**
 * `ci tests --base <branch> [--json]`: each component's test command run on the pull request, then
 * on its base with the tests it changes; they should pass here and fail there. The commands'
 * output goes to stderr as it comes; stdout holds the summary in Markdown. A workflow runs it,
 * never an agent (AGENTS.md).
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciTests = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--base'], flags: ['--json'] })
  if (options === undefined || typeof options['--base'] !== 'string') return usage(console)
  const adapters = services.adapters()
  const testLog = services.testLog ?? { write: () => {} }
  return checked(options['--json'] === true, await createPullRequestTests({ ...adapters, launcher: adapters.repl.launcher, testLog }).check({ base: options['--base'] }), console)
}

/**
 * `ci conduct [--mode shadow|act] [--paused true|false] [--daily-launches <n>] [--running-runs <n>] [--json]`:
 * what each card in Ready on a board of the repository asks, and, acting, its launch; each
 * option as the repository's variable gives it, empty for its default. stdout holds the summary.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciConduct = async (args, services, console) => {
  const options = optionsOf(args, { values: [...CONDUCTOR_OPTIONS.keys()], flags: ['--json'] })
  if (options === undefined) return usage(console)
  const request = Object.fromEntries([...CONDUCTOR_OPTIONS].filter(([option]) => option in options).map(([option, key]) => [key, options[option]]))
  return checked(options['--json'] === true, await createConductor(services.adapters()).survey(request), console)
}

/** The conductor's options, by the key of its request. */
const CONDUCTOR_OPTIONS = new Map([['--mode', 'mode'], ['--paused', 'paused'], ['--daily-launches', 'dailyLaunches'], ['--running-runs', 'runningRuns']])

/**
 * `ci design-state --issue <n> [--json]`: where the design of an issue stands, for a conductor to
 * read before it starts a design or a delivery; nothing is written.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
const ciDesignState = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--issue'], flags: ['--json'] })
  const issue = options?.['--issue']
  if (options === undefined || typeof issue !== 'string' || !/^[1-9][0-9]*$/.test(issue)) return usage(console)
  const outcome = await createDesignState(services.adapters()).of({ issue: Number(issue) })
  print(options['--json'] === true, outcome, (state) => [state.ok ? `#${state.issue}: ${state.state} — ${state.reason}` : `skraft: ${state.code} — ${state.reason}`], console)
  return outcome.ok ? 0 : 1
}

/**
 * A check of a pull request that calls no model: its summary on stdout, its verdict on stderr.
 * @param {boolean} json @param {{ ok: boolean, code?: string, reason?: string, summary?: string }} outcome @param {Console} console
 */
const checked = (json, outcome, console) => {
  print(json, outcome, ({ summary }) => (typeof summary === 'string' ? [summary] : []), console)
  if (!json) console.err(outcome.ok ? 'skraft: passed' : `skraft: failed (${outcome.code}) — ${outcome.reason}`)
  return outcome.ok ? 0 : 1
}

/** @type {ReadonlyMap<string, Command>} */
const CI_ACTIONS = new Map([['reply', ciReply], ['check', ciCheck], ['scope', ciScope], ['keep', ciKeep], ['restore', ciRestore], ['launch', ciLaunch], ['consent', ciConsent], ['install', ciInstall], ['tests', ciTests], ['scenarios', ciScenarios], ['messages', ciMessages], ['conduct', ciConduct], ['design-state', ciDesignState]])

/**
 * @param {boolean | null} confirmed null when no one can type at this terminal
 * @returns {import('../../application/ports/decision-confirmation.mjs').Confirmed}
 */
const confirmedOf = (confirmed) => {
  if (confirmed === true) return { ok: true }
  return confirmed === null
    ? { ok: false, code: 'no-terminal', reason: 'skraft decide records a person\'s answer: run it yourself in an interactive terminal of your own, not an agent\'s shell; nothing was recorded' }
    : { ok: false, code: 'not-confirmed', reason: 'not confirmed; nothing was recorded' }
}

/**
 * `next` or `record` of the agent loop, on the agents of the host that conducts it: Copilot's for
 * the VS Code fallback and the command line, the host's own for a design run through the server.
 * @param {'next' | 'record'} step @returns {Command}
 */
const loopStep = (step) => async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--json'] })
  if (options === undefined) return usage(console)
  const adapters = services.adapters(services.loop?.host ?? 'copilot')
  const loop = createAgentLoop({ ...services.loop, adapters, then: thenOf(services), log: console.err })
  const done = withAsked(await loop[step](), await createQuestionComments(adapters).follow())
  print(options['--json'] === true, done, loopLines, console)
  return done.status === 'blocked' || done.status === 'refused' ? 1 : 0
}

/**
 * A step of a CI run, with where the question it waits on is asked, or why it is not; a
 * developer's step as it is.
 * @param {import('./agent-loop.mjs').LoopStep} step @param {import('../../application/publish/question-comments-usecase.mjs').QuestionOutcome} asked
 */
const withAsked = (step, asked) => (asked.ok && asked.on === null ? step : { ...step, asked })

/** @param {import('./agent-loop.mjs').LoopStep & { asked?: { reason: string } }} step */
const loopLines = ({ status, slug, phase, code, reason, dispatches, then, asked }) => [
  `${skraftOf(slug)}: ${status}${code ? ` (${code})` : ''}${phase ? ` in ${phase}` : ''} — ${reason}`,
  ...dispatches.flatMap(dispatchLines),
  ...(asked === undefined ? [] : [`question: ${asked.reason}`]),
  ...(then === null ? [] : [`then: ${then}`]),
]

/** @param {import('./agent-loop.mjs').LoopDispatch} dispatch @param {number} index */
const dispatchLines = ({ agent, model, prompt, reply }, index) => [
  `agent ${index + 1}: ${agent} on ${model ?? "the session's model"}`,
  `  prompt: ${prompt}`,
  `  reply: ${reply}`,
]

/**
 * What a loop step names to run next: the tools of the MCP server that runs this command, else
 * its command lines.
 * @param {CliServices} services @returns {import('./agent-loop.mjs').LoopThen}
 */
const thenOf = (services) => services.then ?? commandThen(services.command())

/** @param {string} command @returns {import('./agent-loop.mjs').LoopThen} */
const commandThen = (command) => ({
  next: `${command} next`,
  record: `${command} record`,
  review: ({ number, publish }) => `${command} review --pr ${number} --record${publish ? ' --publish' : ''}`,
})

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const precheck = async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--json'] })
  if (options === undefined) return usage(console)
  const outcome = await createPrecheck(services.adapters()).precheck({})
  print(options['--json'] === true, outcome, precheckLines, console)
  return outcome.status === 'passed' ? 0 : 1
}

/** @param {Awaited<ReturnType<ReturnType<typeof createPrecheck>['precheck']>>} outcome */
const precheckLines = (outcome) => [
  ...outcome.failures.map(({ code, line }) => `fail  ${code}  ${line}`),
  `skraft precheck: ${outcome.reason}`,
]

/** @param {string[]} args @param {CliServices} services @param {Console} console */
const doctor = async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--json'] })
  if (options === undefined) return usage(console)
  const checked = await createDoctor(services.adapters()).check()
  const report = { plugin: services.pluginVersion(), ...checked }
  print(options['--json'] === true, report, doctorLines, console)
  return report.ok ? 0 : 1
}

/** How a doctor line starts, by the status of its check. */
const DOCTOR_MARKS = Object.freeze({ ok: 'ok  ', warn: 'WARN', fail: 'FAIL' })

/** @typedef {Awaited<ReturnType<ReturnType<typeof createDoctor>['check']>>} DoctorReport */

/** The plugin's version first: the version the person runs, whatever launched it. @param {DoctorReport & { plugin: string }} report */
const doctorLines = (report) => [
  `${DOCTOR_MARKS.ok}  plugin: skraft ${report.plugin}`,
  ...report.checks.map(({ subject, status: state, detail }) => `${DOCTOR_MARKS[state]}  ${subject}: ${detail}`),
  ...assignmentLines(report.assignments),
  doctorSummary(report),
]

const TABLE_HEAD = Object.freeze(['step', 'agent', 'type', 'family', 'tier', 'model', 'effort', 'source (family/model/effort)'])

/** One table per host of what each dispatched agent runs on; `-` where the host decides. @param {DoctorReport['assignments']} assignments */
const assignmentLines = (assignments) => (assignments === null ? [] : Object.entries(assignments).flatMap(([host, rows]) => [
  `models on ${host}:`,
  ...aligned([[...TABLE_HEAD], ...rows.map(cellsOf)]),
]))

/** @param {NonNullable<DoctorReport['assignments']>[string][number]} row */
const cellsOf = ({ step, agent, type, family, tier, model, effort, source }) =>
  [step, agent, type, family ?? '-', tier ?? '-', model?.join(' → ') ?? '-', effort ?? '-', `${source.family}/${source.model}/${source.effort}`]

/** Each row indented, its columns padded to the widest cell. @param {string[][]} rows */
const aligned = (rows) => {
  const widths = rows[0].map((_, column) => Math.max(...rows.map((row) => row[column].length)))
  return rows.map((row) => `  ${row.map((cell, column) => cell.padEnd(widths[column])).join('  ').trimEnd()}`)
}

/** @param {DoctorReport} report */
const doctorSummary = ({ ok, checks }) => {
  const counted = (/** @type {string} */ status) => checks.filter((check) => check.status === status).length
  if (!ok) return `skraft doctor: ${counted('fail')} checks failed`
  return counted('warn') === 0 ? 'skraft doctor: every check passed' : `skraft doctor: no check failed, ${counted('warn')} with a warning`
}

/** `workflow eject [review | design | delivery]`, `workflow check [design | delivery] [--json]`, `workflow diff [design | delivery] [--json]`. @param {string[]} args @param {CliServices} services @param {Console} console */
const workflow = async (args, services, console) => {
  const [action, ...rest] = workflowAction(args)
  const options = optionsOf(rest, { flags: action?.startsWith('eject') ? [] : ['--json'] })
  const run = WORKFLOW_ACTIONS.get(action)
  if (options === undefined || run === undefined) return usage(console)
  return run(createWorkflowCommands(services.adapters()), { json: options['--json'] === true, services }, console)
}

/**
 * The action and what follows it; an action is two words when it names its workflow
 * (`eject review`, `check design`).
 * @param {string[]} args
 */
const workflowAction = (args) => {
  const named = args.slice(0, 2).join(' ')
  return WORKFLOW_ACTIONS.has(named) ? [named, ...args.slice(2)] : args
}

/** What each `workflow` action runs. @type {Map<string | undefined, WorkflowAction>} */
const WORKFLOW_ACTIONS = new Map([
  ['eject', async (commands, { services }, console) => answer(await commands.eject({ pluginVersion: services.pluginVersion() }), console)],
  ['eject review', async (commands, { services }, console) => answer(await commands.eject({ pluginVersion: services.pluginVersion(), workflow: 'review' }), console)],
  ['eject design', async (commands, { services }, console) => answer(await commands.eject({ pluginVersion: services.pluginVersion(), workflow: 'design' }), console)],
  ['eject delivery', async (commands, { services }, console) => answer(await commands.eject({ pluginVersion: services.pluginVersion(), workflow: 'delivery' }), console)],
  ['check', async (commands, { json }, console) => workflowReport(await commands.check(), json, console)],
  ['check design', async (commands, { json }, console) => workflowReport(await commands.check({ workflow: 'design' }), json, console)],
  ['check delivery', async (commands, { json }, console) => workflowReport(await commands.check({ workflow: 'delivery' }), json, console)],
  ['diff', async (commands, { json, services }, console) => workflowReport(await commands.diff({ pluginVersion: services.pluginVersion() }), json, console)],
  ['diff design', async (commands, { json, services }, console) => workflowReport(await commands.diff({ pluginVersion: services.pluginVersion(), workflow: 'design' }), json, console)],
  ['diff delivery', async (commands, { json, services }, console) => workflowReport(await commands.diff({ pluginVersion: services.pluginVersion(), workflow: 'delivery' }), json, console)],
])

/**
 * A check or a diff: indented JSON with `--json`; else its changes, its warnings, then its
 * reason on stdout, or its reason on stderr when it failed.
 * @param {{ ok: boolean, reason: string, changes?: string[], warnings?: string[] }} outcome @param {boolean} json @param {Console} console
 */
const workflowReport = (outcome, json, console) => {
  if (json) console.out(JSON.stringify(outcome, null, 2))
  else if (outcome.ok) for (const line of [...(outcome.changes ?? []), ...(outcome.warnings ?? []).map((warning) => `warning: ${warning}`), outcome.reason]) console.out(line)
  else console.err(outcome.reason)
  return outcome.ok ? 0 : 1
}

/** `review --pr <number> [--publish] [--record] [--json]`. @param {string[]} args @param {CliServices} services @param {Console} console */
const review = async (args, services, console) => {
  const options = optionsOf(args, { values: ['--pr'], flags: ['--publish', '--record', '--json'] })
  if (options === undefined || !/^[1-9]\d*$/.test(String(options['--pr']))) return usage(console)
  const deps = { adapters: services.adapters('copilot'), then: thenOf(services), log: console.err, confirm: services.confirm }
  const step = await reviewThroughLoop(deps, { number: Number(options['--pr']), publish: options['--publish'] === true, record: options['--record'] === true, workingCopyName: services.workingCopyName() })
  print(options['--json'] === true, step, reviewLines, console)
  return step.status === 'APPROVED' || step.status === 'dispatch' ? 0 : 1
}

/** @param {import('./review-loop.mjs').ReviewStep} step */
const reviewLines = ({ status, number, pass, code, reason, reasons, details, file, comment, unpublished, dispatches, then }) => [
  `skraft review #${number}: ${status}${code ? ` (${code})` : ''}${pass === null ? '' : `, pass ${pass}`} — ${reason}`,
  ...reasons.map((line) => `  to address: ${line}`),
  ...details.map((line) => `  ${line}`),
  ...(file === null ? [] : [`  details: ${file}`]),
  ...(comment === null ? [] : [`  comment: ${comment}`]),
  ...(unpublished === null ? [] : [`  ${unpublished}`]),
  ...dispatches.flatMap(dispatchLines),
  ...(then === null ? [] : [`then: ${then}`]),
]

/** `migrate [--dry-run] [--json]`. @param {string[]} args @param {CliServices} services @param {Console} console */
const migrate = async (args, services, console) => {
  const options = optionsOf(args, { flags: ['--dry-run', '--json'] })
  if (options === undefined) return usage(console)
  const request = { dryRun: options['--dry-run'] === true, workingCopyName: services.workingCopyName() }
  const outcome = await createMigrate(services.adapters()).migrate(request)
  print(options['--json'] === true, outcome, migrateLines, console)
  return outcome.ok ? 0 : 1
}

/** @typedef {Awaited<ReturnType<ReturnType<typeof createMigrate>['migrate']>>} MigrateOutcome */

/** @param {MigrateOutcome} outcome */
const migrateLines = ({ config, pipelines, reason }) => [config.reason, ...configText(config), ...pipelines.flatMap(pipelineLines), reason]

/** What a dry run would write to skraft-config.json. @param {MigrateOutcome['config']} config */
const configText = ({ text }) => (text === undefined ? [] : ['would write skraft-config.json:', ...text.trimEnd().split('\n').map((line) => `  ${line}`)])

/** @param {MigrateOutcome['pipelines'][number]} pipeline */
const pipelineLines = ({ status: state, reason, events = [] }) => [`${state}  ${reason}`, ...events.map((event) => `  would append: ${JSON.stringify(event)}`)]

/** @type {Command} */
const unknown = (_args, _services, console) => usage(console)

/** What each first argument runs; any other is a usage error. @type {Map<string | undefined, Command>} */
/** @type {[string, Handler, UsageLine[]][]} */
const TABLE = [
  ['--version', version, [{}]],
  ['init', initOrConfigure, [
    { synopsis: '[--add <folder>]...', summary: 'detect the components into skraft-config.json' },
    { synopsis: '<slug> [--issue <number>] [--title <text>] [--base <ref>] [--from-artifacts]', summary: 'start or resume a pipeline' },
  ]],
  ['design', design, [{ synopsis: '(--issue <number> | --epic <number>) [--mode interactive|ci] [--json]', summary: 'start or resume the architecture design of one story, or of the open stories of an epic' }]],
  ['deliver', deliver, [{ synopsis: '--issue <number> [--mode interactive|ci] [--json]', summary: 'start or resume the delivery of one story, on the architecture merged for it, else a light design of its own' }]],
  ['status', status, [{ synopsis: '[--json]' }]],
  ['report', report, [{ synopsis: '[--json]', summary: 'time, cost and retries of each step of the active pipeline' }]],
  ['decide', decide, [{ synopsis: '[<key>] <answer> [--reason <text>]', summary: 'answer the question the active pipeline waits on' }]],
  ['publish', publish, [{ summary: 'push the branch and open or update the pull request of the completed run' }]],
  ['ci', ci, [
    { synopsis: 'reply --author <login> --comment-file <path> [--json]', summary: 'record a /skraft-answer comment a CI workflow read, when its author may write to the repository' },
    { synopsis: 'scope --workflow design|delivery --event <name> [--issue <n>] [--epic <n>] [--author <login> --number <n> --comment-file <path> [--pull-request]]', summary: 'decide what a CI event asks: start a run, resume the one a reply answers, or nothing' },
    { synopsis: 'check [--json]', summary: 'fail a CI job whose run waits on a question no comment asks, or neither finished nor waits' },
    { synopsis: 'keep', summary: 'push a CI run\'s branch and name what its job keeps for the next reply' },
    { synopsis: 'restore --branch <branch>', summary: 'restore the run a reply resumes, kept at the newest commit of its branch' },
    { synopsis: 'install [pr-checks | conductor] [--check] [--force] [--json]', summary: 'write the plugin\'s CI workflows into .github/workflows/ (pr-checks: the checks of every pull request; conductor: the conductor of a board; neither calls a model), and list the secrets and variables they read' },
    { synopsis: 'consent', summary: 'consent to publish on this repository, in the CI job\'s own skraft-config.local.json' },
    { synopsis: 'launch --workflow design|delivery --kind start|resume --host claude|copilot [--issue <n>] [--epic <n>] --workspace <path> --plugin <path>', summary: 'print the host a CI job starts: its npm package, its program, then its arguments' },
    { synopsis: 'tests --base <branch> [--json]', summary: 'run each component\'s test command on a pull request, then on its base with the tests it changes: they should pass here and fail there' },
    { synopsis: 'scenarios --base <branch> [--json]', summary: 'list the scenarios, Then steps and Examples rows a pull request removes or changes, as a Markdown summary' },
    { synopsis: 'messages --pull-request <n> [--json]', summary: 'judge each message the merge of a pull request keeps by the commit convention, as a Markdown summary' },
    { synopsis: 'conduct [--mode shadow|act] [--paused true|false] [--daily-launches <n>] [--running-runs <n>] [--json]', summary: 'say what each card in Ready on a board of the repository asks to launch, and launch it in act mode, within the guard rails' },
    { synopsis: 'design-state --issue <n> [--json]', summary: 'tell where the design of an issue stands: delivered, in-progress, designed, stale or absent' },
  ]],
  ['draft', draft, [{ synopsis: '[--json]', summary: 'push the branch and open or update a draft pull request while a design waits on a person for stories its architect cannot design' }]],
  ['journal', journalCommand, [
    { synopsis: 'show [--last <n>] [--json]', summary: "the active pipeline's journal: the state of its chain, then its last steps and decisions" },
    { synopsis: 'adopt [--pr <number>]', summary: "sign a journal this machine cannot verify with a key of this machine (--pr: a pull request's review journal)" },
  ]],
  ['migrate', migrate, [{ synopsis: '[--dry-run] [--json]', summary: 'turn the v1 runs in progress and skraft-config.json into V2 ones' }]],
  ['next', loopStep('next'), [{ synopsis: '[--json]', summary: 'run the active pipeline until it needs agents or a human' }]],
  ['record', loopStep('record'), [{ synopsis: '[--json]', summary: 'hand the saved agent replies to the run, then go on' }]],
  ['precheck', precheck, [{ synopsis: '[--json]', summary: "run, inside the open attempt, the mechanical checks the engine runs on its submission, and keep what it read" }]],
  ['doctor', doctor, [{ synopsis: '[--json]', summary: 'check the configuration, the forge, the models and the folders of the components; skraft starts none of their commands' }]],
  ['review', review, [{ synopsis: '--pr <number> [--publish] [--record] [--json]', summary: 'review one pull request with the review workflow (--publish: keep its verdict in a comment)' }]],
  ['workflow', workflow, [
    { synopsis: 'eject [review | design | delivery]', summary: 'copy the plugin pipeline into .skraft/ (review: the review alone; design, delivery: a design or a delivery run\'s alone)' },
    { synopsis: 'check [design | delivery] [--json]', summary: 'validate the workflow a run follows (design, delivery: a design or a delivery run\'s)' },
    { synopsis: 'diff [design | delivery] [--json]', summary: 'compare the repository workflow with the plugin one (design, delivery: a design or a delivery run\'s)' },
  ]],
  ['commands', commands, [{ synopsis: '--json', summary: 'every command, its synopsis and summary, as JSON (help and completion of the skraft command)' }]],
  ['mcp', mcp, [{ summary: 'serve these commands to an agent host as MCP tools, over stdin and stdout (the host starts it from mcp.json)' }]],
]

const COMMANDS = new Map(TABLE.map(([name, handler]) => [name, handler]))

/** @returns {{ command: string, synopsis?: string, summary?: string }[]} every usage line, in order */
const usageLines = () => TABLE.flatMap(([command, , lines]) => lines.map((line) => ({ command, ...line })))

/** @param {{ command: string, synopsis?: string, summary?: string }} line @param {number} index */
const usageLine = ({ command, synopsis, summary }, index) => {
  const left = `${index === 0 ? 'usage: ' : '       '}skraft ${[command, synopsis].filter(Boolean).join(' ')}`
  if (summary === undefined) return left
  return left.length < SUMMARY_COLUMN - 1 ? `${left.padEnd(SUMMARY_COLUMN)}${summary}` : `${left}   ${summary}`
}

export const USAGE = usageLines().map(usageLine).join('\n')

/** `commands --json`: the usage lines as data, schema 1. @param {string[]} args @param {CliServices} _services @param {Console} console */
function commands(args, _services, console) {
  if (args.length !== 1 || args[0] !== '--json') return usage(console)
  console.out(JSON.stringify({ schema: 1, commands: usageLines() }, null, 2))
  return 0
}

/**
 * `mcp`: serves the commands of this table to the host that started it, until stdin closes.
 * @param {string[]} args @param {CliServices} services @param {Console} console
 */
function mcp(args, services, console) {
  if (args.length > 0) return usage(console)
  return serveMcp(/** @type {CliServices & import('./mcp-server.mjs').McpServices} */ (services), console, runCli)
}

/** `skraft` followed by the slug, when there is one. @param {string | null | undefined} slug */
const skraftOf = (slug) => `skraft${slug ? ` ${slug}` : ''}`

/**
 * The value as indented JSON with `--json`, else as the lines a human reads.
 * @template T
 * @param {boolean} json @param {T} value @param {(value: T) => string[]} linesOf @param {Console} console
 */
const print = (json, value, linesOf, console) => {
  for (const line of json ? [JSON.stringify(value, null, 2)] : linesOf(value)) console.out(line)
}

/** A use case's reason: on stdout with 0 when ok, on stderr with 1 otherwise. @param {{ ok: boolean, reason: string }} outcome @param {Console} console */
const answer = ({ ok, reason }, console) => {
  if (!ok) {
    console.err(reason)
    return 1
  }
  console.out(reason)
  return 0
}

/** @param {Console} console */
const usage = (console) => {
  console.err(USAGE)
  return 2
}
