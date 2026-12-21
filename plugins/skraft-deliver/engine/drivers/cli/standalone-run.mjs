import { basename, dirname, join } from 'node:path'
import { appendFile, mkdir } from 'node:fs/promises'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { createArchitectureForge } from '../../infrastructure/architecture/forge.mjs'
import { createMergedRepository } from '../../infrastructure/architecture/merged-repository.mjs'
import { createMergeMessages } from '../../infrastructure/review/merge-messages.mjs'
import { createDeliveryRun } from '../../application/architecture/delivery-run.mjs'
import { checkInCi, draftInCi } from '../../application/architecture/ci-mode.mjs'
import { createCiInstall } from '../../application/architecture/ci-install.mjs'
import { createCiKeep } from '../../application/architecture/ci-keep.mjs'
import { createCiRestore } from '../../application/architecture/ci-restore.mjs'
import { createCiRun } from '../../application/architecture/ci-run.mjs'
import { createCiScope } from '../../application/architecture/ci-scope.mjs'
import { createPullRequestTests } from '../../application/review/pull-request-tests.mjs'
import { createWeakenedScenarios } from '../../application/review/weakened-scenarios.mjs'
import { createKeptMessages } from '../../application/review/kept-messages.mjs'
import { createCommentAnswer } from '../../application/decisions/comment-answer-usecase.mjs'
import { createDraftPublication } from '../../application/publish/draft-publication-usecase.mjs'
import { createAgentLoop } from './agent-loop.mjs'
import { createObserve } from '../../application/pipeline/observe-usecase.mjs'
import { createDecide, HOST_DIALOG } from '../../application/decisions/decide-usecase.mjs'
import { createPrecheck } from '../../application/pipeline/precheck-usecase.mjs'
import { createConfigureComponents } from '../../application/config/configure-components-usecase.mjs'
import { loadConfig } from '../../application/config/bases.mjs'
import { chosenForge, forgeAdapters } from '../../application/config/forge.mjs'
import { keepConsents } from '../../application/config/local-config.mjs'
import { CONFIG_FILE } from '../../domain/config/skraft-config.mjs'
import { CONSENT_TEXT, PUBLISH_CONSENT_TEXT } from '../../domain/decisions/questions.mjs'
import { unsettledConsents } from '../../domain/decisions/consents.mjs'
import { isFrontend } from '../../domain/reporting/visuals.mjs'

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
    const path = slug === null ? join(services.cwd, '.copilot-tracking', 'skraft-deliver-diagnostics', 'logs', 'unexpected.log') : adapters.files.location(slug, 'logs/unexpected.log')
    await privateDiagnostic(path, error)
    if (slug === null) return output(console, { status: 'refused', code: 'unexpected-error', reason: `Unexpected failure before an active run could be opened; private diagnostic: ${path}` })
    return output(console, { status: 'blocked', slug, code: 'unexpected-error', reason: `Unexpected failure; private diagnostic: ${path}` })
  } catch {
    return output(console, { status: 'refused', code: 'unexpected-log-unwritable', reason: 'Unexpected failure and the private diagnostic log could not be written; no step was approved.' })
  }
}
const privateDiagnostic = async (path, error) => {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  await appendFile(path, `${error instanceof Error ? error.stack : String(error)}\n`, { mode: 0o600 })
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
  return { ok: true, adapters: { ...adapters, agentHost: services.host, testLog: services.testLog, launcher: adapters.repl.launcher, codeHost, architectureForge: createArchitectureForge({ ...adapters, codeHost, forge }),
    mergeMessages: createMergeMessages({ ...adapters, codeHost, forge }),
    architectureRepository: createMergedRepository({ ...adapters, base: config.config.baseBranch ?? 'main' }) } }
}

const execute = (operation, args, deps, services, log) => (Object.hasOwn(SIMPLE, operation) ? SIMPLE[operation](args, deps, services) : executePipeline(operation, args, deps, services, log))

/** The operations that run one use case and hand back its outcome; the pipeline's own run through the loop. */
const SIMPLE = Object.freeze({
  setup: (args, deps, services) => setup(deps, services, args),
  answer: (args, deps) => createDecide(deps).decide(args),
  // A person's answer in a dialog a host conductor opened, journaled `host`; step.mjs alone asks it, no MCP tool offers it.
  'host-answer': (args, deps) => createDecide({ ...deps, confirmation: HOST_DIALOG }).decide({ ...args, by: 'host' }),
  // A reply a CI workflow read in a comment; ci-reply.mjs alone asks it, no MCP tool offers it (#662).
  reply: (args, deps) => createCommentAnswer(deps).answer(args),
  // What a CI job ends on; ci-check.mjs alone asks it, no MCP tool offers it (#662).
  'ci-check': (args, deps) => checkInCi(deps),
  // What a CI workflow does with the event that woke it; ci-scope.mjs alone asks it, no MCP tool offers it (#662).
  'ci-scope': (args, deps) => createCiScope(deps).scope(args),
  // The plugin's CI workflow, put in a project; ci-install.mjs alone asks it, no MCP tool offers it (#662).
  'ci-install': (args, deps) => createCiInstall(deps).install(args),
  // A pull request's tests, run on it then on its base; ci-pr-tests.mjs alone asks it, no MCP tool offers it (#662).
  'ci-pr-tests': (args, deps) => createPullRequestTests(deps).check(args),
  // Its workflow, put in a project; ci-pr-tests-install.mjs alone asks it, no MCP tool offers it (#662).
  'ci-pr-tests-install': (args, deps) => createPullRequestTests(deps).install(args),
  // The scenarios a pull request weakens; ci-pr-scenarios.mjs alone asks it, no MCP tool offers it (#662).
  'ci-pr-scenarios': (args, deps) => createWeakenedScenarios(deps).check(args),
  // The messages a merge keeps; ci-pr-messages.mjs alone asks it, no MCP tool offers it (#662).
  'ci-pr-messages': (args, deps) => createKeptMessages(deps).check(args),
  // Its workflow, put in a project; ci-pr-messages-install.mjs alone asks it, no MCP tool offers it (#662).
  'ci-pr-messages-install': (args, deps) => createKeptMessages(deps).install(args),
  'ci-keep': (args, deps) => createCiKeep(deps).keep(),
  'ci-restore': (args, deps) => createCiRestore(deps).restore(args),
  // How a CI job starts the host; ci-run.mjs alone asks it, no MCP tool offers it (#662).
  'ci-run': (args, deps) => createCiRun(deps).launch(args),
  precheck: (args, deps) => createPrecheck(deps).precheck(),
  status: (args, deps) => createObserve(deps).view(),
  draft: (args, deps) => createDraftPublication(deps).publish(),
  report: (args, deps) => createObserve(deps).report(),
})

// A CI delivery that comes to wait on a person asks in a comment before it hands back (#662).
const executePipeline = async (operation, args, deps, services, log) => {
  const run = createDeliveryRun(deps)
  const prepared = operation === 'start' ? await run.start(args) : await run.prepare()
  if (prepared.status !== 'ready') return draftInCi(deps, prepared)
  return draftInCi(deps, await advance(operation, deps, services, log, prepared))
}

const advance = async (operation, deps, services, log, prepared) => {
  const loop = createAgentLoop({ adapters: deps, then: services.then, log })
  const result = await (operation === 'record' ? loop.record() : loop.next())
  return prepared.notice ? { ...result, notice: prepared.notice } : result
}

const setup = async (deps, services, args) => {
  const configured = await createConfigureComponents(deps).configure({ workingCopyName: basename(services.cwd) })
  if (!configured.ok) return configured
  await keepConsents(deps.workspace, args)
  await configureBdd(deps, args.bdd)
  return configuredResult(deps, configured)
}

const configureBdd = async (deps, bdd) => {
  if (bdd === undefined) return
  const config = JSON.parse(await deps.workspace.read(CONFIG_FILE))
  if (config.components.every((component) => component.bdd != null)) return
  config.components = config.components.map((component) => ({ ...component, bdd: component.bdd ?? bdd }))
  await deps.workspace.write(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`)
}

const configuredResult = async (deps, configured) => {
  const effective = await loadConfig(deps)
  if (!effective.ok) return effective
  return { ...configured, questions: unsettledConsents(effective.config.publish, ['pullRequest', ...(effective.config.components.some(isFrontend) ? ['visuals'] : [])]).map(({ key }) => ({
    key, text: key === 'pullRequest' ? PUBLISH_CONSENT_TEXT : CONSENT_TEXT, options: ['YES', 'NO'],
  })) }
}
