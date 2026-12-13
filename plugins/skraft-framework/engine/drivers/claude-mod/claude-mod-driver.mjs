import { createInit } from '../../application/pipeline/init-usecase.mjs'
import { createRunPipeline } from '../../application/pipeline/run-pipeline-usecase.mjs'
import { openActiveRun } from '../../application/pipeline/active-run.mjs'
import { kindOf, PIPELINE } from '../../domain/pipeline/run-kind.mjs'
import { createObserve } from '../../application/pipeline/observe-usecase.mjs'
import { createDecide } from '../../application/decisions/decide-usecase.mjs'
import { createReviewPullRequest } from '../../application/review/review-pull-request-usecase.mjs'
import { createReviewStore, createTrackingStore, REVIEWS_FOLDER } from '../../infrastructure/tracking/tracking-store.mjs'
import { createPluginTemplates } from '../../infrastructure/templates/plugin-templates.mjs'
import { createSystemClock } from '../../infrastructure/clock/system-clock.mjs'
import { createWebCryptoHasher } from '../../infrastructure/crypto/web-crypto-hasher.mjs'
import { createJournalKeys } from '../../infrastructure/crypto/journal-keys.mjs'
import { createWorkspaceFiles } from '../../infrastructure/workspace/workspace-files.mjs'
import { createUserSettings } from '../../infrastructure/settings/user-settings.mjs'
import { createGitSourceControl } from '../../infrastructure/source-control/git-source-control.mjs'
import { createForges } from '../../infrastructure/code-host/forges.mjs'
import { createAgentCatalog } from '../../infrastructure/agents/agent-catalog.mjs'
import { createPluginWorkflows } from '../../infrastructure/workflows/plugin-workflows.mjs'
import { createModCommandRunner } from './mod-processes.mjs'
import { createModFiles, folderEntries } from './mod-files.mjs'
import { createModReviewFolder, createModRunLock, modMakeKey } from './mod-run-lock.mjs'
import { modHome } from './mod-home.mjs'
import { createAgentAnswers, createAgentEfforts, createSpawnAgentRunner } from './agent-runner.mjs'
import { createDialogHuman, refusalReason } from './dialog-human.mjs'
import { parseSkraftCommand, toolRequest } from './command-args.mjs'
import { viewText } from './run-view.mjs'
import { takesInstruction } from '../../domain/decisions/questions.mjs'

/**
 * The Claude Code mod's composition: `/skraft`, the `run_pipeline` tool and the pane's
 * snapshot, over the engine's use cases. The registered module hands it one-line
 * functions on `$` (ModHost); it decides nothing the use cases decide.
 *
 * @typedef {import('./mod-files.mjs').ModFs} ModFs
 * @typedef {import('./agent-runner.mjs').SpawnArgs} SpawnArgs
 * @typedef {import('./agent-runner.mjs').SpawnResult} SpawnResult
 * @typedef {import('./agent-runner.mjs').TurnComplete} TurnComplete
 * @typedef {import('./run-view.mjs').PipelineSnapshot} PipelineSnapshot
 * @typedef {import('./run-view.mjs').AnswerChoice} AnswerChoice
 * @typedef {import('./command-args.mjs').Story} Story
 * @typedef {import('../../application/pipeline/active-run.mjs').RunOutcome} RunOutcome
 * @typedef {{
 *   fs: ModFs,
 *   cwd: () => Promise<string>,
 *   home: () => Promise<string | null>,
 *   pluginRoot: string,
 *   pluginName: string,
 *   spawn: (args: SpawnArgs) => Promise<SpawnResult>,
 *   ask: import('./dialog-human.mjs').AskDialog,
 *   run: import('./mod-processes.mjs').ModRun,
 *   environment: import('./mod-processes.mjs').ModEnvironment,
 *   sessionCostUsd: () => Promise<number | null>,
 *   later: (run: () => void) => void,
 *   every: (ms: number, run: () => void) => { cancel: () => void },
 *   publish: (snapshot: PipelineSnapshot) => Promise<unknown>,
 *   status: (text: string | undefined) => void,
 *   notify: (line: string) => void,
 *   clock?: import('../../application/ports/clock.mjs').Clock,
 * }} ModHost
 *   cwd: `$.session.cwd()`; home: `$.env.get('HOME')`, else `USERPROFILE`, null when neither is set; ask: `$.ui.ask`; run: `$.process.run`; later: `$.clock.after(0, run)`; every: `$.clock.every`; publish: the pane's `$.state`;
 *   status: `$.ui.status`; notify: `$.ui.log` and a toast.
 */

export const PANE_ID = 'skraft-pipeline'
export const PANE_TITLE = 'Skraft'
export const COMMAND = Object.freeze({
  name: 'skraft',
  // Stryker disable next-line StringLiteral: text shown to the host and the model; no engine behaviour reads it
  description: 'Run the skraft pipeline for one story, or show where the active one stands',
  // Stryker disable next-line StringLiteral: text shown to the host and the model; no engine behaviour reads it
  argumentHint: '[<slug> [#issue] [title…] [--base <ref>] [--from-artifacts]] | decide [<key>] <answer> [reason…] | review [--pr] <pull request> [--publish]',
})
export const TOOL = Object.freeze({
  name: 'run_pipeline',
  // Stryker disable StringLiteral: text shown to the host and the model; no engine behaviour reads it
  description:
    'Start or resume the skraft engineering pipeline of this working copy for one story. ' +
    'Returns at once; the run goes on in the background and reports in the Skraft pane. ' +
    'Without a slug it resumes the active pipeline; it never picks a slug itself.',
  // Stryker restore StringLiteral
  inputSchema: Object.freeze({
    type: 'object',
    properties: {
      // Stryker disable StringLiteral: descriptions shown to the model; the types are checked by the tool-input tests
      slug: { type: 'string', description: 'kebab-case feature scope; omit to resume the active pipeline' },
      issue: { type: 'integer', description: 'the story issue number' },
      title: { type: 'string', description: 'the story title' },
      base: { type: 'string', description: 'git ref to diff against instead of the configured base; only for a new slug' },
      fromArtifacts: { type: 'boolean', description: 'start a new slug in DESIGN from the DISCUSS stories already in its tracking folder' },
      // Stryker restore StringLiteral
    },
  }),
})

const LOG_KEPT = 60

/**
 * @typedef {{
 *   answers: import('./agent-runner.mjs').AgentAnswers,
 *   efforts: import('./agent-runner.mjs').AgentEfforts,
 *   running: string | null,
 *   current: Promise<RunOutcome | null>,
 *   log: string[],
 *   publishing: Promise<unknown>,
 * }} DriverState
 *   running: the slug of the run in progress, so that one run goes at a time; current: the
 *   run started last; log: the pane's lines of that run; publishing: the last snapshot sent.
 * @typedef {Awaited<ReturnType<typeof compose>>} ModDeps
 * @typedef {{ slug: string | null, story: Story, base: string | null, fromArtifacts: boolean }} StartRequest
 * @typedef {{ launched: boolean, text: string }} StartAnswer
 */

/** One driver per loaded module: the run it drives and the subagents' answers. */
export const createClaudeModDriver = () => {
  const driver = newDriverState()
  return Object.freeze({
    /** `turn.complete`: a subagent's answer. @param {TurnComplete} turn */
    turnComplete: (turn) => driver.answers.complete(turn),

    /**
     * `turn.step`: the event to pass on. A skraft subagent's step goes out on the effort its dispatch
     * was assigned; the main loop's step, an unknown agent's and a dispatch without effort go on unchanged.
     * @template {{ agentId?: string }} T @param {T} step @returns {T | (T & { effort: string })}
     */
    turnStep: (step) => withEffort(step, driver.efforts.of(step.agentId)),

    /** `/skraft <args>`. @param {ModHost} host @param {unknown} args @returns {Promise<string>} */
    command: (host, args) => fixedOnThrow(answerCommand(driver, host, args)),

    /** An answer button of the pane, pressed. @param {ModHost} host @param {AnswerChoice} choice @returns {Promise<string>} */
    answer: (host, choice) => answerPressed(driver, host, choice),

    /** `mcp__<plugin>__run_pipeline`. @param {ModHost} host @param {Parameters<typeof toolRequest>[0]} input */
    tool: (host, input) => fixedOnThrow(start(driver, host, toolRequest(input))),

    /** Publishes the pane's snapshot of the working copy as it stands. @param {ModHost} host */
    refresh: async (host) => refresh(driver, host, await compose(host)),

    /** The run started last, once it has stopped (null when it could not run). */
    settled: () => driver.current,
  })
}

/** The step with the effort set, or the step itself without one. @template {object} T @param {T} step @param {string | undefined} effort */
const withEffort = (step, effort) => (effort === undefined ? step : { ...step, effort })

/** What the person and the model read of a command or a tool call that threw: never the error's text. */
export const UNEXPECTED_REQUEST = 'skraft: the request stopped on an unexpected error; check that the working copy can be written, then run it again'

/** The answer, or the fixed line when it threw. @param {Promise<string>} answer @returns {Promise<string>} */
const fixedOnThrow = (answer) => answer.catch(() => UNEXPECTED_REQUEST)

/** @returns {DriverState} */
const newDriverState = () => ({
  answers: createAgentAnswers(),
  efforts: createAgentEfforts(),
  running: null,
  current: Promise.resolve(null),
  log: [],
  publishing: Promise.resolve(),
})

/**
 * `~/.skraft/config.json` in the home folder; none without one, and nothing kept there.
 * @param {() => Promise<string | null>} home @param {ReturnType<typeof createModFiles>} files
 * @returns {import('../../application/ports/user-settings.mjs').UserSettings}
 */
const userSettingsOf = (home, files) => Object.freeze({
  read: async () => {
    const folder = await home()
    return folder === null ? null : createUserSettings({ files, home: folder }).read()
  },
  write: async (/** @type {string} */ text) => {
    const folder = await home()
    if (folder !== null) await createUserSettings({ files, home: folder }).write(text)
  },
})

/** @param {ModHost} host */
const compose = async (host) => {
  const files = createModFiles(host.fs, { run: host.run })
  const root = await workingCopyOf(host)
  return {
    ...trackingPorts(files, root),
    ...sessionPorts(host, files, root),
    ...pluginPorts(files, host.pluginRoot, root),
    hasher: createWebCryptoHasher(),
    ...configurationPorts(host, files, root),
    ...gitPorts(createModCommandRunner({ run: host.run, root, environment: host.environment })),
  }
}

/**
 * The working copy the session is in, read at each request: the top of its Git repository, never
 * the subfolder a Bash `cd` of the conversation moved `$.session.cwd()` to (measured on Claude Code
 * 2.1.316); the session's folder itself outside a repository. `--show-cdup` keeps the folder's own
 * spelling, where `--show-toplevel` would resolve its links.
 * @param {ModHost} host @returns {Promise<string>}
 */
const workingCopyOf = async (host) => {
  const cwd = await host.cwd()
  const { stdout } = await createModCommandRunner({ run: host.run, root: cwd }).run({ argv: ['git', 'rev-parse', '--show-cdup'], cwd })
  return parentFolder(cwd, stdout.split(/[\\/]/).filter((part) => part === '..').length)
}

/** The folder `levels` above the path, `/` or `\\` separated. @param {string} path @param {number} levels @returns {string} */
const parentFolder = (path, levels) => (levels === 0 ? path : parentFolder(path.replace(/[\\/][^\\/]*$/, ''), levels - 1))

/**
 * This session's lease on the pipeline and on the pull request reviews, the timer that renews
 * them, the clock.
 * @param {ModHost} host @param {ReturnType<typeof createModFiles>} files @param {string} root
 */
const sessionPorts = (host, files, root) => ({
  runLock: createModRunLock({ files, run: host.run, pluginRoot: host.pluginRoot, root }),
  reviewLock: createModRunLock({ files, run: host.run, pluginRoot: host.pluginRoot, root, folder: REVIEWS_FOLDER }),
  reviewFolder: createModReviewFolder({ files, run: host.run, pluginRoot: host.pluginRoot, root }),
  timer: timerOf(host),
  clock: host.clock ?? createSystemClock(),
})

/**
 * The Timer port on `$.clock.every`.
 * @param {ModHost} host @returns {import('../../application/ports/timer.mjs').Timer}
 */
const timerOf = (host) => Object.freeze({
  every: (ms, run) => {
    const timer = host.every(ms, () => void run())
    return () => timer.cancel()
  },
})

/**
 * The working copy's files, and what the home folder keeps: the developer's configuration, the
 * journal keys.
 * @param {ModHost} host @param {ReturnType<typeof createModFiles>} files @param {string} root
 */
const configurationPorts = (host, files, root) => {
  const home = modHome(host)
  return {
    workspace: createWorkspaceFiles({ files, root, list: folderEntries(host.fs, host.run) }),
    userSettings: userSettingsOf(home, files),
    journalKeys: createJournalKeys({ files, home, makeKey: modMakeKey({ run: host.run, pluginRoot: host.pluginRoot }) }),
  }
}

/** @param {ReturnType<typeof createModFiles>} files @param {string} root */
const trackingPorts = (files, root) => {
  const tracking = createTrackingStore({ files, root })
  const reviews = createReviewStore({ files, root })
  return { journal: tracking.journal, activePipeline: tracking.activePipeline, files: tracking.files, reviewJournal: reviews.journal, reviewFiles: reviews.files }
}

/** What the plugin ships: templates, workflows, agents. @param {ReturnType<typeof createModFiles>} files @param {string} pluginRoot @param {string} root */
const pluginPorts = (files, pluginRoot, root) => ({
  templates: createPluginTemplates({ files, pluginRoot }),
  workflowSource: createPluginWorkflows({ files, pluginRoot }),
  agentCatalog: createAgentCatalog({ files, pluginRoot, root, host: 'claude-code' }),
})

/** @param {ReturnType<typeof createModCommandRunner>} commandRunner */
const gitPorts = (commandRunner) => ({
  commandRunner,
  sourceControl: createGitSourceControl({ commandRunner }),
  forges: createForges({ commandRunner }),
})

/** The pane's snapshot, published in order. @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps */
const refresh = (driver, host, deps) => {
  driver.publishing = driver.publishing
    .then(async () => host.publish({ view: await createObserve(deps).view(), log: [...driver.log], live: driver.running !== null }))
    .catch(() => undefined)
  return driver.publishing
}

/** The AgentRunner on `$.agent.spawn`, which also hands each subagent's effort to `turn.step`. @param {DriverState} driver @param {ModHost} host */
const runnerOf = (driver, host) => createSpawnAgentRunner({ spawn: host.spawn, answers: driver.answers, efforts: driver.efforts, pluginName: host.pluginName, sessionCostUsd: host.sessionCostUsd })

/** @param {DriverState} driver @param {string} line */
const remember = (driver, line) => { driver.log = [...driver.log, line].slice(-LOG_KEPT) }

/**
 * RunPipeline's ports for this host: the tracking folder, the spawn runner, the pane.
 * @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @param {string | null} slug
 */
const pipelineOf = (driver, host, deps, slug) => createRunPipeline({
  ...deps,
  agentRunner: runnerOf(driver, host),
  human: createDialogHuman({ ask: host.ask }),
  progress: progressOf(driver, host, deps, slug),
})

/** The pane follows the run: the phase in the status, each line in the log. @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @param {string | null} slug */
const progressOf = (driver, host, deps, slug) => ({
  phase: (/** @type {string} */ phase) => {
    host.status(`skraft ${slug} · ${phase}`)
    void refresh(driver, host, deps)
  },
  log: (/** @type {string} */ message) => {
    remember(driver, message)
    void refresh(driver, host, deps)
  },
})

/** @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @param {string} slug */
const drive = async (driver, host, deps, slug) => {
  const { outcome, line } = await runToEnd(driver, host, deps, slug)
  driver.running = null
  remember(driver, line)
  await refresh(driver, host, deps)
  host.status(undefined)
  host.notify(line)
  return outcome
}

/** What the person reads of a run that threw: never the error's text. */
const UNEXPECTED_RUN = 'the run stopped on an unexpected error; run it again to resume it from its journal'

/** The run's outcome and the line that tells it, an error included. @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @param {string} slug */
const runToEnd = async (driver, host, deps, slug) => {
  /** @type {{ outcome: RunOutcome | null, line: string }} */
  const ended = { outcome: null, line: '' }
  try {
    ended.outcome = await pipelineOf(driver, host, deps, slug).run({ slug, kinds: CONDUCTED })
    ended.line = outcomeText(ended.outcome)
  } catch {
    ended.line = `skraft ${slug}: error — ${UNEXPECTED_RUN}`
  }
  return ended
}

/** @param {DriverState} driver @param {ModHost} host @param {unknown} args @returns {Promise<string>} */
const answerCommand = async (driver, host, args) => {
  const request = parseSkraftCommand(args)
  if (request.command === 'run') return start(driver, host, request)
  if (request.command === 'decide') return decide(driver, host, request)
  if (request.command === 'review') return review(driver, host, request)
  return viewText(await createObserve(await compose(host)).view())
}

/**
 * Records the answer, then resumes the active pipeline, which acts on it.
 * @param {DriverState} driver @param {ModHost} host
 * @param {{ key: string | null, answer: string | null, reason: string | null }} decision
 */
const decide = async (driver, host, decision) => {
  const deps = await compose(host)
  return recordThenResume(driver, host, { deps, confirmation: undefined }, await typedDecision(deps, decision))
}

/**
 * The words typed after the key of a question that takes an instruction are all its instruction:
 * an option counts only typed alone. Any other question takes the first word as its answer, the rest as its reason.
 * @param {ModDeps} deps @param {{ key: string | null, answer: string | null, reason: string | null }} decision
 */
const typedDecision = async (deps, { key, answer, reason }) => {
  const waiting = (await createObserve(deps).view()).question
  const instructed = waiting !== null && takesInstruction(waiting.kind) && (key === null || key === waiting.key) && reason !== null
  return instructed ? { key, answer: `${answer} ${reason}`, reason: null } : { key, answer, reason }
}

/**
 * @param {DriverState} driver @param {ModHost} host
 * @param {{ deps: ModDeps, confirmation: import('../../application/ports/decision-confirmation.mjs').DecisionConfirmation | undefined }} decider
 *   confirmation: undefined for a typed `/skraft decide`
 * @param {{ key: string | null, answer: string | null, reason: string | null }} decision
 */
const recordThenResume = async (driver, host, { deps, confirmation }, decision) => {
  const outcome = await createDecide({ ...deps, confirmation }).decide(decision)
  if (!outcome.ok) return `skraft: not recorded — ${outcome.reason}`
  return `${outcome.reason}\n${await start(driver, host, { slug: null, story: null, base: null, fromArtifacts: false })}`
}

/** A button of the pane is pressed by a person, in the host's own interface. */
const PRESSED = Object.freeze({ by: 'host', confirm: async () => /** @type {const} */ ({ ok: true }) })

export const PRESS_WHILE_RUNNING = 'skraft is running; answer in its dialog'
export const PRESS_FAILED = 'skraft: the answer could not be recorded; answer with /skraft decide'

/**
 * A pressed answer button, refused while a run drives (its own dialog asks); what it came to,
 * or a fixed line when it failed, goes to the host's log.
 * @param {DriverState} driver @param {ModHost} host @param {AnswerChoice} choice @returns {Promise<string>}
 */
const answerPressed = async (driver, host, choice) => {
  const text = driver.running === null ? await recordPressed(driver, host, choice).catch(() => PRESS_FAILED) : PRESS_WHILE_RUNNING
  host.notify(text)
  return text
}

/**
 * A refusal asks its reason first; the answer is recorded as pressed, then the run resumes.
 * @param {DriverState} driver @param {ModHost} host @param {AnswerChoice} choice @returns {Promise<string>}
 */
const recordPressed = async (driver, host, { question, answer }) => {
  const deps = await compose(host)
  const reason = await pressedReason(host, deps, question, answer)
  return recordThenResume(driver, host, { deps, confirmation: PRESSED }, { key: question, answer, reason })
}

/**
 * The reason a refusal pressed for the question the run waits on needs, typed in a dialog; null
 * for any other answer, and when the person gives none (Decide then refuses the refusal).
 * @param {ModHost} host @param {ModDeps} deps @param {string} key @param {string} answer
 */
const pressedReason = async (host, deps, key, answer) => {
  const waiting = (await createObserve(deps).view()).question
  if (waiting?.key !== key || !waiting.refusals.includes(answer)) return null
  return refusalReason(host.ask, answer, waiting.header)
}

/**
 * One run at a time: the request holds the driver until its run is launched or turned down.
 * @param {DriverState} driver @param {ModHost} host @param {StartRequest} request @returns {Promise<string>}
 */
const start = async (driver, host, request) => {
  if (driver.running !== null) return `skraft is already running ${driver.running}; see the Skraft pane.`
  driver.running = request.slug ?? 'the active pipeline'
  let launched = false
  try {
    const answer = await startHeld(driver, host, request)
    launched = answer.launched
    return answer.text
  } finally {
    if (!launched) driver.running = null
  }
}

/** A named slug is initialised first. @param {DriverState} driver @param {ModHost} host @param {StartRequest} request @returns {Promise<StartAnswer>} */
const startHeld = async (driver, host, { slug, story, base, fromArtifacts }) => {
  const deps = await compose(host)
  if (slug === null) return resumeActive(driver, host, deps)
  const initialised = await createInit(deps).init({ slug, story, base, fromArtifacts })
  if (!initialised.ok) return notLaunched(`skraft ${slug}: not started — ${initialised.reason}`)
  return launch(driver, host, deps, slug)
}

/** The run kinds the mod conducts: a design or a delivery goes on through the skraft MCP server or the command line. */
const CONDUCTED = Object.freeze([PIPELINE])

/**
 * Without a slug: the active pipeline, or RunPipeline's answer when there is none or when the mod
 * does not conduct its kind, given at once.
 * @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @returns {Promise<StartAnswer>}
 */
const resumeActive = async (driver, host, deps) => {
  const active = await deps.activePipeline.current()
  if (active === null || !(await conducted(deps, active))) return notLaunched(outcomeText(await pipelineOf(driver, host, deps, null).run({ kinds: CONDUCTED })))
  return launch(driver, host, deps, active)
}

/** Whether the mod conducts the active run, by the kind its journal opens with; a journal that does not open says why itself. @param {ModDeps} deps @param {string} slug */
const conducted = async (deps, slug) => {
  const opened = await openActiveRun(deps, slug)
  return !opened.ok || CONDUCTED.includes(kindOf(opened.journal.events[0]))
}

/** Clears the pane and drives the run in the background. @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @param {string} slug @returns {Promise<StartAnswer>} */
const launch = async (driver, host, deps, slug) => {
  driver.running = slug
  driver.log = []
  await refresh(driver, host, deps)
  host.later(() => { driver.current = drive(driver, host, deps, slug) })
  return { launched: true, text: `skraft ${slug} started — progress in the Skraft pane.` }
}

/** How `/skraft review` is typed. */
const REVIEW_USAGE = 'skraft: /skraft review <pull request number> [--publish]'

/**
 * `/skraft review <number> [--publish]`: the review runs in the background, one run at a time,
 * its lenses spawned together; the pane shows its lines, the end is notified.
 * @param {DriverState} driver @param {ModHost} host @param {{ number: number | null, publish: boolean }} request
 * @returns {Promise<string>}
 */
const review = async (driver, host, { number, publish }) => {
  if (number === null) return REVIEW_USAGE
  if (driver.running !== null) return `skraft is already running ${driver.running}; see the Skraft pane.`
  driver.running = `review #${number}`
  try {
    return await launchReview(driver, host, { number, publish })
  } catch {
    driver.running = null
    return `skraft review #${number}: not started — ${UNEXPECTED_REVIEW}`
  }
}

/** Clears the pane and drives the review in the background. @param {DriverState} driver @param {ModHost} host @param {{ number: number, publish: boolean }} request */
const launchReview = async (driver, host, { number, publish }) => {
  driver.log = []
  const deps = await compose(host)
  host.later(() => { driver.current = driveReview(driver, host, deps, { number, publish }) })
  return `skraft review #${number} started — progress in the Skraft pane.`
}

/** What the person reads of a review that threw: never the error's text. */
const UNEXPECTED_REVIEW = 'the review stopped on an unexpected error; run it again to resume it from its journal'

/**
 * @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @param {{ number: number, publish: boolean }} request
 * @returns {Promise<any>}
 */
const driveReview = async (driver, host, deps, { number, publish }) => {
  const { outcome, line } = await reviewToEnd(driver, host, deps, { number, publish })
  remember(driver, line)
  host.notify(line)
  await refresh(driver, host, deps)
  return outcome
}

/**
 * The review's outcome and the line that tells it; an error is a fixed line, and the driver is
 * free again whatever happened.
 * @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps @param {{ number: number, publish: boolean }} request
 * @returns {Promise<{ outcome: any, line: string }>}
 */
const reviewToEnd = async (driver, host, deps, { number, publish }) => {
  try {
    const outcome = await reviewOf(driver, host, deps).review({ number, publish, workingCopyName: folderName(await workingCopyOf(host)) })
    return { outcome, line: `skraft review #${number}: ${outcome.status}${outcome.code ? ` (${outcome.code})` : ''} — ${outcome.reason}` }
  } catch {
    return { outcome: null, line: `skraft review #${number}: error — ${UNEXPECTED_REVIEW}` }
  } finally {
    driver.running = null
  }
}

/** The last part of a path, `/` or `\\` separated. @param {string} path */
const folderName = (path) => /** @type {string} */ (path.split(/[\\/]/).filter(Boolean).at(-1))

/** ReviewPullRequest's ports for this host. @param {DriverState} driver @param {ModHost} host @param {ModDeps} deps */
const reviewOf = (driver, host, deps) => createReviewPullRequest({
  ...deps,
  agentRunner: runnerOf(driver, host),
  human: createDialogHuman({ ask: host.ask }),
  progress: progressOf(driver, host, deps, null),
})

/** @param {string} text @returns {StartAnswer} */
const notLaunched = (text) => ({ launched: false, text })

/** @param {RunOutcome} outcome */
export const outcomeText = ({ slug, status, code, reason }) =>
  `skraft${slug ? ` ${slug}` : ''}: ${status}${code ? ` (${code})` : ''} — ${reason}`
