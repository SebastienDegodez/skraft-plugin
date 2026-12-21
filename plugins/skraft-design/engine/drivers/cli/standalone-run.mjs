import { dirname } from 'node:path'
import { appendFile, mkdir } from 'node:fs/promises'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { createArchitectureForge } from '../../infrastructure/architecture/forge.mjs'
import { createMergedRepository } from '../../infrastructure/architecture/merged-repository.mjs'
import { createIssueHierarchy } from '../../infrastructure/architecture/issue-hierarchy.mjs'
import { createBoard } from '../../infrastructure/architecture/board.mjs'
import { createWorkflowRuns } from '../../infrastructure/architecture/workflow-runs.mjs'
import { createDesignRun } from '../../application/architecture/design-run.mjs'
import { createAgentLoop } from './agent-loop.mjs'
import { createObserve } from '../../application/pipeline/observe-usecase.mjs'
import { createDraftPublication } from '../../application/publish/draft-publication-usecase.mjs'
import { createDecide, HOST_DIALOG } from '../../application/decisions/decide-usecase.mjs'
import { createPrecheck } from '../../application/pipeline/precheck-usecase.mjs'
import { loadConfig } from '../../application/config/bases.mjs'
import { keepConsents } from '../../application/config/local-config.mjs'
import { chosenForge, forgeAdapters } from '../../application/config/forge.mjs'
import { PUBLISH_CONSENT_TEXT } from '../../domain/decisions/questions.mjs'
import { unsettledConsents } from '../../domain/decisions/consents.mjs'
import { checkInCi, draftInCi } from '../../application/architecture/ci-mode.mjs'
import { createCiInstall } from '../../application/architecture/ci-install.mjs'
import { createCiKeep } from '../../application/architecture/ci-keep.mjs'
import { createCiRestore } from '../../application/architecture/ci-restore.mjs'
import { createCiRun } from '../../application/architecture/ci-run.mjs'
import { createCiScope } from '../../application/architecture/ci-scope.mjs'
import { createDesignState } from '../../application/architecture/design-state.mjs'
import { createConductor } from '../../application/architecture/conduct.mjs'
import { createCommentAnswer } from '../../application/decisions/comment-answer-usecase.mjs'

export const runStandalone = async ([operation, encoded], services, console) => {
  try {
    return await callStandalone(operation, encoded, services, console)
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    return unexpected(services, console, error)
  }
}

const callStandalone = async (operation, encoded, services, console) => {
  const args = JSON.parse(encoded)
  const deps = await adaptersFor(services)
  if (!deps.ok) return output(console, deps)
  const outcome = await execute(operation, args, deps.adapters, services, console.err)
  return output(console, outcome)
}

const unexpected = async (services, console, error) => {
  try {
    const adapters = createNodeAdapters({ cwd: services.cwd, pluginRoot: services.pluginFolder() })
    const slug = await adapters.activePipeline.current()
    if (slug === null) return output(console, { status: 'refused', code: 'unexpected-error', reason: 'Unexpected failure before an active run could be opened; no step was approved.' })
    const path = await privateDiagnostic(adapters, slug, error)
    return output(console, { status: 'blocked', slug, code: 'unexpected-error', reason: `Unexpected failure; private diagnostic: ${path}` })
  } catch {
    return output(console, { status: 'refused', code: 'unexpected-log-unwritable', reason: 'Unexpected failure and the private diagnostic log could not be written; no step was approved.' })
  }
}
const privateDiagnostic = async (adapters, slug, error) => {
  const path = adapters.files.location(slug, 'logs/unexpected.log')
  await mkdir(dirname(path), { recursive: true })
  await appendFile(path, `${error instanceof Error ? error.stack : String(error)}\n`)
  return path
}
const output = (console, outcome) => {
  console.out(JSON.stringify(outcome))
  return outcome.ok === false || ['blocked', 'refused'].includes(outcome.status) ? 1 : 0
}

const adaptersFor = async (services) => {
  const adapters = createNodeAdapters({ cwd: services.cwd, pluginRoot: services.pluginFolder(), agentHost: services.host })
  const config = await loadConfig(adapters)
  if (!config.ok) return config
  const { forge } = await chosenForge(adapters, config.config.forge)
  const { codeHost } = await forgeAdapters(adapters, config.config.forge)
  return { ok: true, adapters: { ...adapters, agentHost: services.host, codeHost, architectureForge: createArchitectureForge({ ...adapters, codeHost, forge }),
    issueHierarchy: createIssueHierarchy({ ...adapters, codeHost, forge }),
    board: createBoard({ ...adapters, codeHost, forge }),
    workflowRuns: createWorkflowRuns({ ...adapters, codeHost }),
    architectureRepository: createMergedRepository({ ...adapters, base: mergedBase(codeHost, config.config) }) } }
}

// The branch merged architecture lives on: baseBranch when the configuration names one, else the
// forge's default branch, asked once and only when a run needs it, so a repository with no
// skraft-config.json needs none (#669).
const mergedBase = (codeHost, { baseBranch }) => {
  if (baseBranch) return baseBranch
  let named = null
  return () => (named ??= codeHost.defaultBranch().then((branch) => branch ?? 'main'))
}


const execute = (operation, args, deps, services, log) =>
  dispatchSimple(operation, args, deps, services) ?? executePipeline(operation, args, deps, services, log)

/** The operations that run one use case and hand back its outcome; the pipeline's own run through the loop. */
const SIMPLE = Object.freeze({
  setup: (args, deps) => setup(deps, args),
  answer: (args, deps) => createDecide(deps).decide(args),
  // A person's answer in a dialog a host conductor opened, journaled `host`; step.mjs alone asks it, no MCP tool offers it.
  'host-answer': (args, deps) => createDecide({ ...deps, confirmation: HOST_DIALOG }).decide({ ...args, by: 'host' }),
  // A reply a CI workflow read in the draft; ci-reply.mjs alone asks it, no MCP tool offers it (#662).
  reply: (args, deps) => createCommentAnswer(deps).answer(args),
  // What a CI job ends on; ci-check.mjs alone asks it, no MCP tool offers it (#662).
  'ci-check': (args, deps) => checkInCi(deps),
  // What a CI workflow does with the event that woke it; ci-scope.mjs alone asks it, no MCP tool offers it (#662).
  'ci-scope': (args, deps) => createCiScope(deps).scope(args),
  // The plugin's CI workflow, put in a project; ci-install.mjs alone asks it, no MCP tool offers it (#662).
  'ci-install': (args, deps) => createCiInstall(deps).install(args),
  'ci-keep': (args, deps) => createCiKeep(deps).keep(),
  'ci-restore': (args, deps) => createCiRestore(deps).restore(args),
  // How a CI job starts the host; ci-run.mjs alone asks it, no MCP tool offers it (#662).
  'ci-run': (args, deps) => createCiRun(deps).launch(args),
  // Where the design of an issue stands; ci-design-state.mjs alone asks it, no MCP tool offers it (#662).
  'ci-design-state': (args, deps) => createDesignState(deps).of(args),
  // What the conductor would do of each card in Ready; ci-conduct.mjs alone asks it, no MCP tool offers it (#662).
  'ci-conduct': (args, deps) => createConductor(deps).survey(args),
  // The conductor's workflow, put in a project; ci-conduct-install.mjs alone asks it, no MCP tool offers it (#662).
  'ci-conduct-install': (args, deps) => createConductor(deps).install(args),
  precheck: (args, deps) => createPrecheck(deps).precheck(),
  status: (args, deps) => createObserve(deps).view(),
  draft: (args, deps) => createDraftPublication(deps).publish(),
  report: (args, deps) => createObserve(deps).report(),
})

const dispatchSimple = (operation, args, deps, services) => (Object.hasOwn(SIMPLE, operation) ? SIMPLE[operation](args, deps, services) : null)

// A CI run that comes to wait on a person publishes its draft before it hands back (#662).
const executePipeline = async (operation, args, deps, services, log) => {
  const run = createDesignRun(deps)
  const prepared = operation === 'start' ? await run.start(args) : await run.prepare()
  if (prepared.status !== 'ready') return draftInCi(deps, prepared)
  return draftInCi(deps, await advance(operation, deps, services, log, prepared))
}

const advance = async (operation, deps, services, log, prepared) => {
  const loop = createAgentLoop({ adapters: deps, then: services.then, log })
  const result = await (operation === 'record' ? loop.record() : loop.next())
  return prepared.notice ? { ...result, notice: prepared.notice } : result
}

/**
 * The publication consent, kept in the working copy's skraft-config.local.json, which is never
 * committed; skraft-config.json stays optional (#669), and setup writes none.
 */
const setup = async (deps, args) => {
  await keepConsents(deps.workspace, { pullRequest: args.pullRequest })
  return consentQuestions(deps)
}

const consentQuestions = async (deps) => {
  const effective = await loadConfig(deps)
  if (!effective.ok) return effective
  return { ok: true, questions: unsettledConsents(effective.config.publish, ['pullRequest']).map(({ key }) => ({ key, text: PUBLISH_CONSENT_TEXT, options: ['YES', 'NO'] })) }
}
