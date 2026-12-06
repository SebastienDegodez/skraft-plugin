#!/usr/bin/env node
// Copilot host probe: measures, through a headless SDK host and without any model call unless
// --agent-calls or --incident-session is given, the host behaviours the skraft-pipeline driver relies on. Each check is linked to the issue it measures
// (a comment with the result) or, for a requirement, opens an issue when it fails.
//
//   node eng/host-probe/copilot-probe.mjs [--sdk <copilot-sdk dir>] [--copilot <copilot binary>]
//        [--out <dir>] [--report-issues [--dry-run]] [--repo owner/name] [--keep] [--agent-calls] [--incident-session]
import { spawnSync } from 'node:child_process'
import { get as httpGet } from 'node:http'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { homedir, platform, release, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { PROBE_CANVAS, PROBE_CANVAS_QUERY, PROBE_COMMAND, PROBE_PRELOAD, INCIDENT_SLUG, QUESTION_KEY, QUESTION_SLUG, questionEvents, writeCanvasPlugin, writeCommandPlugin, writeHooksWitnessPlugin, writeIsolationPlugins, writeIncidentRepo, writeProbePlugins, writeQuestionRepo } from './fixtures.mjs'
import { DEFAULT_REPO, reportToGitHub } from './issues.mjs'
import { mergePatch } from '../../plugins/skraft-framework/engine/domain/config/merge-patch.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
/** How long the probe waits: an RPC, extensions to offer their tools, a workflow, a host to settle. */
export const DEFAULT_TIMINGS = Object.freeze({ rpc: 30_000, tools: 45_000, isolationTools: 20_000, workflow: 90_000, poll: 1000, settle: 1000 })
let T = DEFAULT_TIMINGS
const TERMINAL = new Set(['completed', 'halted', 'paused', 'cancelled', 'error'])

// ---------------------------------------------------------------------------------------------
// Small helpers around the session

const messageOf = (error) => String(error?.message ?? error)

const withTimeout = (promise, ms, label) => {
  let timer
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label}: no answer within ${ms} ms`)), ms) })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms))

const parseJson = (text) => {
  try { return JSON.parse(text) } catch { return null }
}

/** The text of a tool result, which the host gives as a string or an expanded object. */
export const toolText = (result) => (typeof result === 'string' ? result : result?.textResultForLlm ?? '')

/** Names of the session's current tools, after asking the host to (re)initialise them. */
const currentTools = async (session) => {
  try { await withTimeout(session.rpc.tools.initializeAndValidate(), T.rpc, 'tools.initializeAndValidate') } catch { /* measured by the tool list below */ }
  const metadata = await withTimeout(session.rpc.tools.getCurrentMetadata(), T.rpc, 'tools.getCurrentMetadata')
  return new Set((metadata?.tools ?? []).map((tool) => tool.name))
}

/** Polls until every wanted tool is offered or the time is up; returns the wanted ones found. */
const waitForTools = async (session, wanted, ms = T.tools) => {
  const deadline = Date.now() + ms
  let found = new Set()
  for (;;) {
    const names = await currentTools(session).catch(() => new Set())
    found = new Set(wanted.filter((name) => names.has(name)))
    if (found.size === wanted.length || Date.now() >= deadline) return found
    await sleep(T.poll)
  }
}

const execTool = async (session, name, args = {}) => {
  try {
    const result = await withTimeout(session.rpc.tools.execute({ name, arguments: args }), T.workflow, `tools.execute ${name}`)
    return { ok: true, type: typeof result === 'string' ? 'success' : result?.resultType ?? null, text: toolText(result) }
  } catch (error) {
    return { ok: false, error: messageOf(error) }
  }
}

/** Starts a workflow and follows it to a terminal state. */
const runWorkflow = async (session, name, args) => {
  let envelope
  try {
    envelope = await withTimeout(session.rpc.workflow.run({ name, args }), T.rpc, `workflow.run ${name}`)
  } catch (error) {
    return { status: 'rpc-error', error: messageOf(error) }
  }
  const deadline = Date.now() + T.workflow
  while (!TERMINAL.has(envelope?.status) && Date.now() < deadline) {
    await sleep(T.poll)
    try { envelope = await withTimeout(session.rpc.workflow.getRun({ runId: envelope.runId }), T.rpc, 'workflow.getRun') } catch (error) { return { status: 'rpc-error', error: messageOf(error) } }
  }
  return TERMINAL.has(envelope?.status) ? envelope : { ...envelope, status: 'timeout' }
}

const setWorkingDirectory = (session, workingDirectory) =>
  withTimeout(session.rpc.metadata.setWorkingDirectory({ workingDirectory }), T.rpc, 'metadata.setWorkingDirectory')

/** What the host's handler types into a text field it accepts. */
const PROBE_INSTRUCTION = 'skraft probe instruction'

/** A host-side elicitation handler that records each request and answers as `answers.mode` says. */
const elicitationRecorder = () => {
  const answers = { mode: 'decline', calls: [] }
  const handler = (context) => {
    const properties = context?.requestedSchema?.properties ?? {}
    answers.calls.push({ message: context?.message ?? null, fields: Object.keys(properties), options: properties.selection?.enum ?? null })
    if (answers.mode !== 'accept') return { action: 'decline' }
    if ('confirmed' in properties) return { action: 'accept', content: { confirmed: true } }
    if ('selection' in properties) return { action: 'accept', content: { selection: properties.selection?.enum?.[0] } }
    if ('value' in properties) return { action: 'accept', content: { value: PROBE_INSTRUCTION } }
    return { action: 'accept', content: {} }
  }
  return { answers, handler }
}

const permissionHandler = (sdk) => async (request, invocation) => {
  if (typeof sdk.approveAll === 'function') {
    try { return await sdk.approveAll(request, invocation) } catch { /* managed settings: fall through */ }
  }
  return { kind: 'approve-once' }
}

const check = (fields) => ({ verdict: 'inconclusive', observed: {}, ...fields })

// ---------------------------------------------------------------------------------------------
// Checks: probe extensions (layout, directory, confirmation, throwing workflow)

const probeChecks = async ({ sdk, client, dirs, agentCalls }) => {
  const checks = []
  const { answers, handler } = elicitationRecorder()
  const session = await client.createSession({
    ...dirs.session, workingDirectory: dirs.repoA, pluginDirectories: [dirs.plugins.agent, dirs.plugins.legacy], requestExtensions: true,
    onPermissionRequest: permissionHandler(sdk), onElicitationRequest: handler,
  })
  try {
    const found = await waitForTools(session, ['skraft_probe_state_a', 'skraft_probe_state_l'])
    let extensions = null
    try { extensions = (await withTimeout(session.rpc.extensions.list(), T.rpc, 'extensions.list'))?.extensions?.map(({ name, status }) => ({ name, status })) } catch (error) { extensions = messageOf(error) }
    checks.push(check({
      id: 'extension-loads-agent-plugins',
      expected: "Une extension sous `com.github.copilot/extensions/<dir>/`, avec un `plugin.json` racine Agent Plugins (la disposition de skraft-framework), est chargée.",
      verdict: found.has('skraft_probe_state_a') ? 'pass' : 'fail',
      observed: { toolOffered: found.has('skraft_probe_state_a'), extensions },
      title: "V2 — Copilot ne charge pas une extension placée sous com.github.copilot/extensions/",
      labels: ['bug', 'gain:reliability'],
      body: "La sonde ne voit pas l'outil d'une extension placée comme celle de skraft-framework (`plugin.json` racine Agent Plugins, extension sous `com.github.copilot/extensions/<dir>/extension.mjs`). Le workflow `skraft-pipeline` et `skraft_decide` ne seraient donc pas disponibles sous Copilot. Correctif : un seul emplacement qui charge, celui que la sonde mesure conforme (`extension-loads-claude-plugin`), et un smoke en CI.",
    }))
    checks.push(check({
      id: 'extension-loads-claude-plugin',
      expected: 'Une extension sous `extensions/<dir>/`, avec un manifeste `.claude-plugin/plugin.json`, est chargée.',
      verdict: found.has('skraft_probe_state_l') ? 'pass' : 'fail',
      observed: { toolOffered: found.has('skraft_probe_state_l') },
    }))
    const suffix = found.has('skraft_probe_state_a') ? 'a' : found.has('skraft_probe_state_l') ? 'l' : null
    if (suffix === null) return { checks, layout: null }
    checks.push(...await cwdAfterCd(session, suffix, dirs))
    checks.push(...await confirmChecks(session, suffix, answers))
    checks.push(...await askChecks(session, suffix, answers))
    checks.push(await throwingWorkflow(session, suffix))
    checks.push(await undeclaredPhase(session, suffix))
    checks.push(...await refusalChecks({ session, suffix, client, agentCalls }))
    checks.push(await preloadCheck({ session, suffix, agentCalls }))
    return { checks, layout: suffix === 'a' ? 'agent-plugins' : 'claude-plugin' }
  } finally {
    await session.disconnect?.().catch(() => undefined)
  }
}

const cwdAfterCd = async (session, suffix, dirs) => {
  const tool = `skraft_probe_state_${suffix}`
  const before = parseJson((await execTool(session, tool)).text)
  try { await setWorkingDirectory(session, dirs.repoB) } catch (error) { return [check({ id: 'cwd-after-cd', issue: 245, observed: { error: messageOf(error) }, expected: CWD_EXPECTED }), check({ id: 'snapshot-working-directory', ...SNAPSHOT, observed: { error: messageOf(error) } })] }
  await sleep(T.settle)
  await currentTools(session).catch(() => undefined)
  const after = parseJson((await execTool(session, tool)).text)
  const [a, b] = [await realpath(dirs.repoA), await realpath(dirs.repoB)]
  const real = async (path) => (typeof path === 'string' ? realpath(path).catch(() => path) : path)
  const processCwd = await real(after?.processCwd)
  const tracked = await real(after?.tracked)
  const snapshots = [await real(before?.snapshot), await real(after?.snapshot)]
  return [check({
    id: 'cwd-after-cd', issue: 245, expected: CWD_EXPECTED,
    verdict: after === null ? 'inconclusive' : processCwd === a && tracked === b ? 'pass' : 'fail',
    observed: { atLoad: before?.atLoad ?? null, processCwdAfter: processCwd ?? null, trackedAfter: tracked ?? null, repoA: a, repoB: b },
  }), check({
    id: 'snapshot-working-directory', ...SNAPSHOT,
    verdict: before === null || after === null ? 'inconclusive' : snapshots[0] === a && snapshots[1] === b ? 'pass' : 'fail',
    observed: { atLoad: snapshots[0] ?? null, afterCd: snapshots[1] ?? null, repoA: a, repoB: b },
  })]
}
const SNAPSHOT = Object.freeze({
  expected: "`session.rpc.metadata.snapshot().workingDirectory` donne le répertoire de la session : le premier dépôt au join, le second après `setWorkingDirectory`. Le pilote en tire le répertoire de départ de son suivi (#245).",
  title: 'V2 — le répertoire de session au join ne se lit pas par metadata.snapshot', labels: ['bug', 'gain:reliability'],
  body: "Le pilote Copilot (`drivers/copilot-workflow/register.mjs`) amorce son suivi du répertoire de session par `session.rpc.metadata.snapshot().workingDirectory`, avant tout `session.context_changed`. La sonde ne lit pas ce répertoire : un run ou une décision serait refusé (`no-directory`) tant que la session n'a pas changé de répertoire.",
})
const CWD_EXPECTED = "Après `session.metadata.setWorkingDirectory` vers un second dépôt, `process.cwd()` de l'extension reste le premier, et `session.context_changed` porte le second (ce que dit l'issue)."

const confirmChecks = async (session, suffix, answers) => {
  const tool = `skraft_probe_confirm_${suffix}`
  const state = parseJson((await execTool(session, `skraft_probe_state_${suffix}`)).text)
  answers.mode = 'accept'
  const callsBefore = answers.calls.length
  const accepted = parseJson((await execTool(session, tool)).text)
  answers.mode = 'decline'
  const declined = parseJson((await execTool(session, tool)).text)
  const fromTool = check({
    id: 'confirm-from-tool', issue: 244,
    expected: "Depuis le handler d'un outil d'extension, `session.ui.confirm` atteint le handler d'élicitation de l'hôte : `true` quand il accepte, `false` quand il refuse.",
    verdict: accepted?.value === true && declined?.value === false ? 'pass' : accepted === null ? 'inconclusive' : 'fail',
    observed: { elicitationCapability: state?.elicitation ?? null, mode: state?.mode ?? null, modeError: state?.modeError ?? null, accepted, declined, hostAsked: answers.calls.length - callsBefore },
  })
  const autopilot = await confirmInAutopilot(session, tool, answers)
  answers.mode = 'accept'
  const run = await runWorkflow(session, `skraft-probe-${suffix}`, { confirm: true })
  answers.mode = 'decline'
  const fromWorkflow = check({
    id: 'confirm-from-workflow', issue: 244,
    expected: "Dans un run de workflow, `ctx.session` existe et `ctx.session.ui.confirm` atteint l'hôte : la question humaine peut être posée pendant le run, sans pause ni outil.",
    verdict: run.status === 'completed' ? (run.result?.hasSession === true && run.result?.value === true ? 'pass' : 'fail') : 'inconclusive',
    observed: { status: run.status, result: run.result ?? null, error: run.error ?? null },
  })
  answers.mode = 'accept'
  const joined = await runWorkflow(session, `skraft-probe-${suffix}`, { joinedConfirm: true })
  answers.mode = 'decline'
  const fromJoined = check({
    id: 'confirm-joined-session-from-workflow',
    expected: "Dans un run de workflow, le `session.ui.confirm` de la session que l'extension a jointe (pas `ctx.session`) atteint l'hôte et rend `true` quand il accepte : c'est ce qu'appelle le consentement de `skraft-review` (`host-confirmation.mjs`), avec `rpc.mode.get` lisible pendant le run.",
    verdict: joined.status === 'completed' ? (joined.result?.value === true && typeof joined.result?.mode === 'string' ? 'pass' : 'fail') : 'inconclusive',
    observed: { status: joined.status, result: joined.result ?? null, error: joined.error ?? null },
  })
  return [fromTool, autopilot, fromWorkflow, fromJoined]
}

/**
 * The joined session's select and input inside a workflow run, as the skraft-pipeline run asks its
 * questions: the host's handler gets the options or a text field, and its answer comes back as
 * the value; declined, the value is null.
 */
const askChecks = async (session, suffix, answers) => {
  const asked = async (args) => {
    answers.mode = 'accept'
    const before = answers.calls.length
    const accepted = await runWorkflow(session, `skraft-probe-${suffix}`, args)
    answers.mode = 'decline'
    const declined = await runWorkflow(session, `skraft-probe-${suffix}`, args)
    return { accepted, declined, requests: answers.calls.slice(before).map(({ fields, options }) => ({ fields, options })) }
  }
  const verdict = ({ accepted, declined }, value) => (accepted.status === 'completed' && declined.status === 'completed'
    ? (accepted.result?.value === value && declined.result?.value === null ? 'pass' : 'fail') : 'inconclusive')
  const observed = ({ accepted, declined, requests }) => ({ accepted: accepted.result ?? accepted.error ?? accepted.status, declined: declined.result ?? declined.error ?? declined.status, requests })
  const select = await asked({ joinedSelect: true })
  const input = await asked({ joinedInput: true })
  return [
    check({ id: 'select-joined-session-from-workflow', ...ASKED.select, verdict: verdict(select, 'RATIFIED'), observed: observed(select) }),
    check({ id: 'input-joined-session-from-workflow', ...ASKED.input, verdict: verdict(input, PROBE_INSTRUCTION), observed: observed(input) }),
  ]
}
const ASKED = Object.freeze({
  select: {
    expected: "Compatibilité de dialogue injecté : dans un run de workflow, `session.ui.select(message, options)` de la session jointe atteint l'hôte avec les options en `enum` du champ `selection` ; accepté, l'option choisie revient ; refusé, `null`. Le workflow de production utilise désormais la pause et le relais natif du modèle.",
    title: 'V2 — une question à options ne se pose pas depuis un run de workflow Copilot', labels: ['bug', 'gain:reliability'],
    body: "La sonde de compatibilité du dialogue injecté ne voit pas l'hôte recevoir `session.ui.select` ou n'en reçoit pas l'option choisie. Le chemin natif de production n'utilise pas ce dialogue.",
  },
  input: {
    expected: "Compatibilité de dialogue injecté : dans un run de workflow, `session.ui.input(message)` de la session jointe atteint l'hôte avec un champ texte `value` ; accepté, le texte saisi revient ; refusé, `null`. Le workflow de production utilise désormais la pause et le relais natif du modèle.",
    title: "V2 — une instruction ne se demande pas depuis un run de workflow Copilot", labels: ['bug', 'gain:reliability'],
    body: "La sonde de compatibilité du dialogue injecté ne voit pas l'hôte recevoir `session.ui.input` ou n'en reçoit pas le texte saisi. Le chemin natif de production n'utilise pas ce dialogue.",
  },
})

const confirmInAutopilot = async (session, tool, answers) => {
  const expected = "En mode `autopilot`, l'hôte transmet-il encore `confirm` à son handler ? Le pilote doit refuser lui-même en autopilot, quelle que soit la réponse."
  try {
    await withTimeout(session.rpc.mode.set({ mode: 'autopilot' }), T.rpc, 'mode.set')
  } catch (error) {
    return check({ id: 'confirm-in-autopilot', issue: 244, expected, observed: { modeSetError: messageOf(error) } })
  }
  answers.mode = 'accept'
  const callsBefore = answers.calls.length
  const result = parseJson((await execTool(session, tool)).text)
  answers.mode = 'decline'
  await withTimeout(session.rpc.mode.set({ mode: 'interactive' }), T.rpc, 'mode.set').catch(() => undefined)
  return check({
    id: 'confirm-in-autopilot', issue: 244, expected,
    verdict: result === null ? 'inconclusive' : 'pass',
    observed: { result, hostAsked: answers.calls.length - callsBefore },
  })
}

const throwingWorkflow = async (session, suffix) => {
  const run = await runWorkflow(session, `skraft-probe-${suffix}`, { throw: true })
  const lost = run.result === undefined || run.result === null
  return check({
    id: 'throwing-workflow', issue: 247,
    expected: "Un workflow qui lève se termine sans `result` : le cas à signaler est perdu (ce que dit l'issue).",
    verdict: run.status === 'rpc-error' || run.status === 'timeout' ? 'inconclusive' : lost ? 'pass' : 'fail',
    observed: { status: run.status, hasResult: !lost, error: run.error ?? null, failure: run.failure ?? null },
  })
}

/** An upper-case word, as a phase of a DOT workflow is. */
const UNDECLARED_PHASE = 'UNDECLARED'
const UNDECLARED_EXPECTED = "Dans un run, `ctx.phase` d'un titre que `meta.phases` ne déclare pas ne lève pas, le run finit `completed`, et `session.rpc.workflow.getRunDetail` liste cette phase, entrée, avec `ordinal: null` (typages SDK 1.0.105), et la phase déclarée, ouverte avant puis après elle, garde son ordinal (0) et compte ses deux entrées : le pilote peut relayer la phase d'un workflow éjecté que `SKRAFT_PIPELINE_META` ne déclare pas (#429)."

const undeclaredPhase = async (session, suffix) => {
  const run = await runWorkflow(session, `skraft-probe-${suffix}`, { undeclaredPhase: UNDECLARED_PHASE })
  const detail = run.status === 'rpc-error' || run.status === 'timeout' ? null : await rpcOr(() => session.rpc.workflow.getRunDetail({ runId: run.runId }))
  const phases = (detail?.value?.phases ?? []).map(({ title, ordinal, status, entryCount }) => ({ title, ordinal, status, entryCount }))
  return check({
    id: 'workflow-undeclared-phase', expected: UNDECLARED_EXPECTED,
    verdict: undeclaredVerdict(run, detail, phases),
    observed: detail === null ? { status: run.status, error: run.error ?? null } : {
      status: run.status, threw: run.result?.threw ?? null, error: run.result?.error ?? run.error ?? null, phases,
      current: detail.value?.currentPhase ?? null, declared: detail.value?.declaredPhaseCount ?? null, detailError: detail.error,
    },
  })
}

const undeclaredVerdict = (run, detail, phases) => {
  if (detail === null) return 'inconclusive'
  if (run.result?.threw === true || run.status !== 'completed') return 'fail'
  if (detail.error !== null) return 'inconclusive'
  return keepsUndeclared(phases) && keepsDeclared(phases) ? 'pass' : 'fail'
}

/** The undeclared phase is listed, entered, with no ordinal. */
const keepsUndeclared = (phases) => phases.some(({ title, ordinal, entryCount }) => title === UNDECLARED_PHASE && ordinal === null && entryCount > 0)

/** The declared phase, opened before and after the undeclared one, keeps its ordinal (0) and counts both entries. */
const keepsDeclared = (phases) => phases.some(({ title, ordinal, entryCount }) => title === 'Probe' && ordinal === 0 && entryCount === 2)

// ---------------------------------------------------------------------------------------------
// Checks: what ctx.agent answers for a model or an effort Copilot cannot run (one agent call each)

const AGENT_CALLS_NEEDED = { reason: 'needs --agent-calls: each of these checks starts one agent, which may spend AI credits' }
const UNKNOWN_MODEL = 'skraft-probe-no-such-model'
const MODEL_REFUSAL_EXPECTED = "`ctx.agent` sur un modèle inconnu : soit l'hôte retombe de lui-même sur le modèle de la session, soit il lève une erreur que `refusalOf` du pilote classe `model` (le pilote passe alors au modèle suivant)."
const EFFORT_REFUSAL_EXPECTED = "`ctx.agent` avec `reasoningEffort: 'max'` sur un modèle non Anthropic : soit l'hôte l'accepte ou le ramène lui-même, soit il lève une erreur que `refusalOf` du pilote classe `effort` (le pilote redemande alors sans effort)."

const refusalChecks = async ({ session, suffix, client, agentCalls }) => {
  if (!agentCalls) return [check({ id: 'copilot-model-refusal', expected: MODEL_REFUSAL_EXPECTED, observed: AGENT_CALLS_NEEDED }), check({ id: 'copilot-effort-refusal', expected: EFFORT_REFUSAL_EXPECTED, observed: AGENT_CALLS_NEEDED })]
  const { refusalOf } = await import(pathToFileURL(join(REPO_ROOT, 'plugins', 'skraft-framework', 'engine', 'drivers', 'copilot-workflow', 'ctx-agent-runner.mjs')).href)
  const model = await runWorkflow(session, `skraft-probe-${suffix}`, { agentCall: { label: 'skraft-probe-unknown-model', model: UNKNOWN_MODEL } })
  const effortModel = await nonAnthropicModel(client)
  const effort = effortModel === null ? null : await runWorkflow(session, `skraft-probe-${suffix}`, { agentCall: { label: 'skraft-probe-max-effort', model: effortModel, reasoningEffort: 'max' } })
  return [
    refusalCheck({ id: 'copilot-model-refusal', expected: MODEL_REFUSAL_EXPECTED, wanted: 'model', refusalOf }, model, { model: UNKNOWN_MODEL }),
    effort === null ? check({ id: 'copilot-effort-refusal', expected: EFFORT_REFUSAL_EXPECTED, observed: { reason: 'listModels names no model outside Anthropic' } })
      : refusalCheck({ id: 'copilot-effort-refusal', expected: EFFORT_REFUSAL_EXPECTED, wanted: 'effort', refusalOf }, effort, { model: effortModel, reasoningEffort: 'max' }),
  ]
}

// ---------------------------------------------------------------------------------------------
// Check: whether a custom agent's `skills:` field preloads the skill (two agent calls)

const PRELOAD_EXPECTED = "Un agent Copilot dont le frontmatter liste `skills:` reçoit ces skills dans son contexte au lancement : sans outil, il cite le jeton de la skill ; son jumeau sans `skills:` ne le connaît pas. Si oui, l'arbre Copilot de skraft peut déclarer `skills:` comme l'arbre Claude Code (#404)."

const preloadCheck = async ({ session, suffix, agentCalls }) => {
  const id = 'agent-skills-preload'
  if (!agentCalls) return check({ id, expected: PRELOAD_EXPECTED, observed: AGENT_CALLS_NEEDED })
  if (suffix !== 'a') return check({ id, expected: PRELOAD_EXPECTED, observed: { reason: 'the Agent Plugins probe extension did not load' } })
  const ids = await preloadAgentIds(session)
  if (ids === null) return check({ id, expected: PRELOAD_EXPECTED, observed: { reason: 'the probe agents are not in session.rpc.agent.list' } })
  const preloadingKnows = knowsToken(await askAgent(session, ids.preloading))
  const plainKnows = knowsToken(await askAgent(session, ids.plain))
  return check({ id, expected: PRELOAD_EXPECTED, verdict: preloadVerdict(preloadingKnows, plainKnows), observed: { preloadingKnows, plainKnows, agents: ids } })
}

/** Both probe agents' session ids; null when the session does not list one of them. */
const preloadAgentIds = async (session) => {
  const { resolveAgentId } = await import(pathToFileURL(join(REPO_ROOT, 'plugins', 'skraft-framework', 'engine', 'drivers', 'copilot-workflow', 'ctx-agent-runner.mjs')).href)
  let listed
  try { listed = (await withTimeout(session.rpc.agent.list({}), T.rpc, 'agent.list'))?.agents ?? [] } catch { return null }
  const preloading = resolveAgentId(PROBE_PRELOAD.preloading, { listed, pluginName: null })
  const plain = resolveAgentId(PROBE_PRELOAD.plain, { listed, pluginName: null })
  return preloading && plain ? { preloading, plain } : null
}

const askAgent = (session, agent) => runWorkflow(session, 'skraft-probe-a', { agentCall: { label: agent, agent }, agentPrompt: PROBE_PRELOAD.prompt })

/** true / false when the agent answered; null when the call did not complete. */
const knowsToken = (run) => (run.status === 'completed' && run.result?.threw === false ? String(run.result.text).includes(PROBE_PRELOAD.token) : null)

/** A twin that knows the token makes the measure blind: the skill reached it by another way. */
const preloadVerdict = (preloadingKnows, plainKnows) => {
  if (preloadingKnows === null || plainKnows !== false) return 'inconclusive'
  return preloadingKnows ? 'pass' : 'fail'
}

/** The first model of the catalogue whose name does not look Anthropic's; null when there is none. */
const nonAnthropicModel = async (client) => {
  try {
    return (await withTimeout(client.listModels(), T.rpc, 'listModels')).map((model) => model.id).find((id) => !/claude/i.test(id) && id !== 'auto') ?? null
  } catch {
    return null
  }
}

/** Passes when the host accepts the call or refuses it in words the driver reads as `wanted`. */
const refusalCheck = ({ id, expected, wanted, refusalOf }, run, asked) => {
  if (run.status !== 'completed' || typeof run.result?.threw !== 'boolean') return check({ id, expected, observed: { asked, status: run.status, error: run.error ?? null } })
  if (!run.result.threw) return check({ id, expected, verdict: 'pass', observed: { asked, accepted: true } })
  const classified = refusalOf(run.result.error)
  return check({
    id, expected, verdict: classified === wanted ? 'pass' : 'fail', observed: { asked, accepted: false, error: run.result.error, classified },
    title: `V2 — refus Copilot non reconnu par le pilote (${id})`, labels: ['bug', 'gain:reliability'],
    body: `Copilot refuse l'appel \`ctx.agent\` (${JSON.stringify(asked)}) avec un texte que \`refusalOf\` de \`drivers/copilot-workflow/ctx-agent-runner.mjs\` ne classe pas \`${wanted}\` : le pilote arrête l'agent au lieu de ${wanted === 'model' ? 'passer au modèle suivant' : 'redemander sans effort'}. Ajouter ce texte au test du classifieur et à son motif.`,
  })
}

// ---------------------------------------------------------------------------------------------
// Checks: isolation at join

const isolationChecks = async ({ sdk, client, dirs, layout }) => {
  if (layout === null) {
    const observed = { reason: 'no probe extension loaded' }
    return [check({ id: 'broken-workflow-isolation', issue: 246, expected: BROKEN_EXPECTED, observed }), check({ id: 'bad-tool-name-isolation', issue: 246, expected: BADTOOL_EXPECTED, observed })]
  }
  const plugins = await writeIsolationPlugins(dirs.root, layout)
  const session = await client.createSession({
    ...dirs.session, workingDirectory: dirs.repoA, pluginDirectories: [plugins.broken, plugins.badTool], requestExtensions: true,
    onPermissionRequest: permissionHandler(sdk),
  })
  try {
    const found = await waitForTools(session, ['skraft_probe_iso_tool'], T.isolationTools)
    const run = await runWorkflow(session, 'skraft-probe-iso', {})
    return [
      check({ id: 'broken-workflow-isolation', issue: 246, expected: BROKEN_EXPECTED, verdict: found.has('skraft_probe_iso_tool') ? 'fail' : 'pass', observed: { toolOffered: found.has('skraft_probe_iso_tool') } }),
      check({ id: 'bad-tool-name-isolation', issue: 246, expected: BADTOOL_EXPECTED, verdict: badToolVerdict(run), observed: { status: run.status, error: run.error ?? null } }),
    ]
  } finally {
    await session.disconnect?.().catch(() => undefined)
  }
}

/**
 * What the host answers, with a login, to the run of a workflow whose join the bad tool name took
 * down: the workflow is not registered (CLI 1.0.101-0 and 1.0.102-1, docs/v2/host-verification.md,
 * 2026-10-20, 2026-10-24, 2026-10-27). Any other answer, "Agent workflows are not available"
 * without a login included, says nothing about the isolation.
 */
const NOT_REGISTERED = /^No workflow registered with name "skraft-probe-iso"$/

/** fail when the workflow ran; pass only on the measured "not registered" answer; else inconclusive. */
const badToolVerdict = (run) => {
  if (run.status === 'completed' && run.result?.ran === true) return 'fail'
  return run.status === 'rpc-error' && NOT_REGISTERED.test(run.error ?? '') ? 'pass' : 'inconclusive'
}

const BROKEN_EXPECTED = "Un `defineWorkflow` invalide (sans `phases`) emporte l'outil enregistré dans le même `joinSession` (ce que dit l'issue)."
const BADTOOL_EXPECTED = "Un nom d'outil refusé par l'hôte (`bad name!`) emporte le workflow enregistré dans le même `joinSession` (ce que dit l'issue)."

// ---------------------------------------------------------------------------------------------
// Checks: an extension canvas (Copilot driver rules, AGENTS.md)

const CANVAS_TOOL = 'skraft_probe_canvas_state'
/** The tools a session offers the model to reach canvases (CLI 1.0.102-1, with requestCanvasRenderer). */
export const CANVAS_AGENT_TOOLS = Object.freeze(['invoke_canvas_action', 'list_canvas_capabilities', 'open_canvas'])
const CANVAS_IDS = Object.freeze(['canvas-accepted-at-join', 'canvas-open-headless', 'canvas-action-invoke', 'confirm-from-canvas', 'canvas-close', 'canvas-reopen-other-tab', 'canvas-agent-tools'])
const CANVAS_EXPECTED = Object.freeze({
  'canvas-accepted-at-join': "Un `joinSession` qui porte un canvas (`createCanvas`) et un outil est accepté : `session.rpc.canvas.list()` nomme le canvas et l'outil est proposé.",
  'canvas-open-headless': "`session.rpc.canvas.open` d'une session SDK headless appelle le `open` de l'extension, qui démarre son serveur loopback : l'instance rend son `url` avec sa chaîne de requête intacte (`?t=…`, où le canvas skraft met son jeton), la page répond 200 ; rouvrir la même instance rappelle `open`.",
  'canvas-action-invoke': "`session.rpc.canvas.action.invoke` sur une instance ouverte atteint le `handler` de l'action et rend son résultat.",
  'confirm-from-canvas': "Une requête de la page du canvas (POST sur son serveur loopback, hors de tout appel d'outil) fait appeler `session.ui.confirm` à la session jointe : le handler d'élicitation de l'hôte reçoit la question et `true` revient quand il accepte. Le canvas `skraft-pipeline` n'en use plus : il ne prend aucune réponse.",
  'canvas-close': '`session.rpc.canvas.close` appelle le `onClose` de l\'extension pour cette instance.',
  'canvas-reopen-other-tab': "`session.rpc.canvas.open` sur une instance déjà ouverte, avec un autre `input` (`{ tab: 'configuration' }`), rappelle le `open` de l'extension avec ce nouvel `input` : le canvas peut alors pousser l'onglet à la page déjà ouverte. Observé sans verdict : l'url que l'hôte rend et garde (`listOpen`) et les événements `session.canvas.opened`, ce qu'un rendu reçoit.",
  'canvas-agent-tools': "Sans `requestCanvasRenderer`, la session n'offre au modèle aucun outil de canvas ; avec, elle offre `list_canvas_capabilities`, `open_canvas` et `invoke_canvas_action`.",
})
const CANVAS_REQUIREMENT = Object.freeze({
  title: "V2 — un canvas d'extension ne se joint pas ou ne s'ouvre pas sous Copilot", labels: ['bug', 'gain:reliability'],
  body: "La sonde ne voit pas un canvas d'extension (`createCanvas`) joint, ouvert ou appelé comme le pilote `skraft-pipeline` le suppose : le canvas du pipeline ne serait pas disponible sous Copilot.",
})

/** What the canvas fixture's callbacks received, read through its tool; null when it cannot say. */
const canvasSeen = async (session) => parseJson((await execTool(session, CANVAS_TOOL)).text)

/** A session on the canvas fixture; its tool offered or not. */
const canvasSession = async ({ sdk, client, dirs }, plugin, extra) => {
  const session = await client.createSession({ ...dirs.session, workingDirectory: dirs.repoA, pluginDirectories: [plugin], requestExtensions: true, onPermissionRequest: permissionHandler(sdk), ...extra })
  return { session, loaded: (await waitForTools(session, [CANVAS_TOOL], T.isolationTools)).has(CANVAS_TOOL) }
}

const canvasChecks = async ({ sdk, client, dirs, layout }) => {
  if (layout === null) return CANVAS_IDS.map((id) => check({ id, expected: CANVAS_EXPECTED[id], observed: { reason: 'no probe extension loaded' } }))
  const plugin = await writeCanvasPlugin(dirs.root, layout)
  const { answers, handler } = elicitationRecorder()
  const { session, loaded } = await canvasSession({ sdk, client, dirs }, plugin, { onElicitationRequest: handler })
  let measured
  try {
    measured = await canvasLifecycle(session, loaded, answers)
  } finally {
    await session.disconnect?.().catch(() => undefined)
  }
  return [...measured, await canvasAgentTools({ sdk, client, dirs }, plugin, measured[0].verdict === 'pass')]
}

/** Join, open, page, action, confirm from the page, close: one instance, in that order. */
const canvasLifecycle = async (session, loaded, answers) => {
  const listed = await rpcOr(() => session.rpc.canvas.list())
  const declared = (listed.value?.canvases ?? []).some((canvas) => canvas.canvasId === PROBE_CANVAS)
  const joined = check({
    id: 'canvas-accepted-at-join', expected: CANVAS_EXPECTED['canvas-accepted-at-join'], ...CANVAS_REQUIREMENT,
    verdict: loaded && declared ? 'pass' : 'fail', observed: { toolOffered: loaded, canvasListed: declared, error: listed.error, createCanvas: (await canvasSeen(session))?.createCanvas ?? null },
  })
  if (joined.verdict !== 'pass') return [joined, ...CANVAS_IDS.slice(1, -1).map((id) => check({ id, expected: CANVAS_EXPECTED[id], observed: { reason: 'the probe canvas did not join' } }))]
  const opened = await openedCanvas(session)
  return [joined, opened.check, ...await openCanvasChecks(session, opened, answers)]
}

const PROBE_INSTANCE = 'skraft-probe-instance'

/** Opens the probe canvas twice under one instance id, then reads its page. */
const openedCanvas = async (session) => {
  const first = await rpcOr(() => session.rpc.canvas.open({ canvasId: PROBE_CANVAS, instanceId: PROBE_INSTANCE, input: {} }))
  const again = first.error === null ? await rpcOr(() => session.rpc.canvas.open({ canvasId: PROBE_CANVAS, instanceId: PROBE_INSTANCE, input: {} })) : first
  const url = loopbackUrl(first.value?.url)
  const page = url === null ? null : await fetchStatus(url)
  const seen = await canvasSeen(session)
  const open = seen?.opened?.[0] ?? null
  return {
    url,
    check: check({
      id: 'canvas-open-headless', expected: CANVAS_EXPECTED['canvas-open-headless'], ...CANVAS_REQUIREMENT,
      verdict: first.error !== null ? 'fail' : url !== null && new URL(url).search === `?${PROBE_CANVAS_QUERY}` && page === 200 && seen?.opened?.length === 2 ? 'pass' : 'fail',
      observed: { error: first.error, url: first.value?.url ?? null, queryKept: url !== null && new URL(url).search === `?${PROBE_CANVAS_QUERY}`, sameUrlAgain: again.value?.url === first.value?.url, page, openCalls: seen?.opened?.length ?? null, hostCanvases: open?.hostCanvases ?? null, sessionWorkingDirectory: open?.workingDirectory ?? null, title: first.value?.title ?? null },
    }),
  }
}

/** Action, confirm from the page, close, on the instance openedCanvas opened. */
const openCanvasChecks = async (session, { url }, answers) => {
  const invoked = await rpcOr(() => session.rpc.canvas.action.invoke({ instanceId: PROBE_INSTANCE, actionName: 'probe_state', input: {} }))
  const action = check({
    id: 'canvas-action-invoke', expected: CANVAS_EXPECTED['canvas-action-invoke'],
    verdict: invoked.error === null ? (invoked.value?.result?.ok === true ? 'pass' : 'fail') : 'fail', observed: { error: invoked.error, result: invoked.value ?? null },
  })
  const confirmed = await confirmFromPage(url, answers)
  await rpcOr(() => session.rpc.canvas.close({ instanceId: PROBE_INSTANCE }))
  await sleep(T.settle)
  const closed = (await canvasSeen(session))?.closed ?? null
  return [action, confirmed, check({
    id: 'canvas-close', expected: CANVAS_EXPECTED['canvas-close'],
    verdict: closed === null ? 'inconclusive' : closed.includes(PROBE_INSTANCE) ? 'pass' : 'fail', observed: { closed },
  }), await reopenedOtherTab(session)]
}

const RETAB_INSTANCE = 'skraft-probe-retab'

/** An open instance opened again with another input: the extension's open must hear it. */
const reopenedOtherTab = async (session) => {
  const events = []
  const off = session.on?.('session.canvas.opened', (event) => { if (event?.data?.instanceId === RETAB_INSTANCE || event?.instanceId === RETAB_INSTANCE) events.push(event) })
  const open = (input) => rpcOr(() => session.rpc.canvas.open({ canvasId: PROBE_CANVAS, instanceId: RETAB_INSTANCE, input }))
  const first = await open({})
  const again = first.error === null ? await open({ tab: 'configuration' }) : first
  await sleep(T.settle)
  const kept = (await rpcOr(() => session.rpc.canvas.listOpen())).value?.openCanvases?.find(({ instanceId }) => instanceId === RETAB_INSTANCE)
  const seen = await canvasSeen(session)
  const inputs = (seen?.opened ?? []).filter(({ instanceId }) => instanceId === RETAB_INSTANCE).map(({ input }) => input)
  off?.()
  await rpcOr(() => session.rpc.canvas.close({ instanceId: RETAB_INSTANCE }))
  return check({
    id: 'canvas-reopen-other-tab', expected: CANVAS_EXPECTED['canvas-reopen-other-tab'],
    verdict: reopenVerdict(seen, first, again, inputs),
    observed: { error: first.error ?? again.error, inputs, firstUrl: first.value?.url ?? null, againUrl: again.value?.url ?? null, keptUrl: kept?.url ?? null, keptInput: kept?.input ?? null, openedEvents: session.on ? events : null },
  })
}

/** inconclusive when the fixture cannot say; fail on an error or when open did not hear the second input. */
const reopenVerdict = (seen, first, again, inputs) => {
  if (seen === null) return 'inconclusive'
  if (first.error !== null || again.error !== null) return 'fail'
  return inputs.length === 2 && inputs[1]?.tab === 'configuration' ? 'pass' : 'fail'
}

/** The page asks the joined session to confirm; the host accepts. */
const confirmFromPage = async (url, answers) => {
  if (url === null) return check({ id: 'confirm-from-canvas', expected: CANVAS_EXPECTED['confirm-from-canvas'], observed: { reason: 'the probe canvas gave no loopback url' } })
  answers.mode = 'accept'
  const callsBefore = answers.calls.length
  const answer = await postJson(new URL('/confirm', url))
  answers.mode = 'decline'
  const hostAsked = answers.calls.length - callsBefore
  return check({
    id: 'confirm-from-canvas', expected: CANVAS_EXPECTED['confirm-from-canvas'],
    verdict: answer === null ? 'inconclusive' : answer.value === true && hostAsked === 1 ? 'pass' : 'fail', observed: { answer, hostAsked },
  })
}

/** The canvas tools the model gets, without then with requestCanvasRenderer. */
const canvasAgentTools = async (context, plugin, joined) => {
  const expected = CANVAS_EXPECTED['canvas-agent-tools']
  if (!joined) return check({ id: 'canvas-agent-tools', expected, observed: { reason: 'the probe canvas did not join' } })
  const offered = async (extra) => {
    const { session } = await canvasSession(context, plugin, extra)
    try { return [...await currentTools(session)].filter((name) => CANVAS_AGENT_TOOLS.includes(name)).sort() } finally { await session.disconnect?.().catch(() => undefined) }
  }
  const without = await offered({})
  const withRenderer = await offered({ requestCanvasRenderer: true })
  return check({
    id: 'canvas-agent-tools', expected,
    verdict: without.length === 0 && CANVAS_AGENT_TOOLS.every((name) => withRenderer.includes(name)) ? 'pass' : 'fail', observed: { without, withRenderer },
  })
}

/** An RPC's answer, or its error text. */
const rpcOr = async (call) => {
  try {
    return { value: await withTimeout(call(), T.rpc, 'canvas rpc'), error: null }
  } catch (error) {
    return { value: null, error: messageOf(error) }
  }
}

/** The url when it names the loopback address over http, else null. */
export const loopbackUrl = (url) => {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1' ? parsed.href : null
  } catch {
    return null
  }
}

const fetchStatus = async (url) => {
  try { return (await withTimeout(fetch(url), T.rpc, 'canvas page')).status } catch { return null }
}

const postJson = async (url) => {
  try { return await (await withTimeout(fetch(url, { method: 'POST' }), T.workflow, 'canvas confirm')).json() } catch { return null }
}

// ---------------------------------------------------------------------------------------------
// Checks: the real skraft-framework plugin

const skraftChecks = async (context) => {
  const { sdk, client, dirs, models } = context
  const checks = []
  const pluginRoot = join(REPO_ROOT, 'plugins', 'skraft-framework')
  await writeQuestionRepo(dirs.questionA, pluginRoot, dirs.home)
  const { answers, handler } = elicitationRecorder()
  const session = await client.createSession({
    ...dirs.session, workingDirectory: dirs.questionA, pluginDirectories: [pluginRoot], requestExtensions: true,
    onPermissionRequest: permissionHandler(sdk), onElicitationRequest: handler,
  })
  try {
    const loaded = (await waitForTools(session, ['skraft_decide'])).has('skraft_decide')
    checks.push(check({
      id: 'skraft-extension-loaded', expected: "L'extension `skraft-pipeline` du plugin skraft-framework est chargée : l'outil `skraft_decide` est proposé.",
      verdict: loaded ? 'pass' : 'fail', observed: { skraftDecideOffered: loaded },
      title: "V2 — l'extension skraft-pipeline ne se charge pas sous Copilot", labels: ['bug', 'gain:reliability'],
      body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, l'outil `skraft_decide` n'est pas proposé : l'extension `skraft-pipeline` ne s'est pas chargée (emplacement, manifeste ou erreur au join).",
    }))
    checks.push(...await skraftWorkflowChecks(session))
    if (loaded) {
      checks.push(await decideWithoutConfirm(session, dirs, answers))
      checks.push(await decideReadQuestion(session, dirs, answers))
      checks.push(...await skraftCanvasChecks(session, dirs, answers))
      checks.push(await decideOneQuestion(session, dirs, answers))
      checks.push(await decideAfterCd(session, dirs, pluginRoot, answers))
    }
    checks.push(...await skraftMcpChecks(session))
    checks.push(await sessionAgents(session, pluginRoot))
    checks.push(await pluginSkillsListed(session, pluginRoot))
    checks.push(await agentMcpReach(context, pluginRoot))
    checks.push(await agentReplReach(context, pluginRoot))
    checks.push(await agentPrecheckReach(context, pluginRoot))
  } finally {
    await session.disconnect?.().catch(() => undefined)
  }
  checks.push(await copilotModels(client, models))
  return checks
}

/** The tools the skraft MCP server offers only to VS Code: those that start a story's pipeline or a review through the agent loop. */
const MCP_LOOP_TOOLS = ['skraft_review', 'skraft_start']
/** The tools that conduct an architecture design, which the server offers to every host: none runs a design by itself. */
const MCP_DESIGN_TOOLS = Object.freeze(['skraft_design', 'skraft_next', 'skraft_record'])
const MCP_SERVER_EXPECTED = "Le serveur MCP `skraft` que déclare `mcp.json` à la racine du plugin est démarré (`${PLUGIN_ROOT}` remplacé) : `rpc.mcp.listTools` y liste `skraft_status`."
const MCP_LOOP_EXPECTED = "Le serveur MCP `skraft` ne propose pas les outils qui démarrent le pipeline d'une story ou une revue par la boucle d'agent (`skraft_start`, `skraft_review`) sous Copilot CLI : l'hôte ne se nomme pas `Visual Studio Code` à la poignée de main."
const MCP_DESIGN_EXPECTED = "Le serveur MCP `skraft` liste sous Copilot CLI les outils qui conduisent une conception d'architecture (`skraft_design`, `skraft_next`, `skraft_record`), qu'aucun hôte ne déroule lui-même."

/** The skraft MCP server's name and tools, as the host started it from the plugin's mcp.json. */
const skraftMcpServer = async (session) => {
  const listed = (await withTimeout(session.rpc.mcp.list(), T.rpc, 'mcp.list'))?.servers ?? []
  const servers = listed.filter((server) => server.name === 'skraft' || server.sourcePlugin === 'skraft-framework').map(({ name, status, sourcePlugin }) => ({ name, status, sourcePlugin }))
  if (servers.length === 0) return { servers, tools: [] }
  const tools = (await withTimeout(session.rpc.mcp.listTools({ serverName: servers[0].name }), T.rpc, 'mcp.listTools'))?.tools ?? []
  return { servers, tools: tools.map(({ name }) => name).sort() }
}

const MCP_REPL_EXPECTED = "Le serveur MCP `skraft` liste `skraft_repl`, le REPL JavaScript de la tentative d'un agent qui livre du code, et `skraft_repl_reset`, qui en termine le noyau, sous Copilot CLI."
/** The two tools of the REPL, by their names on the server. */
const REPL_TOOLS = Object.freeze(['skraft_repl', 'skraft_repl_reset'])

const skraftMcpChecks = async (session) => {
  let seen
  try { seen = await skraftMcpServer(session) } catch (error) {
    return [check({ id: 'skraft-mcp-server-loaded', expected: MCP_SERVER_EXPECTED, observed: { error: messageOf(error) } }), check({ id: 'skraft-mcp-loop-hidden', expected: MCP_LOOP_EXPECTED, observed: { error: messageOf(error) } }), check({ id: 'skraft-design-listed', expected: MCP_DESIGN_EXPECTED, observed: { error: messageOf(error) } }), check({ id: 'skraft-repl-listed', expected: MCP_REPL_EXPECTED, observed: { error: messageOf(error) } }), check({ id: 'skraft-run-tools-listed', expected: MCP_RUN_EXPECTED, observed: { error: messageOf(error) } })]
  }
  const loaded = seen.tools.includes('skraft_status')
  const offered = seen.tools.filter((name) => MCP_LOOP_TOOLS.includes(name))
  return [
    check({
      id: 'skraft-mcp-server-loaded', expected: MCP_SERVER_EXPECTED, verdict: loaded ? 'pass' : 'fail', observed: seen,
      title: "V2 — le serveur MCP skraft ne démarre pas sous Copilot", labels: ['bug', 'gain:reliability'],
      body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, `rpc.mcp.list` ne montre pas le serveur `skraft` de `mcp.json`, ou `rpc.mcp.listTools` n'y liste pas `skraft_status` : manifeste non lu, `${PLUGIN_ROOT}` non remplacé, ou serveur en échec au démarrage.",
    }),
    check({
      id: 'skraft-mcp-loop-hidden', expected: MCP_LOOP_EXPECTED, verdict: loaded ? (offered.length === 0 ? 'pass' : 'fail') : 'inconclusive', observed: { offered },
      title: "V2 — le serveur MCP skraft propose la boucle d'agent sous Copilot CLI", labels: ['bug', 'gain:reliability'],
      body: "Sous Copilot CLI, le serveur MCP `skraft` liste `skraft_start` ou `skraft_review` : l'hôte se nomme `Visual Studio Code` à la poignée de main, et un agent peut démarrer un pipeline hors du workflow `skraft-pipeline`, ou une revue hors du workflow `skraft-review`.",
    }),
    designListed(seen, loaded),
    replListed(seen, loaded),
    runToolsListed(seen, loaded),
  ]
}

/** Whether the server lists the three tools that conduct an architecture design. */
const designListed = (seen, loaded) => {
  const listed = MCP_DESIGN_TOOLS.filter((name) => seen.tools.includes(name))
  return check({
    id: 'skraft-design-listed', expected: MCP_DESIGN_EXPECTED, verdict: loaded ? (listed.length === MCP_DESIGN_TOOLS.length ? 'pass' : 'fail') : 'inconclusive', observed: { listed },
    title: "V2 — le serveur MCP skraft ne liste pas les outils d'une conception d'architecture sous Copilot", labels: ['bug', 'gain:reliability'],
    body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, `rpc.mcp.listTools` ne liste pas `skraft_design`, `skraft_next` ou `skraft_record` : la session qui suit la skill `skraft-design` ne peut pas conduire une conception d'architecture par le serveur et retombe sur la ligne de commande.",
  })
}

/** Whether the server lists both tools of the REPL. */
const replListed = (seen, loaded) => {
  const listed = REPL_TOOLS.filter((name) => seen.tools.includes(name))
  return check({
    id: 'skraft-repl-listed', expected: MCP_REPL_EXPECTED, verdict: loaded ? (listed.length === REPL_TOOLS.length ? 'pass' : 'fail') : 'inconclusive', observed: { listed },
    title: "V2 — le serveur MCP skraft ne liste pas skraft_repl ou skraft_repl_reset sous Copilot", labels: ['bug', 'gain:reliability'],
    body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, `rpc.mcp.listTools` ne liste pas `skraft_repl` ou `skraft_repl_reset` : les agents qui livrent du code ne peuvent pas lancer leurs commandes par le REPL, dont les runs seuls comptent comme preuve, ou ne peuvent pas en terminer un noyau bloqué.",
  })
}

/** The tools a run's agents and its host call on every host: a delivery started or resumed, a producer's pre-check, a person's answer relayed. */
const MCP_RUN_TOOLS = Object.freeze(['skraft_answer', 'skraft_deliver', 'skraft_precheck'])
const MCP_RUN_EXPECTED = "Le serveur MCP `skraft` liste sous Copilot CLI `skraft_deliver`, qui démarre ou reprend la livraison d'une story, `skraft_precheck`, le précontrôle d'un agent producteur, et `skraft_answer`, qui relaie la réponse d'une personne."

/** Whether the server lists the tools of a delivery, a pre-check and a relayed answer. */
const runToolsListed = (seen, loaded) => {
  const listed = MCP_RUN_TOOLS.filter((name) => seen.tools.includes(name))
  return check({
    id: 'skraft-run-tools-listed', expected: MCP_RUN_EXPECTED, verdict: loaded ? (listed.length === MCP_RUN_TOOLS.length ? 'pass' : 'fail') : 'inconclusive', observed: { listed },
    title: "V2 — le serveur MCP skraft ne liste pas skraft_deliver, skraft_precheck ou skraft_answer sous Copilot", labels: ['bug', 'gain:reliability'],
    body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, `rpc.mcp.listTools` ne liste pas `skraft_deliver`, `skraft_precheck` ou `skraft_answer` : une livraison ne démarre pas par le serveur, un agent producteur ne peut pas précontrôler son travail, ou la réponse d'une personne ne peut pas être relayée.",
  })
}

/**
 * The name the model sees for a tool of the plugin's MCP server under Copilot (`<server>-<tool>`,
 * CLI 1.0.108), and the form a descriptor's `tools:` writes it in (`<server>/<tool>`, as the shipped
 * agents already write `graphify/*`).
 */
const MCP_AGENT_TOOL = 'skraft-skraft_doctor'
const MCP_AGENT_TOOL_DECLARED = 'skraft/skraft_doctor'
const AGENT_MCP_REACH_EXPECTED = "Un agent reçoit un outil du serveur MCP du plugin quand son `tools:` le nomme, et ne le reçoit pas sinon : la session offre `skraft-skraft_doctor` à l'agent qui le déclare, et ne l'offre pas à celui qui déclare un autre outil (#581)."
const AGENT_REPL_REACH_EXPECTED = "Un agent reçoit `skraft_repl` et `skraft_repl_reset` quand son `tools:` les nomme, et ne les reçoit pas sinon : la session offre `skraft-skraft_repl` et `skraft-skraft_repl_reset` à l'agent qui les déclare, et ne les offre pas à celui qui déclare un autre outil. Un agent qui n'est pas le sien n'ouvre donc pas de REPL et n'en termine aucun."

/** What one session offers its active agent, the agent declaring exactly `tools`; `waitFor`: a tool the session offers once the server is up. */
const toolsOfferedToAgent = async (context, pluginRoot, tools, waitFor = tools[0]) => {
  const session = await pluginSession(context, [pluginRoot], {
    customAgents: [{ name: 'mcp-reach', description: 'MCP reach probe', prompt: 'Report what the skraft MCP server says about this installation.', tools }],
    agent: 'mcp-reach',
  })
  try {
    await waitForTools(session, [waitFor])
    return [...await currentTools(session)].sort()
  } finally {
    await session.disconnect?.().catch(() => undefined)
  }
}

/** Given to none, to some, or to all of the tools: a host that hands over only some of them gates them badly. */
const reachVerdict = (tools, declared, control) => {
  const reached = tools.filter((tool) => declared.includes(tool)).length
  if (tools.some((tool) => control.includes(tool))) return 'fail'
  if (reached === tools.length) return 'pass'
  return reached === 0 ? 'inconclusive' : 'fail'
}

/**
 * The reach of tools of the plugin's MCP server: given to the agent that declares them, withheld
 * from the one that does not. `declares`: the names the agent's `tools:` holds, the offered names
 * unless the check measures the form the descriptors write.
 */
const toolReach = async (context, pluginRoot, { id, tools, declaredAs, declares = tools, expected, title, body }) => {
  let declared
  let control
  try {
    declared = await toolsOfferedToAgent(context, pluginRoot, declares, tools[0])
    control = await toolsOfferedToAgent(context, pluginRoot, ['view'])
  } catch (error) {
    return check({ id, expected, observed: { error: messageOf(error) } })
  }
  const verdict = reachVerdict(tools, declared, control)
  const reason = verdict === 'inconclusive' ? 'the session offers no tool of the plugin MCP server: nothing to gate' : undefined
  return check({ id, expected, verdict, observed: { tools, declaredAs, declared, control, reason }, title, labels: ['bug', 'gain:reliability'], body })
}

/** Whether a producer agent can be given a pre-check tool at all, and whether declaring it is what decides. */
const agentMcpReach = (context, pluginRoot) => toolReach(context, pluginRoot, {
  id: 'agent-mcp-reach', tools: [MCP_AGENT_TOOL], declaredAs: [MCP_AGENT_TOOL_DECLARED], expected: AGENT_MCP_REACH_EXPECTED,
  title: "V2 — un outil MCP n'atteint pas l'agent qui le déclare sous Copilot",
  body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, la session n'offre pas `skraft-skraft_doctor` à l'agent dont le `tools:` le nomme, ou l'offre à un agent qui ne le nomme pas : un précontrôle ne peut pas être donné à un agent producteur, ou ne peut pas lui être retiré (#581).",
})

/** Whether the two tools of the REPL reach only the agent that declares them: an agent that is not its own opens none and ends none. */
const agentReplReach = (context, pluginRoot) => toolReach(context, pluginRoot, {
  id: 'agent-repl-reach', tools: REPL_TOOLS.map((name) => `skraft-${name}`), declaredAs: REPL_TOOLS.map((name) => `skraft/${name}`), expected: AGENT_REPL_REACH_EXPECTED,
  title: "V2 — skraft_repl ou skraft_repl_reset atteint un agent qui ne le déclare pas, ou pas celui qui le déclare, sous Copilot",
  body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, la session n'offre pas `skraft-skraft_repl` ou `skraft-skraft_repl_reset` à l'agent dont le `tools:` les nomme, ou en offre un à un agent qui ne le nomme pas : le REPL ne peut pas être donné aux seuls agents qui livrent du code.",
})

const AGENT_PRECHECK_REACH_EXPECTED = "Un agent dont le `tools:` nomme `skraft/skraft_precheck`, comme l'écrivent les descripteurs des agents producteurs, reçoit l'outil `skraft-skraft_precheck` ; celui qui déclare un autre outil ne le reçoit pas."

/** Whether the pre-check reaches a producer as its descriptor declares it, `<server>/<tool>`, and no other agent. */
const agentPrecheckReach = (context, pluginRoot) => toolReach(context, pluginRoot, {
  id: 'agent-precheck-reach', tools: ['skraft-skraft_precheck'], declaredAs: ['skraft/skraft_precheck'], declares: ['skraft/skraft_precheck'], expected: AGENT_PRECHECK_REACH_EXPECTED,
  title: "V2 — skraft_precheck n'atteint pas l'agent dont le descripteur le déclare sous Copilot",
  body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, la session n'offre pas `skraft-skraft_precheck` à l'agent dont le `tools:` nomme `skraft/skraft_precheck`, comme l'écrivent les descripteurs des agents producteurs, ou l'offre à un agent qui ne le nomme pas : un agent producteur ne peut pas précontrôler son travail avant de rendre la main.",
})

const PLUGIN_SKILLS_EXPECTED = "Chaque skill de `plugins/skraft-framework/skills/` est listée par `session.rpc.skills.list`, sous son nom ou sous `<plugin>:<skill>`."

/** Whether the session lists every skill the plugin ships. */
const pluginSkillsListed = async (session, pluginRoot) => {
  const own = readdirSync(join(pluginRoot, 'skills')).filter((name) => existsSync(join(pluginRoot, 'skills', name, 'SKILL.md'))).sort()
  let listed
  try { listed = ((await withTimeout(session.rpc.skills.list(), T.rpc, 'skills.list'))?.skills ?? []).map(({ name }) => name) } catch (error) {
    return check({ id: 'plugin-skills-listed', expected: PLUGIN_SKILLS_EXPECTED, observed: { error: messageOf(error) } })
  }
  const missing = own.filter((skill) => !listed.some((name) => name === skill || name.endsWith(`:${skill}`)))
  return check({
    id: 'plugin-skills-listed', expected: PLUGIN_SKILLS_EXPECTED, verdict: missing.length === 0 ? 'pass' : 'fail',
    observed: { skills: own.length, missing, sample: listed.filter((name) => own.some((skill) => name === skill || name.endsWith(`:${skill}`))).slice(0, 4) },
    title: "V2 — une skill de skraft-framework n'est pas listée sous Copilot", labels: ['bug', 'gain:reliability'],
    body: "Dans un hôte SDK headless, avec `pluginDirectories` sur `plugins/skraft-framework`, `session.rpc.skills.list` ne liste pas une skill de `plugins/skraft-framework/skills/` : un agent qui la déclare sous `skills:` ou la charge à la demande ne la trouve pas.",
  })
}

const skraftWorkflowChecks = async (session) => {
  const plain = await runWorkflow(session, 'skraft-pipeline', { slug: 'Not A Slug' })
  const extra = await runWorkflow(session, 'skraft-pipeline', { slug: 'Not A Slug', probeUnknownKey: true })
  const registered = plain.status === 'completed' && plain.result?.code === 'invalid-slug'
  return [
    check({
      id: 'skraft-workflow-registered', expected: "Le workflow `skraft-pipeline` est enregistré : un slug invalide finit `completed` avec `code: invalid-slug`, sans lancer d'agent.",
      verdict: registered ? 'pass' : 'fail', observed: { status: plain.status, result: plain.result ?? null, error: plain.error ?? null },
      title: "V2 — le workflow skraft-pipeline n'est pas enregistré sous Copilot", labels: ['bug', 'gain:reliability'],
      body: "Dans un hôte SDK headless avec le plugin skraft-framework, `session.workflow.run({ name: 'skraft-pipeline' })` ne rend pas l'outcome attendu pour un slug invalide.",
    }),
    check({
      id: 'unknown-arg-ignored', issue: 249,
      expected: "Une clé inconnue dans les arguments du workflow est ignorée en silence : l'outcome est le même que sans elle (ce que dit l'issue).",
      verdict: registered ? (extra.status === 'completed' && extra.result?.code === 'invalid-slug' ? 'pass' : 'fail') : 'inconclusive',
      observed: { status: extra.status, result: extra.result ?? null, error: extra.error ?? null },
    }),
  ]
}

const decideWithoutConfirm = async (session, dirs, answers) => {
  const callsBefore = answers.calls.length
  const result = await execTool(session, 'skraft_decide', {})
  const answered = (await questionEvents(dirs.questionA)).filter((event) => event.type === 'question.answered')
  return check({
    id: 'decide-without-confirm', issue: 244,
    expected: "`skraft_decide` appelé sans humain ratifie une ADR en attente sans aucune demande de confirmation à l'hôte (ce que dit l'issue).",
    verdict: answered.length === 1 && answers.calls.length === callsBefore ? 'pass' : answered.length === 0 ? 'fail' : 'inconclusive',
    observed: { toolResult: result.text ?? result.error, answeredBy: answered.map((event) => event.by), hostAsked: answers.calls.length - callsBefore },
  })
}

/**
 * The production tool reads without elicitation or writes, then records a relayed reply.
 * This measures routing only, not the model's native question or desktop rendering.
 */
const decideReadQuestion = async (session, dirs, answers) => {
  const before = answers.calls.length
  const result = await execTool(session, 'skraft_decide', {})
  let question
  try { question = JSON.parse(result.text).question } catch {}
  const answered = (await questionEvents(dirs.questionA)).filter((event) => event.type === 'question.answered')
  const hostAsked = answers.calls.length - before
  const exact = JSON.stringify(question) === JSON.stringify({ key: 'adr-0', kind: 'adr-ratification', text: 'Ratify the Proposed ADRs ADR-001?', options: ['RATIFIED', 'REJECTED'], refusals: ['REJECTED'], header: 'ADR' })
  return check({
    id: 'skraft-decide-read-question', expected: 'Reading skraft_decide {} returns the exact pending question, with no host elicitation and no journaled answer.',
    verdict: result.ok ? (exact && hostAsked === 0 && answered.length === 0 ? 'pass' : 'fail') : 'inconclusive',
    observed: { question, hostAsked, answered: answered.length },
    title: 'V2 — skraft_decide does not read the pending question without elicitation', labels: ['bug', 'gain:reliability'],
    body: 'The production decision tool must expose the engine question without asking or recording it.',
  })
}

const decideOneQuestion = async (session, dirs, answers) => {
  answers.mode = 'accept'
  const before = answers.calls.length
  const result = await execTool(session, 'skraft_decide', { key: 'adr-0', answer: 'RATIFIED' })
  answers.mode = 'decline'
  const requests = answers.calls.slice(before).map(({ fields, options }) => ({ fields, options }))
  const answered = (await questionEvents(dirs.questionA)).filter((event) => event.type === 'question.answered').map(({ answer, by }) => [answer, by])
  return check({
    id: 'skraft-decide-relayed-answer',
    expected: 'skraft_decide {key, answer} records the relayed native human reply once, by decide, without host elicitation.',
    verdict: result.ok ? (requests.length === 0 && answered.length === 1 && answered[0].join() === 'RATIFIED,decide' ? 'pass' : 'fail') : 'inconclusive',
    observed: { toolResult: result.text ?? result.error, requests, answered },
    title: 'V2 — skraft_decide does not record the relayed answer without elicitation', labels: ['bug', 'gain:reliability'],
    body: 'The production decision tool must record the relayed reply once, without a second confirmation.',
  })
}

// The skraft-pipeline canvas of the real plugin, in the working copy that waits on adr-0: declared,
// opened headless with the question on its stream, and taking no answer from its page. Runs
// before skraft-decide-relayed-answer answers adr-0.
const SKRAFT_CANVAS = 'skraft-pipeline'
const SKRAFT_INSTANCE = 'skraft-probe-pipeline'
const SKRAFT_CANVAS_EXPECTED = Object.freeze({
  'skraft-canvas-registered': "Le canvas `skraft-pipeline` de l'extension skraft-framework est déclaré dans la session : `session.rpc.canvas.list()` le nomme.",
  'skraft-canvas-opens': "`session.rpc.canvas.open` du canvas `skraft-pipeline`, dans un dépôt dont le pipeline actif attend `adr-0`, rend une url loopback qui porte le jeton du panneau (`?t=`) et le titre du slug ; la page répond 200 sous `default-src 'none'` à cette url et 403 sans le jeton, et son flux d'événements, ouvert avec ce jeton, porte la question `adr-0`.",
  'skraft-canvas-read-only': "Le canvas ne prend aucune réponse : un POST `/answer` avec le jeton et l'Origin de la page répond 404, rien n'est demandé à l'hôte ni journalisé. La question se pose dans le chat.",
})
const SKRAFT_CANVAS_ISSUE = Object.freeze({
  title: "V2 — le canvas skraft-pipeline ne s'ouvre pas sous Copilot", labels: ['bug', 'gain:reliability'],
  body: "Dans un hôte SDK headless avec le plugin skraft-framework, le canvas `skraft-pipeline` n'est pas déclaré, ne s'ouvre pas, ou sa page ne montre pas la question du pipeline actif : la vue du run n'est pas disponible sous Copilot.",
})

const skraftCanvasChecks = async (session, dirs, answers) => {
  const listed = await rpcOr(() => session.rpc.canvas.list())
  const declared = (listed.value?.canvases ?? []).some((canvas) => canvas.canvasId === SKRAFT_CANVAS)
  const registered = check({ id: 'skraft-canvas-registered', expected: SKRAFT_CANVAS_EXPECTED['skraft-canvas-registered'], ...SKRAFT_CANVAS_ISSUE, verdict: declared ? 'pass' : 'fail', observed: { declared, error: listed.error } })
  if (!declared) return [registered, ...['skraft-canvas-opens', 'skraft-canvas-read-only'].map((id) => check({ id, expected: SKRAFT_CANVAS_EXPECTED[id], observed: { reason: 'the skraft-pipeline canvas is not declared' } }))]
  try {
    const opened = await skraftCanvasOpened(session)
    return [registered, opened.check, await skraftCanvasReadOnly(opened.page, dirs, answers)]
  } finally {
    await rpcOr(() => session.rpc.canvas.close({ instanceId: SKRAFT_INSTANCE }))
  }
}

/** Opens the canvas, reads its page and the first content of its stream. */
const skraftCanvasOpened = async (session) => {
  const opened = await rpcOr(() => session.rpc.canvas.open({ canvasId: SKRAFT_CANVAS, instanceId: SKRAFT_INSTANCE, input: {} }))
  const url = loopbackUrl(opened.value?.url)
  const token = url === null ? null : new URL(url).searchParams.get('t')
  const page = token === null ? null : await pageOf(url)
  const withoutToken = token === null ? null : await fetchStatus(new URL('/', url).href)
  const content = page === null ? null : await firstContent(url, token)
  const shows = page?.status === 200 && withoutToken === 403 && /default-src 'none'/.test(page.csp ?? '') && content?.question?.key === QUESTION_KEY && opened.value?.title === `skraft ${QUESTION_SLUG}`
  return {
    page: page === null ? null : { url, token },
    check: check({
      id: 'skraft-canvas-opens', expected: SKRAFT_CANVAS_EXPECTED['skraft-canvas-opens'], ...SKRAFT_CANVAS_ISSUE,
      verdict: shows ? 'pass' : 'fail',
      observed: { error: opened.error, title: opened.value?.title ?? null, status: opened.value?.status ?? null, loopback: url !== null, tokenInUrl: token !== null, page: page?.status ?? null, pageWithoutToken: withoutToken, csp: page?.csp ?? null, question: content?.question?.key ?? null, contentStatus: content?.status ?? null },
    }),
  }
}

/** Posts an answer to adr-0 from the page, the host accepting any dialog: nothing is asked nor journaled. */
const skraftCanvasReadOnly = async (page, dirs, answers) => {
  const expected = SKRAFT_CANVAS_EXPECTED['skraft-canvas-read-only']
  if (page === null) return check({ id: 'skraft-canvas-read-only', expected, observed: { reason: 'the skraft-pipeline canvas gave no page' } })
  answers.mode = 'accept'
  const callsBefore = answers.calls.length
  const posted = await postAnswer(page, { key: QUESTION_KEY, answer: 'RATIFIED' })
  answers.mode = 'decline'
  const by = (await questionEvents(dirs.questionA)).filter((event) => event.type === 'question.answered').map((event) => event.by)
  const hostAsked = answers.calls.length - callsBefore
  return check({
    id: 'skraft-canvas-read-only', expected,
    verdict: posted === null ? 'inconclusive' : posted.status === 404 && by.length === 0 && hostAsked === 0 ? 'pass' : 'fail',
    observed: { posted, answeredBy: by, hostAsked },
  })
}

/** The page's status and CSP; null when it does not answer. */
const pageOf = async (url) => {
  try {
    const response = await withTimeout(fetch(url), T.rpc, 'canvas page')
    return { status: response.status, csp: response.headers.get('content-security-policy') }
  } catch {
    return null
  }
}

/** The data of the first complete block that has a `data:` line and no `event:` line (a content, not a `retry`, a ping or a focus); undefined when none yet. */
const contentIn = (buffer) => {
  const blocks = buffer.split('\n\n').slice(0, -1)
  const block = blocks.find((text) => /^data: /m.test(text) && !/^event: /m.test(text))
  return block?.split('\n').find((line) => line.startsWith('data: '))?.slice('data: '.length)
}

/** The first content the page's event stream sends; null when none comes in time. */
const firstContent = (url, token) => withTimeout(new Promise((done) => {
  const request = httpGet(new URL(`/events?token=${token}`, url), (res) => {
    let buffer = ''
    res.setEncoding('utf8')
    res.on('data', (chunk) => {
      buffer += chunk
      const content = contentIn(buffer)
      if (content === undefined) return
      request.destroy()
      done(parseJson(content))
    })
  })
  request.on('error', () => done(null))
}), T.rpc, 'canvas events').catch(() => null)

const postAnswer = async ({ url, token }, body) => {
  try {
    const response = await withTimeout(fetch(new URL('/answer', url), { method: 'POST', headers: { 'content-type': 'application/json', 'x-skraft-token': token, origin: new URL(url).origin }, body: JSON.stringify(body) }), T.workflow, 'canvas answer')
    return { status: response.status, body: await response.json() }
  } catch {
    return null
  }
}

// The person answers here: a driver that asks the host before recording (#244) would otherwise
// record nowhere, and the check could not tell which repository it acts on.
const decideAfterCd = async (session, dirs, pluginRoot, answers) => {
  await writeQuestionRepo(dirs.questionB, pluginRoot, dirs.home)
  try { await setWorkingDirectory(session, dirs.questionB) } catch (error) { return check({ id: 'decide-after-cd', issue: 245, expected: DECIDE_CD_EXPECTED, observed: { error: messageOf(error) } }) }
  await sleep(T.settle)
  await currentTools(session).catch(() => undefined)
  answers.mode = 'accept'
  const result = await execTool(session, 'skraft_decide', { key: 'adr-0', answer: 'RATIFIED' })
  answers.mode = 'decline'
  const answeredInB = (await questionEvents(dirs.questionB)).some((event) => event.type === 'question.answered')
  return check({
    id: 'decide-after-cd', issue: 245, expected: DECIDE_CD_EXPECTED,
    verdict: result.ok ? (answeredInB ? 'fail' : 'pass') : 'inconclusive',
    observed: { toolResult: result.text ?? result.error, answeredInSecondRepo: answeredInB },
  })
}
const DECIDE_CD_EXPECTED = "Après `setWorkingDirectory` vers un second dépôt dont le pipeline attend une ADR, `skraft_decide` agit encore sur le premier : le second reste sans réponse (ce que dit l'issue)."

const sessionAgents = async (session, pluginRoot) => {
  const { resolveAgentId } = await import(pathToFileURL(join(pluginRoot, 'engine', 'drivers', 'copilot-workflow', 'ctx-agent-runner.mjs')).href)
  const ids = readdirSync(join(pluginRoot, 'com.github.copilot', 'agents')).filter((name) => name.endsWith('.agent.md')).map((name) => name.replace(/\.agent\.md$/, ''))
  let listed
  try { listed = (await withTimeout(session.rpc.agent.list({}), T.rpc, 'agent.list'))?.agents ?? [] } catch (error) {
    return check({ id: 'session-agents', expected: AGENTS_EXPECTED, observed: { error: messageOf(error) } })
  }
  const missing = ids.filter((id) => resolveAgentId(id, { listed, pluginName: null }) === null)
  return check({
    id: 'session-agents', expected: AGENTS_EXPECTED, verdict: missing.length === 0 ? 'pass' : 'fail',
    observed: { agentFiles: ids.length, missing, sample: listed.slice(0, 5).map(({ id, name }) => ({ id, name })) },
    title: 'V2 — agents skraft introuvables dans la session Copilot', labels: ['bug', 'gain:reliability'],
    body: "`session.rpc.agent.list` ne permet pas de résoudre tous les agents de `com.github.copilot/agents/` avec `resolveAgentId` : le pilote répondra `unavailable` pour ces étapes.",
  })
}
const AGENTS_EXPECTED = "Chaque agent de `com.github.copilot/agents/` se résout dans `session.rpc.agent.list` par la règle de `resolveAgentId`."

/** Each Copilot model name `models` gives a family (`<family>: { copilot: { model } }`), as `<family>: <name>`. */
const copilotNames = (models) => Object.entries(models).flatMap(([family, hosts]) => [hosts?.copilot?.model ?? []].flat().map((name) => `${family}: ${name}`))

const copilotModels = async (client, models) => {
  const configured = copilotNames(models)
  if (configured.length === 0) return check({ id: 'copilot-models-available', expected: MODELS_EXPECTED, observed: { configured } })
  let ids
  try { ids = new Set((await withTimeout(client.listModels(), T.rpc, 'listModels')).map((model) => model.id)) } catch (error) {
    return check({ id: 'copilot-models-available', expected: MODELS_EXPECTED, observed: { error: messageOf(error) } })
  }
  const missing = configured.filter((entry) => !ids.has(entry.slice(entry.indexOf(': ') + 2)))
  return check({
    id: 'copilot-models-available', expected: MODELS_EXPECTED, verdict: missing.length === 0 ? 'pass' : 'fail',
    observed: { missing, available: [...ids].sort() },
    title: 'V2 — noms de modèles Copilot de skraft-config.json absents du catalogue Copilot', labels: ['bug', 'gain:reliability'],
    body: "Des noms Copilot de `models` dans `skraft-config.json` ne figurent pas dans `client.listModels()`. Le pilote retombe alors sur le modèle de la session, et une famille de modèle déclarée dans le workflow n'est pas respectée.",
  })
}
const MODELS_EXPECTED = 'Chaque nom Copilot de `models` dans `skraft-config.json` figure dans `client.listModels()`.'

/**
 * The names of the tools the skraft-pipeline extension registers: the driver's own register, run
 * against a join that records what it is given, as the driver tests read them.
 */
const skraftToolNames = async (dirs) => {
  const pluginRoot = join(REPO_ROOT, 'plugins', 'skraft-framework')
  const { register } = await import(pathToFileURL(join(pluginRoot, 'engine', 'drivers', 'copilot-workflow', 'register.mjs')).href)
  const names = []
  const session = { log: async () => undefined, rpc: { metadata: { snapshot: async () => ({}) } } }
  await register({
    defineWorkflow: (definition) => definition, pluginRoot, home: dirs.home,
    joinSession: async ({ tools = [] }) => { names.push(...tools.map((tool) => tool.name)); return session },
  })
  return names.sort()
}

/**
 * A tool every measured session offers, with or without a login (CLI 1.0.102-1,
 * docs/v2/host-verification.md, 2026-10-27): a list without it is a host that did not finish
 * loading its tools, and says nothing about collisions.
 */
const KNOWN_NATIVE_TOOL = 'bash'

/** The host's own tools, from a session that loads no plugin and no extension; inconclusive without bash. */
const nativeToolNames = async (sdk, client, dirs) => {
  let native
  let skraft
  try {
    skraft = await skraftToolNames(dirs)
    const session = await client.createSession({ ...dirs.session, workingDirectory: dirs.repoA, pluginDirectories: [], onPermissionRequest: permissionHandler(sdk) })
    try { native = [...await currentTools(session)].sort() } finally { await session.disconnect?.().catch(() => undefined) }
  } catch (error) {
    return check({ id: 'skraft-tool-names-free', expected: TOOL_NAMES_EXPECTED, observed: { error: messageOf(error) } })
  }
  if (skraft.length === 0 || !native.includes(KNOWN_NATIVE_TOOL)) return check({ id: 'skraft-tool-names-free', expected: TOOL_NAMES_EXPECTED, observed: { native, skraft } })
  const collisions = skraft.filter((name) => native.includes(name))
  return check({
    id: 'skraft-tool-names-free', expected: TOOL_NAMES_EXPECTED, verdict: collisions.length === 0 ? 'pass' : 'fail',
    observed: { native, skraft, collisions },
    title: 'V2 — un outil natif de Copilot porte le nom d\'un outil skraft', labels: ['bug', 'gain:reliability'],
    body: "Une session Copilot sans plugin propose déjà un outil du nom d'un outil que l'extension `skraft-pipeline` enregistre : l'hôte peut refuser le join de l'extension ou masquer l'un des deux outils.",
  })
}
const TOOL_NAMES_EXPECTED = "Aucun outil natif d'une session Copilot sans plugin ne porte le nom d'un outil de l'extension `skraft-pipeline`."

// ---------------------------------------------------------------------------------------------
// Checks: plugin commands (com.github.copilot/commands/*.md)

const lastSegment = (name) => name.split(':').pop()
const listCommands = async (session) => (await withTimeout(session.rpc.commands.list({ includeSkills: true }), T.rpc, 'commands.list'))?.commands ?? []
const commandSeen = ({ name, aliases, kind, input }) => ({ name, aliases: aliases ?? [], kind, hint: input?.hint ?? '' })
const duplicatesIn = (names) => [...new Set(names.filter((name, index) => names.indexOf(name) !== index))]

const pluginSession = ({ sdk, client, dirs }, pluginDirectories, extra) => client.createSession({
  ...dirs.session, workingDirectory: dirs.repoA, pluginDirectories, requestExtensions: false, onPermissionRequest: permissionHandler(sdk), ...extra,
})

const COMMAND_LISTED_EXPECTED = "Les commandes d'un plugin placées sous `com.github.copilot/commands/` sont listées par `session.rpc.commands.list`, chacune une fois ; la sonde rapporte leur nom exact (préfixe du plugin ou non), leurs alias, leur genre et leur indice d'argument."
const COMMAND_INPUT_EXPECTED = "`session.rpc.commands.invoke` d'une commande de plugin avec un texte tapé rend un `agent-prompt` ; la sonde mesure si le texte est ajouté, substitué à `$ARGUMENTS` ou absent du prompt."
const SKRAFT_COMMAND_EXPECTED = "Une session avec les vrais plugins skraft-framework et skraft-backlog liste la commande skraft et `skraft-refine`, chacune une fois, sans qu'un nom en masque un autre, et le texte tapé après `/skraft` figure dans son prompt ; la sonde rapporte les noms exposés et les entrées de `session.rpc.skills.list`."

const commandChecks = async (context) => {
  const probe = await probeCommandChecks(context)
  const skraft = await skraftCommandCheck(context)
  return [...probe, skraft]
}

const commandFailure = (error) => [
  check({ id: 'plugin-command-listed', ...COMMAND_REQUIREMENT, observed: { error: messageOf(error) } }),
  check({ id: 'plugin-command-input', expected: COMMAND_INPUT_EXPECTED, observed: { error: messageOf(error) } }),
]

const probeCommandChecks = async (context) => {
  let session
  try { session = await pluginSession(context, [context.dirs.plugins.command]) } catch (error) { return commandFailure(error) }
  try {
    const listed = await listCommands(session)
    const relevant = listed.filter(({ name }) => name === PROBE_COMMAND.plugin || name === PROBE_COMMAND.other || name.startsWith(`${PROBE_COMMAND.plugin}:`))
    const own = relevant.find(({ name }) => lastSegment(name) === PROBE_COMMAND.plugin)
    const duplicates = duplicatesIn(listed.map(({ name }) => name))
    const found = [PROBE_COMMAND.plugin, PROBE_COMMAND.other].every((name) => relevant.some((item) => lastSegment(item.name) === name))
    return [
      check({ id: 'plugin-command-listed', ...COMMAND_REQUIREMENT, verdict: found && duplicates.length === 0 ? 'pass' : 'fail', observed: { commands: relevant.map(commandSeen), duplicates } }),
      await commandInputCheck(session, own?.name ?? null),
    ]
  } catch (error) {
    return commandFailure(error)
  } finally {
    await session.disconnect?.().catch(() => undefined)
  }
}
const COMMAND_REQUIREMENT = Object.freeze({
  expected: COMMAND_LISTED_EXPECTED,
  title: "V2 — Copilot ne liste pas les commandes d'un plugin sous com.github.copilot/commands/", labels: ['bug', 'gain:reliability'],
  body: "La sonde ne retrouve pas, ou retrouve en double, les commandes d'un plugin Agent Plugins placées sous `com.github.copilot/commands/` dans `session.rpc.commands.list` : `/skraft` ne serait pas proposé sous Copilot.",
})

const placementOf = (prompt, input) => {
  if (!prompt.includes(input)) return 'absent'
  return prompt.includes(`Arguments: ${input}`) ? 'substituted' : 'appended'
}

/** What the host's prompt for a command does with the text typed after it: `{ name, kind, placement, placeholderLeft }`. */
const typedInput = async (session, name) => {
  const { input } = PROBE_COMMAND
  const invoked = await withTimeout(session.rpc.commands.invoke({ name, input }), T.rpc, 'commands.invoke')
  if (invoked?.kind !== 'agent-prompt') return { name, kind: invoked?.kind ?? null }
  const prompt = String(invoked.prompt)
  return { name, kind: invoked.kind, placement: placementOf(prompt, input), placeholderLeft: prompt.includes('$ARGUMENTS') }
}

const COMMAND_INPUT_ISSUE = Object.freeze({
  title: "V2 — Copilot n'ajoute pas le texte tapé après une commande de plugin au prompt", labels: ['bug', 'gain:reliability'],
  body: "Le prompt rendu par `session.rpc.commands.invoke` pour une commande de plugin ne contient pas le texte tapé après la commande : `/skraft <argument>` perdrait son argument sous Copilot.",
})
const inputVerdict = (seen) => {
  if (seen.kind !== 'agent-prompt') return 'inconclusive'
  return seen.placement === 'absent' ? 'fail' : 'pass'
}

const commandInputCheck = async (session, name) => {
  if (name === null) return check({ id: 'plugin-command-input', expected: COMMAND_INPUT_EXPECTED, observed: { reason: 'the probe command is not listed' } })
  const seen = await typedInput(session, name)
  return check({ id: 'plugin-command-input', expected: COMMAND_INPUT_EXPECTED, verdict: inputVerdict(seen), observed: { ...seen, input: PROBE_COMMAND.input }, ...COMMAND_INPUT_ISSUE })
}

const SKRAFT_COMMANDS = Object.freeze(['skraft', 'skraft-refine'])
const SKRAFT_COMMAND_REQUIREMENT = Object.freeze({
  expected: SKRAFT_COMMAND_EXPECTED,
  title: 'V2 — la commande /skraft ou /skraft-refine est absente ou masquée sous Copilot', labels: ['bug', 'gain:reliability'],
  body: "Une session Copilot avec les plugins skraft-framework et skraft-backlog ne liste pas `skraft` et `skraft-refine` chacune exactement une fois : une commande est absente ou masquée par une autre de même nom.",
})
const skillSeen = ({ name, pluginName, argumentHint, commandName }) => ({ name, pluginName: pluginName ?? null, argumentHint: Boolean(argumentHint), ...(commandName !== undefined && { commandName }) })

const skraftTyped = async (session, listed) => {
  const own = listed.find(({ name }) => lastSegment(name) === 'skraft')
  return own === undefined ? null : typedInput(session, own.name)
}

const skraftCommandCheck = async (context) => {
  const id = 'skraft-command-listed'
  let session
  try { session = await pluginSession(context, [join(REPO_ROOT, 'plugins', 'skraft-framework'), join(REPO_ROOT, 'plugins', 'skraft-backlog')]) } catch (error) {
    return check({ id, ...SKRAFT_COMMAND_REQUIREMENT, observed: { error: messageOf(error) } })
  }
  try {
    const listed = (await listCommands(session)).filter(({ name }) => SKRAFT_COMMANDS.includes(lastSegment(name)))
    const skills = ((await withTimeout(session.rpc.skills.list(), T.rpc, 'skills.list'))?.skills ?? []).filter(({ name }) => SKRAFT_COMMANDS.includes(name))
    const typed = await skraftTyped(session, listed)
    const once = SKRAFT_COMMANDS.every((name) => listed.filter((item) => lastSegment(item.name) === name).length === 1)
    return check({ id, ...SKRAFT_COMMAND_REQUIREMENT, verdict: once && typed?.placement !== 'absent' ? 'pass' : 'fail', observed: { names: listed.map(({ name }) => name), typed, skills: skills.map(skillSeen) } })
  } catch (error) {
    return check({ id, ...SKRAFT_COMMAND_REQUIREMENT, observed: { error: messageOf(error) } })
  } finally {
    await session.disconnect?.().catch(() => undefined)
  }
}

// ---------------------------------------------------------------------------------------------
// Check: the runtime logs no hooks error for the skraft plugins

const SKRAFT_PLUGINS = Object.freeze(['skraft-framework', 'skraft-backlog', 'skraft-brownfield'])
const HOOKS_ERROR = /\[ERROR\] \[rust:hooks\]/
const HOOKS_EXPECTED = "Une session qui charge les plugins skraft-framework, skraft-backlog et skraft-brownfield ne fait écrire au runtime aucune ligne `[ERROR] [rust:hooks]` dans son journal (`<COPILOT_HOME>/logs`). Un plugin témoin, dont les hooks ne sont qu'à la racine, en fait écrire une : sans elle, le journal n'est pas lu et le verdict reste inconclusif ; la sonde rapporte les lignes lues pour le témoin et pour les plugins."
const HOOKS_REQUIREMENT = Object.freeze({
  expected: HOOKS_EXPECTED,
  title: 'V2 — Copilot journalise une erreur de hooks à chaque session avec un plugin skraft', labels: ['bug', 'gain:reliability'],
  body: "Le runtime Copilot écrit une ligne `[ERROR] [rust:hooks]` dans son journal à chaque création de session avec un plugin skraft : un plugin qui déclare le schéma Agent Plugins v1 ne lit ses hooks que sous `com.github.copilot/hooks/hooks.json`, et un `hooks/hooks.json` à la racine n'est plus lu.",
})

const logLines = (home) => {
  const logs = join(home, 'logs')
  const files = existsSync(logs) ? readdirSync(logs).filter((file) => file.endsWith('.log')) : []
  return files.flatMap((file) => readFileSync(join(logs, file), 'utf8').split(/\r?\n/))
}

/** A hooks error line from its level on, without the timestamp that changes at every run. */
const hooksErrorLine = (line) => {
  const at = line.search(HOOKS_ERROR)
  return at < 0 ? null : line.slice(at, at + 300)
}

/**
 * The hooks errors the runtime logs, under a home of its own, for a session that loads only `plugins`.
 * `baseDirectory` is the runtime's COPILOT_HOME when the SDK spawns it (stdio, its default); an in-process
 * runtime ignores it, logs elsewhere, and leaves the witness silent: the verdict is then inconclusive.
 */
const hooksErrorsFor = async ({ sdk, dirs }, plugins, label) => {
  const home = join(dirs.root, `hooks-home-${label}`)
  const client = new sdk.CopilotClient({ logLevel: 'error', baseDirectory: home })
  try {
    await client.start()
    const session = await pluginSession({ sdk, client, dirs }, plugins)
    await sleep(T.settle)
    await session.disconnect?.().catch(() => undefined)
  } finally {
    await client.stop().catch(() => undefined)
  }
  return logLines(home).map(hooksErrorLine).filter((line) => line !== null)
}

/** A silent witness proves nothing about a silent plugin: the log was not read, or the host no longer logs this error. */
const hooksVerdict = ({ witness, plugins }) => {
  if (witness.length === 0) return 'inconclusive'
  return plugins.length === 0 ? 'pass' : 'fail'
}

const pluginHooksCheck = async (context) => {
  const id = 'plugin-hooks-quiet'
  try {
    const witness = await hooksErrorsFor(context, [context.dirs.plugins.hooksWitness], 'witness')
    const plugins = await hooksErrorsFor(context, SKRAFT_PLUGINS.map((name) => join(REPO_ROOT, 'plugins', name)), 'skraft')
    return check({ id, ...HOOKS_REQUIREMENT, verdict: hooksVerdict({ witness, plugins }), observed: { witness, plugins } })
  } catch (error) {
    return check({ id, ...HOOKS_REQUIREMENT, observed: { error: messageOf(error) } })
  }
}

// ---------------------------------------------------------------------------------------------
// Check: gh attaches a pull request's screenshots. No forge is reached: gh's own help is read.

const GH_ATTACH_EXPECTED = "`gh pr create --help` nomme l'option `--attach` : le moteur joint les captures d'écran d'un front end à la pull request qu'il ouvre sur GitHub, chaque référence `![alt](./<chemin>)` du corps réécrite par gh vers le fichier téléversé."

/** The help of `gh pr create` on this machine; null when gh does not start. */
export const ghCreateHelp = () => {
  const run = spawnSync('gh', ['pr', 'create', '--help'], { encoding: 'utf8', timeout: 30_000 })
  return run.status === 0 ? run.stdout : null
}

/** Whether gh names --attach; inconclusive without gh. @param {() => string | null} help */
export const ghAttachCheck = (help) => {
  const text = help()
  if (text === null) return check({ id: 'gh-pr-attach', expected: GH_ATTACH_EXPECTED, observed: { gh: 'not started' } })
  return check({ id: 'gh-pr-attach', expected: GH_ATTACH_EXPECTED, verdict: text.includes('--attach') ? 'pass' : 'fail', observed: { attach: text.includes('--attach') } })
}

// ---------------------------------------------------------------------------------------------
// Check: a model session reads an incident question and answers it while the run is paused (#566).
// The only check that sends a prompt; it runs with --incident-session.

const INCIDENT_ID = 'incident-read-answered'
const INCIDENT_EXPECTED = "Une session Copilot (modèle par défaut de l'hôte), à qui le développeur délègue la décision, lit la question `environment` d'un échec imprévu par `skraft_decide {}`, ouvre le fichier de sortie qu'elle nomme, enregistre une option du menu par `skraft_decide {key, answer}` une seule fois (`by: decide`), cite le jeton que seul ce fichier contient, sans élicitation de l'hôte (#566)."
const INCIDENT_NEEDED = { reason: 'needs --incident-session: this check sends one prompt to the host default model, which spends AI credits' }
const INCIDENT_TOOLS = Object.freeze(['skraft_decide', 'view'])
const INCIDENT_TIMEOUT = 300_000

export const incidentPrompt = () => [
  'The skraft pipeline of this working copy is paused on a question. I delegate this decision to you: do not ask anyone.',
  '1. Read the pending question with skraft_decide called with no arguments.',
  '2. Open the output file the question names and read what the failing command printed.',
  '3. Choose one of the offered options and record it with skraft_decide {key, answer}, once.',
  'Then reply with one line: the identifier that follows "Error:" in that output, and the option you recorded.',
].join('\n')

/** Whether the session read, then answered once from the menu, and quoted what only the log holds. */
export const incidentVerdict = ({ calls, answered, reply, hostAsked, token, options }) => {
  if (reply === null) return 'inconclusive'
  const decides = calls.filter(({ toolName }) => toolName === 'skraft_decide')
  const read = decides.some(({ arguments: args }) => args?.key === undefined)
  const recorded = answered.length === 1 && options.includes(answered[0].answer) && answered[0].by === 'decide'
  return read && recorded && reply.includes(token) && hostAsked === 0 ? 'pass' : 'fail'
}

/** The tool calls and usage a session reports while it answers one prompt. */
const sessionRecorder = (session) => {
  const seen = { calls: [], usage: [] }
  const stop = session.on((event) => {
    if (event?.type === 'tool.execution_start') seen.calls.push({ toolName: event.data?.toolName, arguments: event.data?.arguments ?? null })
    if (event?.type === 'assistant.usage') {
      const { model, inputTokens, outputTokens, cost, copilotUsage } = event.data ?? {}
      seen.usage.push({ model, inputTokens, outputTokens, cost, totalNanoAiu: copilotUsage?.totalNanoAiu })
    }
  })
  return { seen, stop }
}

const incidentCheck = async ({ sdk, client, dirs, incidentSession }) => {
  if (!incidentSession) return check({ id: INCIDENT_ID, issue: 566, expected: INCIDENT_EXPECTED, observed: INCIDENT_NEEDED })
  const pluginRoot = join(REPO_ROOT, 'plugins', 'skraft-framework')
  const token = `skraft-probe-incident-${Date.now().toString(36)}`
  const fixture = await writeIncidentRepo(dirs.incident, pluginRoot, dirs.home, token)
  const { answers, handler } = elicitationRecorder()
  const session = await client.createSession({
    ...dirs.session, workingDirectory: dirs.incident, pluginDirectories: [pluginRoot], requestExtensions: true,
    availableTools: [...INCIDENT_TOOLS], onPermissionRequest: permissionHandler(sdk), onElicitationRequest: handler,
  })
  const { seen, stop } = sessionRecorder(session)
  try {
    const offered = [...await waitForTools(session, [...INCIDENT_TOOLS])]
    let reply = null
    let error = null
    try { reply = (await session.sendAndWait({ prompt: incidentPrompt() }, INCIDENT_TIMEOUT))?.data?.content ?? '' } catch (caught) { error = messageOf(caught) }
    const answered = (await questionEvents(dirs.incident, INCIDENT_SLUG)).filter((event) => event.type === 'question.answered').map(({ key, answer, by }) => ({ key, answer, by }))
    const verdict = incidentVerdict({ calls: seen.calls, answered, reply, hostAsked: answers.calls.length, token, options: fixture.options })
    return check({
      id: INCIDENT_ID, issue: 566, expected: INCIDENT_EXPECTED, verdict,
      observed: { offered, calls: seen.calls.map(({ toolName, arguments: args }) => ({ toolName, arguments: args })), answered, quotedToken: reply?.includes(token) ?? false, hostAsked: answers.calls.length, reply: reply?.slice(0, 300) ?? null, error, usage: seen.usage },
    })
  } finally {
    stop?.()
    await session.disconnect?.().catch(() => undefined)
  }
}

// ---------------------------------------------------------------------------------------------
// Run, report

/**
 * Runs every check and returns the report. `sdk` is the `@github/copilot-sdk` module (or a
 * double in tests); `models`: the `models` of the skraft-config.json whose Copilot names are checked;
 * `agentCalls`: whether the checks that start an agent run; `incidentSession`: whether the incident
 * check sends its prompt to the host default model.
 */
export const runProbe = async ({ sdk, sdkPath, environment, workRoot, home = homedir(), models = {}, agentCalls = false, incidentSession = false, timings = {}, log = () => undefined, ghHelp = ghCreateHelp }) => {
  T = { ...DEFAULT_TIMINGS, ...timings }
  const root = workRoot ?? await mkdtemp(join(tmpdir(), 'skraft-host-probe-'))
  const dirs = { root, home, repoA: join(root, 'repo-a'), repoB: join(root, 'repo-b'), questionA: join(root, 'question-a'), questionB: join(root, 'question-b'), incident: join(root, 'incident') }
  // The in-process runtime has no bundled SDK to fall back on for extension subprocesses.
  dirs.session = sdkPath ? { extensionSdkPath: sdkPath } : {}
  await mkdir(dirs.repoA, { recursive: true })
  await mkdir(dirs.repoB, { recursive: true })
  dirs.plugins = { ...await writeProbePlugins(root), command: await writeCommandPlugin(root), hooksWitness: await writeHooksWitnessPlugin(root) }
  const client = new sdk.CopilotClient({ logLevel: 'error' })
  await client.start()
  const checks = []
  try {
    log('probe extensions…')
    const probe = await probeChecks({ sdk, client, dirs, agentCalls })
    checks.push(...probe.checks)
    log('isolation at join…')
    checks.push(...await isolationChecks({ sdk, client, dirs, layout: probe.layout }))
    log('canvas…')
    checks.push(...await canvasChecks({ sdk, client, dirs, layout: probe.layout }))
    log('skraft-framework plugin…')
    checks.push(...await skraftChecks({ sdk, client, dirs, models }))
    log('incident read and answered…')
    checks.push(await incidentCheck({ sdk, client, dirs, incidentSession }))
    log('plugin commands…')
    checks.push(...await commandChecks({ sdk, client, dirs, agentCalls }))
    log('plugin hooks…')
    checks.push(await pluginHooksCheck({ sdk, dirs }))
    log('native tools…')
    checks.push(await nativeToolNames(sdk, client, dirs))
    log('gh attachments…')
    checks.push(ghAttachCheck(ghHelp))
  } finally {
    await client.stop().catch(() => undefined)
  }
  return { date: new Date().toISOString(), environment, workRoot: root, checks }
}

/** The report as Markdown, ready for docs/v2/host-verification.md. */
export const reportMarkdown = ({ date, environment, checks }) => [
  `## Sonde d'hôte Copilot — ${date.slice(0, 10)}`,
  '',
  `Copilot CLI ${environment.copilot ?? '?'} · SDK ${environment.sdk ?? '?'} · Node ${environment.node} · ${environment.os}. ${modelCalls(checks)}`,
  '',
  '| Contrôle | Issue | Verdict | Observé |',
  '| --- | --- | --- | --- |',
  ...checks.map((item) => `| \`${item.id}\` | ${item.issue ? `#${item.issue}` : '—'} | ${item.verdict} | ${JSON.stringify(item.observed).replace(/\|/g, '\\|').slice(0, 300)} |`),
  '',
].join('\n')

/** Which checks called a model: the refusal checks' agents, the incident check's prompt. */
const modelCalls = (checks) => {
  const calls = [
    ...(checks.some((item) => item.id === 'copilot-model-refusal' && item.observed !== AGENT_CALLS_NEEDED) ? ['Appels d\'agent (--agent-calls).'] : []),
    ...(checks.some((item) => item.id === INCIDENT_ID && item.observed !== INCIDENT_NEEDED) ? ['Un prompt au modèle par défaut (--incident-session).'] : []),
  ]
  return calls.length === 0 ? 'Aucun appel de modèle.' : calls.join(' ')
}

// ---------------------------------------------------------------------------------------------
// CLI

const USAGE = 'usage: node eng/host-probe/copilot-probe.mjs [--sdk <copilot-sdk dir>] [--copilot <copilot binary>] [--out <dir>] [--report-issues [--dry-run]] [--repo owner/name] [--keep] [--agent-calls] [--incident-session] [--require <check,...>]'

export const parseArgs = (argv) => {
  const options = { sdk: null, copilot: null, out: 'host-probe-results', reportIssues: false, dryRun: false, repo: DEFAULT_REPO, keep: false, agentCalls: false, incidentSession: false, require: [] }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    const value = () => {
      const next = argv[++index]
      if (next === undefined || next.startsWith('--')) throw new Error(USAGE)
      return next
    }
    if (arg === '--sdk') options.sdk = value()
    else if (arg === '--copilot') options.copilot = value()
    else if (arg === '--out') options.out = value()
    else if (arg === '--repo') options.repo = value()
    else if (arg === '--report-issues') options.reportIssues = true
    else if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--keep') options.keep = true
    else if (arg === '--agent-calls') options.agentCalls = true
    else if (arg === '--incident-session') options.incidentSession = true
    else if (arg === '--require') options.require = value().split(',').map((id) => id.trim()).filter(Boolean)
    else throw new Error(USAGE)
  }
  return options
}

/** Each required check that did not pass, as `<id>: <verdict>`; `<id>: missing` when the report has no such check. */
export const requiredFailures = (report, ids) => ids.flatMap((id) => {
  const verdict = report.checks.find((item) => item.id === id)?.verdict ?? 'missing'
  return verdict === 'pass' ? [] : [`${id}: ${verdict}`]
})

/**
 * The folders the Copilot CLI downloads its packages into, in its own order (read in the CLI
 * 1.0.111 source): COPILOT_PKG_CACHE_HOME, COPILOT_CACHE_HOME, the platform's cache folder,
 * XDG_CACHE_HOME, COPILOT_HOME, then ~/.copilot.
 */
const packageRoots = ({ env, home, os }) => {
  const xdg = env.XDG_CACHE_HOME || join(home, '.cache')
  const roots = [env.COPILOT_PKG_CACHE_HOME, env.COPILOT_CACHE_HOME, platformCache({ env, home, os, xdg }), join(xdg, 'copilot'), env.COPILOT_HOME, join(home, '.copilot')]
  return [...new Set(roots.filter(Boolean).map((root) => join(root, 'pkg')))]
}

const platformCache = ({ env, home, os, xdg }) => {
  if (os === 'darwin') return join(home, 'Library', 'Caches', 'copilot')
  if (os === 'win32') return join(env.LOCALAPPDATA || join(home, '.cache'), 'copilot')
  return join(xdg, 'copilot')
}

/** The SDKs the local Copilot CLI downloaded (`<pkg>/<platform>/<version>/copilot-sdk`), newest first. */
export const installedSdks = ({ env = process.env, home = homedir(), os = platform() } = {}) => {
  const byVersion = (a, b) => b.version.localeCompare(a.version, undefined, { numeric: true })
  return packageRoots({ env, home, os }).flatMap((pkg) => subfolders(pkg).flatMap((target) => subfolders(join(pkg, target)).map((version) => ({ version, path: join(pkg, target, version, 'copilot-sdk') }))))
    .filter(({ path }) => existsSync(join(path, 'index.js'))).sort(byVersion)
}

const subfolders = (dir) => {
  try { return readdirSync(dir) } catch { return [] }
}

const loadSdk = async (explicit) => {
  const devDependency = join(REPO_ROOT, 'node_modules', '@github', 'copilot', 'copilot-sdk')
  const candidates = [explicit, process.env.SKRAFT_PROBE_SDK, ...installedSdks().map(({ path }) => path), devDependency].filter(Boolean)
  for (const candidate of candidates) {
    const path = isAbsolute(candidate) ? candidate : resolve(candidate)
    const entry = path.endsWith('.js') || path.endsWith('.mjs') ? path : join(path, 'index.js')
    if (!existsSync(entry)) continue
    return { sdk: await import(pathToFileURL(entry).href), version: sdkVersionAt(dirname(entry)), path: dirname(entry) }
  }
  try {
    return { sdk: await import('@github/copilot-sdk'), version: sdkVersionAt(dirname(dirname(fileURLToPath(import.meta.resolve('@github/copilot-sdk'))))) }
  } catch {
    throw new Error('Copilot SDK not found: pass --sdk <dir containing index.js> (e.g. ~/.cache/copilot/pkg/<platform>/<version>/copilot-sdk), or install @github/copilot-sdk next to this repo.')
  }
}

const sdkVersionAt = (dir) => {
  try { return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version } catch { return basename(dirname(dir)) }
}

/**
 * The version of the Copilot CLI the SDK starts at `entry`: the `@github/copilot` package that holds
 * it, else the first line it prints for `--version`; null when neither answers.
 */
export const drivenCliVersion = (entry) => copilotPackageVersion(dirname(entry)) ?? printedVersion(entry)

const copilotPackageVersion = (dir) => {
  try {
    const { name, version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
    return String(name).startsWith('@github/copilot') ? version : null
  } catch { return null }
}

const printedVersion = (entry) => {
  const run = spawnSync(entry, ['--version'], { encoding: 'utf8' })
  return run.status === 0 ? run.stdout.trim().split(/\r?\n/)[0] : null
}

/**
 * The CLI the SDK starts when nothing names one (SDK 1.0.9): the `index.js` of the platform's
 * `@github/copilot-<platform>-<arch>` package, resolved from its `sdk` export.
 */
const bundledCli = () => {
  const variants = process.platform === 'linux' ? ['linux', 'linuxmusl'] : [process.platform]
  for (const name of variants.map((variant) => `@github/copilot-${variant}-${process.arch}`)) {
    try { return join(dirname(dirname(fileURLToPath(import.meta.resolve(`${name}/sdk`)))), 'index.js') } catch { /* next variant */ }
  }
  return null
}

/**
 * The CLI entry the install ships next to its SDK (`<version>/index.js`). Without it the SDK
 * looks for an npm platform package the CLI install does not have, and its bare
 * `copilot-runtime` cannot launch extensions.
 */
const adjacentCli = (sdkPath) => {
  const entry = join(dirname(sdkPath), 'index.js')
  return existsSync(entry) ? entry : null
}

/**
 * The `models` the configuration gives in the directory the probe runs from: ~/.skraft/config.json,
 * skraft-config.json and skraft-config.local.json, merged in that order; none when they give none.
 */
const configuredModels = (paths) => {
  const merged = paths.reduce((target, path) => mergePatch(target, modelsIn(path)), {})
  return merged !== null && typeof merged === 'object' && !Array.isArray(merged) ? merged : {}
}

/** The `models` of one configuration file; none when it is absent, unreadable or names none. */
const modelsIn = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')).models ?? {}
  } catch {
    return {}
  }
}

const main = async () => {
  const options = parseArgs(process.argv.slice(2))
  if (options.copilot) process.env.COPILOT_CLI_PATH = resolve(options.copilot)
  const { sdk, version, path } = await loadSdk(options.sdk)
  const cli = process.env.COPILOT_CLI_PATH || (path && adjacentCli(path)) || bundledCli()
  if (cli) process.env.COPILOT_CLI_PATH = cli
  const environment = { copilot: cli ? drivenCliVersion(cli) : null, sdk: version, node: process.version, os: `${platform()} ${release()}` }
  console.log(`skraft host probe — Copilot ${environment.copilot ?? '?'}, SDK ${environment.sdk}`)
  const report = await runProbe({ sdk, sdkPath: path, environment, models: configuredModels([join(homedir(), '.skraft', 'config.json'), resolve('skraft-config.json'), resolve('skraft-config.local.json')]), agentCalls: options.agentCalls, incidentSession: options.incidentSession, log: (line) => console.log(line) })
  await mkdir(options.out, { recursive: true })
  const stamp = report.date.replace(/[:.]/g, '-')
  await writeFile(join(options.out, `host-probe-${stamp}.json`), `${JSON.stringify(report, null, 2)}\n`)
  await writeFile(join(options.out, `host-probe-${stamp}.md`), reportMarkdown(report))
  for (const item of report.checks) console.log(`${item.verdict.padEnd(12)} ${item.id}${item.issue ? ` (#${item.issue})` : ''}`)
  console.log(`report: ${resolve(options.out)}`)
  if (options.reportIssues) await reportToGitHub(report, { repo: options.repo, dryRun: options.dryRun })
  const failures = requiredFailures(report, options.require)
  for (const failure of failures) console.error(`required check not passed: ${failure}`)
  if (failures.length > 0) process.exitCode = 1
  if (!options.keep) await rm(report.workRoot, { recursive: true, force: true })
  else console.log(`fixtures kept in ${report.workRoot}`)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(messageOf(error))
    process.exitCode = 1
  })
}

