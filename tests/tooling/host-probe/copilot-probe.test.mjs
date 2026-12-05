import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { drivenCliVersion, installedSdks, parseArgs, reportMarkdown, requiredFailures, runProbe, toolText } from '../../../eng/host-probe/copilot-probe.mjs'
import { planIssueActions } from '../../../eng/host-probe/issues.mjs'
import { CONFIGURED_MODELS, NATIVE_TOOLS, REFUSALS, WORKFLOWS_UNAVAILABLE, notRegistered, simulatedSdk } from './simulated-copilot-host.mjs'

const SHARED_MCP_TOOLS = ['skraft_answer', 'skraft_deliver', 'skraft_design', 'skraft_doctor', 'skraft_draft', 'skraft_init', 'skraft_journal', 'skraft_migrate', 'skraft_next', 'skraft_precheck', 'skraft_record', 'skraft_repl', 'skraft_repl_reset', 'skraft_report', 'skraft_status', 'skraft_workflow_check', 'skraft_workflow_diff', 'skraft_workflow_eject']
const FAST = { tools: 50, isolationTools: 50, poll: 10, settle: 0 }
const ENVIRONMENT = { copilot: '1.0.100', sdk: 'test', node: 'v22', os: 'linux' }

/** What `gh pr create --help` prints since gh 2.103.3, trimmed to its flag. */
const GH_HELP = '      --attach file          Attach an image or video file, in \'<file>#<image alt text>\' format\n'

const probe = async (t, host, models = CONFIGURED_MODELS, agentCalls = false, incidentSession = false, ghHelp = () => GH_HELP) => {
  const workRoot = await mkdtemp(join(tmpdir(), 'skraft-host-probe-test-'))
  t.after(() => rm(workRoot, { recursive: true, force: true }))
  const home = join(workRoot, 'home')
  const report = await runProbe({ sdk: simulatedSdk({ ...host, home }), environment: ENVIRONMENT, workRoot, home, models, agentCalls, incidentSession, timings: FAST, ghHelp })
  return { report, verdicts: Object.fromEntries(report.checks.map((item) => [item.id, item.verdict])) }
}

test('on a host that behaves as the issues say, every host premise is measured, the fixed driver no longer shows the premises of its issues, and every requirement passes', async (t) => {
  const { report, verdicts } = await probe(t)

  assert.deepEqual(verdicts, {
    'extension-loads-agent-plugins': 'pass',
    'extension-loads-claude-plugin': 'pass',
    'cwd-after-cd': 'pass',
    'snapshot-working-directory': 'pass',
    'confirm-from-tool': 'pass',
    'confirm-in-autopilot': 'pass',
    'confirm-from-workflow': 'pass',
    'confirm-joined-session-from-workflow': 'pass',
    'select-joined-session-from-workflow': 'pass',
    'input-joined-session-from-workflow': 'pass',
    'throwing-workflow': 'pass',
    'workflow-undeclared-phase': 'pass',
    'copilot-model-refusal': 'inconclusive',
    'copilot-effort-refusal': 'inconclusive',
    'agent-skills-preload': 'inconclusive',
    'broken-workflow-isolation': 'pass',
    'bad-tool-name-isolation': 'pass',
    'canvas-accepted-at-join': 'pass',
    'canvas-open-headless': 'pass',
    'canvas-action-invoke': 'pass',
    'confirm-from-canvas': 'pass',
    'canvas-close': 'pass',
    'canvas-reopen-other-tab': 'pass',
    'canvas-agent-tools': 'pass',
    'skraft-extension-loaded': 'pass',
    'skraft-workflow-registered': 'pass',
    'unknown-arg-ignored': 'fail',
    'decide-without-confirm': 'fail',
    'skraft-decide-read-question': 'pass',
    'skraft-canvas-registered': 'pass',
    'skraft-canvas-opens': 'pass',
    'skraft-canvas-read-only': 'pass',
    'skraft-decide-relayed-answer': 'pass',
    'decide-after-cd': 'fail',
    'skraft-mcp-server-loaded': 'pass',
    'skraft-repl-listed': 'pass',
    'skraft-mcp-loop-hidden': 'pass',
    'skraft-design-listed': 'pass',
    'skraft-run-tools-listed': 'pass',
    'session-agents': 'pass',
    'plugin-skills-listed': 'pass',
    'agent-mcp-reach': 'pass',
    'agent-repl-reach': 'pass',
    'agent-precheck-reach': 'pass',
    'copilot-models-available': 'pass',
    'incident-read-answered': 'inconclusive',
    'skraft-tool-names-free': 'pass',
    'plugin-command-listed': 'pass',
    'plugin-command-input': 'pass',
    'skraft-command-listed': 'pass',
    'plugin-hooks-quiet': 'pass',
    'gh-pr-attach': 'pass',
  })
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-mcp-server-loaded').observed, { servers: [{ name: 'skraft', status: 'connected', sourcePlugin: 'skraft-framework' }], tools: SHARED_MCP_TOOLS })
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-mcp-loop-hidden').observed, { offered: [] })
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-design-listed').observed, { listed: ['skraft_design', 'skraft_next', 'skraft_record'] })
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-tool-names-free').observed, { native: ['bash', 'edit', 'view'], skraft: ['skraft_decide'], collisions: [] })
  assert.deepEqual(report.checks.find((item) => item.id === 'bad-tool-name-isolation').observed, { status: 'rpc-error', error: notRegistered('skraft-probe-iso') })
  const decided = report.checks.find((item) => item.id === 'decide-without-confirm')
  assert.deepEqual(decided.observed.answeredBy, [])
  assert.equal(decided.observed.hostAsked, 0)
  assert.equal(report.checks.find((item) => item.id === 'decide-after-cd').observed.answeredInSecondRepo, true)
  assert.deepEqual(['select', 'input'].map((kind) => report.checks.find((item) => item.id === `${kind}-joined-session-from-workflow`).observed), [
    { accepted: { elicitation: true, value: 'RATIFIED' }, declined: { elicitation: true, value: null }, requests: [{ fields: ['selection'], options: ['RATIFIED', 'REJECTED'] }, { fields: ['selection'], options: ['RATIFIED', 'REJECTED'] }] },
    { accepted: { elicitation: true, value: 'skraft probe instruction' }, declined: { elicitation: true, value: null }, requests: [{ fields: ['value'], options: null }, { fields: ['value'], options: null }] },
  ])
})

test('a tool of the plugin MCP server is offered to the agent whose tools name it, and to no other; a host that ignores that list fails the check', async (t) => {
  const reachOf = (report) => report.checks.find((item) => item.id === 'agent-mcp-reach')

  const gated = reachOf((await probe(t)).report)
  assert.equal(gated.verdict, 'pass')
  assert.ok(gated.observed.declared.includes('skraft-skraft_doctor'), 'the agent that declares the tool is offered it')
  assert.ok(!gated.observed.control.includes('skraft-skraft_doctor'), 'the agent that declares another tool is not')
  assert.deepEqual(gated.observed.declaredAs, ['skraft/skraft_doctor'])

  const ignored = reachOf((await probe(t, { agentTools: 'ignored' })).report)
  assert.equal(ignored.verdict, 'fail')
  assert.ok(ignored.observed.control.includes('skraft-skraft_doctor'), 'a host that ignores the list hands the tool to an agent that never asked for it')
})

test('the REPL is two tools: both are listed by the server, both reach the agent whose tools name them, and neither reaches another; a host that ignores that list fails the check', async (t) => {
  const { report } = await probe(t)
  const listed = report.checks.find((item) => item.id === 'skraft-repl-listed')
  const reach = report.checks.find((item) => item.id === 'agent-repl-reach')

  assert.deepEqual([listed.verdict, listed.observed], ['pass', { listed: ['skraft_repl', 'skraft_repl_reset'] }])
  assert.deepEqual([reach.verdict, reach.observed.tools, reach.observed.declaredAs], ['pass', ['skraft-skraft_repl', 'skraft-skraft_repl_reset'], ['skraft/skraft_repl', 'skraft/skraft_repl_reset']])
  assert.ok(reach.observed.tools.every((tool) => reach.observed.declared.includes(tool) && !reach.observed.control.includes(tool)))

  const ignored = (await probe(t, { agentTools: 'ignored' })).report.checks.find((item) => item.id === 'agent-repl-reach')
  assert.equal(ignored.verdict, 'fail')
})

test('a delivery, a pre-check and a relayed answer are tools the server lists; the pre-check reaches the agent whose descriptor declares it as skraft/skraft_precheck, and no other; every skill the plugin ships is listed', async (t) => {
  const { report } = await probe(t)
  const of = (/** @type {any} */ found, /** @type {string} */ id) => found.checks.find((item) => item.id === id)

  assert.deepEqual([of(report, 'skraft-run-tools-listed').verdict, of(report, 'skraft-run-tools-listed').observed], ['pass', { listed: ['skraft_answer', 'skraft_deliver', 'skraft_precheck'] }])
  const reach = of(report, 'agent-precheck-reach')
  assert.deepEqual([reach.verdict, reach.observed.tools, reach.observed.declaredAs], ['pass', ['skraft-skraft_precheck'], ['skraft/skraft_precheck']])
  assert.ok(reach.observed.declared.includes('skraft-skraft_precheck') && !reach.observed.control.includes('skraft-skraft_precheck'))
  const skills = of(report, 'plugin-skills-listed')
  assert.deepEqual([skills.verdict, skills.observed.missing], ['pass', []])
  assert.ok(skills.observed.skills > 0)

  const ignored = (await probe(t, { agentTools: 'ignored' })).report
  assert.equal(of(ignored, 'agent-precheck-reach').verdict, 'fail')
  const unlisted = of((await probe(t, { skills: 'none' })).report, 'plugin-skills-listed')
  assert.deepEqual([unlisted.verdict, unlisted.observed.missing.length], ['fail', skills.observed.skills])
})

test('with --agent-calls, a skill an agent lists under skills is measured as preloaded only when that agent knows its token and its twin without the field does not', async (t) => {
  const knowsOf = (report) => report.checks.find((item) => item.id === 'agent-skills-preload')
  assert.deepEqual(knowsOf((await probe(t, {})).report).observed.reason, 'needs --agent-calls: each of these checks starts one agent, which may spend AI credits')

  const preloads = knowsOf((await probe(t, { preload: 'preloads' }, CONFIGURED_MODELS, true)).report)
  assert.deepEqual([preloads.verdict, preloads.observed.preloadingKnows, preloads.observed.plainKnows], ['pass', true, false])

  const ignores = knowsOf((await probe(t, { preload: 'ignores' }, CONFIGURED_MODELS, true)).report)
  assert.deepEqual([ignores.verdict, ignores.observed.preloadingKnows, ignores.observed.plainKnows], ['fail', false, false])

  const leaks = knowsOf((await probe(t, { preload: 'everyone-knows' }, CONFIGURED_MODELS, true)).report)
  assert.deepEqual([leaks.verdict, leaks.observed.plainKnows], ['inconclusive', true])

  const unlisted = knowsOf((await probe(t, { preload: 'preloads', agents: [] }, CONFIGURED_MODELS, true)).report)
  assert.deepEqual([unlisted.verdict, unlisted.observed.reason], ['inconclusive', 'the probe agents are not in session.rpc.agent.list'])
})

test('without --agent-calls no agent is started; with it, a refusal of the model or of the effort passes when the driver reads it as such, or when the host accepts the call', async (t) => {
  const { report } = await probe(t)
  assert.deepEqual(report.checks.find((item) => item.id === 'copilot-effort-refusal').observed.reason, 'needs --agent-calls: each of these checks starts one agent, which may spend AI credits')
  assert.match(reportMarkdown(report), /Aucun appel de modèle/)

  const called = await probe(t, {}, CONFIGURED_MODELS, true)
  assert.deepEqual(['copilot-model-refusal', 'copilot-effort-refusal'].map((id) => called.report.checks.find((item) => item.id === id)), [
    { id: 'copilot-model-refusal', verdict: 'pass', expected: called.report.checks.find((item) => item.id === 'copilot-model-refusal').expected, observed: { asked: { model: 'skraft-probe-no-such-model' }, accepted: false, error: REFUSALS.model, classified: 'model' }, title: 'V2 — refus Copilot non reconnu par le pilote (copilot-model-refusal)', labels: ['bug', 'gain:reliability'], body: called.report.checks.find((item) => item.id === 'copilot-model-refusal').body },
    { id: 'copilot-effort-refusal', verdict: 'pass', expected: called.report.checks.find((item) => item.id === 'copilot-effort-refusal').expected, observed: { asked: { model: 'copilot-small', reasoningEffort: 'max' }, accepted: false, error: REFUSALS.effort, classified: 'effort' }, title: 'V2 — refus Copilot non reconnu par le pilote (copilot-effort-refusal)', labels: ['bug', 'gain:reliability'], body: called.report.checks.find((item) => item.id === 'copilot-effort-refusal').body },
  ])
  assert.match(reportMarkdown(called.report), /Appels d'agent \(--agent-calls\)/)

  const accepting = await probe(t, { refusals: { model: null, effort: null } }, CONFIGURED_MODELS, true)
  assert.deepEqual(accepting.report.checks.filter(({ id }) => id.endsWith('-refusal')).map(({ verdict, observed }) => [verdict, observed.accepted]), [['pass', true], ['pass', true]])

  const unread = await probe(t, { refusals: { model: 'no such thing', effort: 'max is out of range' } }, CONFIGURED_MODELS, true)
  assert.deepEqual(unread.report.checks.filter(({ id }) => id.endsWith('-refusal')).map(({ verdict, observed }) => [verdict, observed.classified]), [['fail', null], ['fail', null]])
  assert.deepEqual(planIssueActions(unread.report, { openTitles: new Set() }).filter((action) => action.kind === 'open').map((action) => action.check), ['copilot-model-refusal', 'copilot-effort-refusal'])

  const anthropicOnly = await probe(t, { models: ['claude-sonnet-5.5', 'auto'] }, {}, true)
  assert.deepEqual(anthropicOnly.report.checks.find((item) => item.id === 'copilot-effort-refusal').observed, { reason: 'listModels names no model outside Anthropic' })
})

test('a canvas opens headless on its loopback page, its action and the page\'s confirmation reach the host, and its close reaches the extension', async (t) => {
  const { report } = await probe(t)
  const observed = (id) => report.checks.find((item) => item.id === id).observed

  assert.deepEqual(observed('canvas-accepted-at-join'), { toolOffered: true, canvasListed: true, error: null, createCanvas: true })
  assert.match(observed('canvas-open-headless').url, /^http:\/\/127\.0\.0\.1:\d+\/\?t=skraft-probe-token$/)
  assert.deepEqual({ ...observed('canvas-open-headless'), url: null, sessionWorkingDirectory: null }, { error: null, url: null, queryKept: true, sameUrlAgain: true, page: 200, openCalls: 2, hostCanvases: null, sessionWorkingDirectory: null, title: 'skraft probe canvas' })
  assert.deepEqual(observed('canvas-action-invoke'), { error: null, result: { result: { ok: true, opened: 2 } } })
  assert.deepEqual(observed('confirm-from-canvas'), { answer: { value: true, error: null }, hostAsked: 1 })
  assert.deepEqual(observed('canvas-close'), { closed: ['skraft-probe-instance'] })
  assert.deepEqual({ ...observed('canvas-reopen-other-tab'), firstUrl: null, againUrl: null, keptUrl: null }, { error: null, inputs: [{}, { tab: 'configuration' }], firstUrl: null, againUrl: null, keptUrl: null, keptInput: { tab: 'configuration' }, openedEvents: [] })
  assert.match(observed('canvas-reopen-other-tab').againUrl, /\?t=skraft-probe-token&tab=configuration$/)
  assert.equal(observed('canvas-reopen-other-tab').keptUrl, observed('canvas-reopen-other-tab').againUrl)
  assert.deepEqual(observed('canvas-agent-tools'), { without: [], withRenderer: ['invoke_canvas_action', 'list_canvas_capabilities', 'open_canvas'] })
})

test('a host that refuses a join carrying a canvas fails both canvas requirements, opens one issue for each, and measures nothing else of the canvases; skraft joins without its canvas', async (t) => {
  const { report, verdicts } = await probe(t, { refuseCanvases: true })

  assert.equal(verdicts['canvas-accepted-at-join'], 'fail')
  assert.deepEqual(report.checks.find((item) => item.id === 'canvas-accepted-at-join').observed, { toolOffered: false, canvasListed: false, error: null, createCanvas: null })
  assert.deepEqual(['canvas-open-headless', 'canvas-action-invoke', 'confirm-from-canvas', 'canvas-close', 'canvas-agent-tools', 'skraft-canvas-opens', 'skraft-canvas-read-only'].map((id) => verdicts[id]), ['inconclusive', 'inconclusive', 'inconclusive', 'inconclusive', 'inconclusive', 'inconclusive', 'inconclusive'])
  assert.deepEqual([verdicts['skraft-canvas-registered'], verdicts['skraft-extension-loaded']], ['fail', 'pass'])
  assert.deepEqual(planIssueActions(report, { openTitles: new Set() }).filter((action) => action.kind === 'open').map((action) => action.check), ['canvas-accepted-at-join', 'skraft-canvas-registered'])
})

test('the canvas shows the pending question without taking an answer; the decision tool reads then records the relayed option without elicitation', async (t) => {
  const { report } = await probe(t)
  const observed = (id) => report.checks.find((item) => item.id === id).observed

  assert.deepEqual(observed('skraft-canvas-registered'), { declared: true, error: null })
  assert.deepEqual(observed('skraft-canvas-opens'), {
    error: null, title: 'skraft probe-question', status: 'waiting', loopback: true, tokenInUrl: true, page: 200, pageWithoutToken: 403,
    csp: "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'", question: 'adr-0', contentStatus: 'waiting',
  })
  assert.deepEqual(observed('skraft-canvas-read-only'), { posted: { status: 404, body: { error: 'nothing here' } }, answeredBy: [], hostAsked: 0 })
  assert.deepEqual(observed('skraft-decide-read-question'), {
    question: { key: 'adr-0', kind: 'adr-ratification', text: 'Ratify the Proposed ADRs ADR-001?', options: ['RATIFIED', 'REJECTED'], refusals: ['REJECTED'], header: 'ADR' },
    hostAsked: 0, answered: 0,
  })
  assert.deepEqual(observed('skraft-decide-relayed-answer'), {
    toolResult: 'Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).',
    requests: [], answered: [['RATIFIED', 'decide']],
  })
})

test('a host that cannot open a canvas fails both open requirements, and the skraft canvas page is not measured', async (t) => {
  const { report, verdicts } = await probe(t, { refuseCanvasOpen: true })

  assert.deepEqual(['canvas-open-headless', 'skraft-canvas-opens', 'skraft-canvas-read-only'].map((id) => verdicts[id]), ['fail', 'fail', 'inconclusive'])
  assert.equal(report.checks.find((item) => item.id === 'skraft-canvas-opens').observed.error, 'Canvas rendering is not available')
  assert.deepEqual(planIssueActions(report, { openTitles: new Set() }).filter((action) => action.kind === 'open').map((action) => action.check), ['canvas-open-headless', 'skraft-canvas-opens'])
})

test('a host that only focuses an open instance, without calling open again, fails the reopen check: an open page could not be moved to another tab', async (t) => {
  const { report, verdicts } = await probe(t, { reopenFocusesOnly: true })

  assert.equal(verdicts['canvas-reopen-other-tab'], 'fail')
  assert.deepEqual(report.checks.find((item) => item.id === 'canvas-reopen-other-tab')?.observed.inputs, [{}])
})

test('a host that drops the query string of a canvas url fails both open requirements: the skraft page cannot be read without its token', async (t) => {
  const { report, verdicts } = await probe(t, { dropCanvasQuery: true })

  assert.deepEqual(['canvas-open-headless', 'skraft-canvas-opens', 'skraft-canvas-read-only'].map((id) => verdicts[id]), ['fail', 'fail', 'inconclusive'])
  assert.equal(report.checks.find((item) => item.id === 'canvas-open-headless').observed.queryKept, false)
  assert.equal(report.checks.find((item) => item.id === 'skraft-canvas-opens').observed.tokenInUrl, false)
})

test('a joined session without extension elicitation can read and record native-relayed replies without asking again', async (t) => {
  const { report, verdicts } = await probe(t, { joinedElicitation: false })

  assert.equal(verdicts['skraft-decide-read-question'], 'pass')
  assert.equal(verdicts['skraft-decide-relayed-answer'], 'pass')
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-decide-relayed-answer').observed, {
    toolResult: 'Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).',
    requests: [], answered: [['RATIFIED', 'decide']],
  })
})

test('a select or an input from a workflow run whose answer never comes back fails its check', async (t) => {
  const { report, verdicts } = await probe(t, { askedUnanswered: true })

  assert.deepEqual([verdicts['select-joined-session-from-workflow'], verdicts['input-joined-session-from-workflow']], ['fail', 'fail'])
  assert.deepEqual(report.checks.find((item) => item.id === 'select-joined-session-from-workflow').observed.accepted, { elicitation: true, value: null })
})

test('a confirmation asked from a canvas page that never reaches the host fails its check', async (t) => {
  const { report, verdicts } = await probe(t, { canvasConfirmUnheard: true })

  assert.equal(verdicts['confirm-from-canvas'], 'fail')
  assert.deepEqual(report.checks.find((item) => item.id === 'confirm-from-canvas').observed, { answer: { value: false, error: null }, hostAsked: 0 })
})

test('a conclusive check linked to an issue becomes a comment on it, and opens nothing', async (t) => {
  const { report } = await probe(t)
  const actions = planIssueActions(report, { openTitles: new Set() })

  assert.deepEqual([...new Set(actions.map((action) => action.kind))], ['comment'])
  assert.deepEqual([...new Set(actions.map((action) => action.issue))].sort(), [244, 245, 246, 247, 249])
  assert.match(actions.find((action) => action.check === 'decide-without-confirm').body, /mesuré non conforme/)
  assert.match(actions[0].body, /Copilot CLI 1\.0\.100/)
})

test('a failed requirement opens one issue, unless an open issue already has its title', async (t) => {
  const { report, verdicts } = await probe(t, { skraftLoads: false, models: ['copilot-medium'] })

  assert.equal(verdicts['skraft-extension-loaded'], 'fail')
  assert.equal(verdicts['skraft-workflow-registered'], 'fail')
  assert.equal(verdicts['copilot-models-available'], 'fail')
  assert.equal(verdicts['decide-without-confirm'], undefined)
  const models = report.checks.find((item) => item.id === 'copilot-models-available')
  assert.deepEqual(models.observed.missing, ['economy: copilot-small', 'standard: copilot-medium-old'])

  const opened = planIssueActions(report, { openTitles: new Set() }).filter((action) => action.kind === 'open')
  assert.deepEqual(opened.map((action) => action.check), ['skraft-extension-loaded', 'skraft-workflow-registered', 'copilot-models-available'])
  assert.match(opened[0].body, /Mesure\*\* \(`skraft-extension-loaded`/)

  const known = new Set([opened[0].title])
  assert.deepEqual(planIssueActions(report, { openTitles: known }).filter((action) => action.kind === 'open').map((action) => action.check), ['skraft-workflow-registered', 'copilot-models-available'])
})

test('a host that names itself Visual Studio Code to the skraft MCP server is offered the tools that start a pipeline or a review: the loop check fails and opens an issue, and the design tools stay listed', async (t) => {
  const { report, verdicts } = await probe(t, { mcpClient: 'Visual Studio Code' })

  assert.deepEqual([verdicts['skraft-mcp-server-loaded'], verdicts['skraft-mcp-loop-hidden'], verdicts['skraft-design-listed']], ['pass', 'fail', 'pass'])
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-mcp-loop-hidden').observed, { offered: ['skraft_review', 'skraft_start'] })
  const opened = planIssueActions(report, { openTitles: new Set() }).filter((action) => action.kind === 'open')
  assert.deepEqual(opened.map((action) => action.check), ['skraft-mcp-loop-hidden'])
})

test('a host that starts no MCP server from the plugin\'s mcp.json fails the server check, opens an issue, and leaves the loop check and the design tools check inconclusive', async (t) => {
  const { report, verdicts } = await probe(t, { mcpClient: null })

  assert.deepEqual([verdicts['skraft-mcp-server-loaded'], verdicts['skraft-mcp-loop-hidden'], verdicts['skraft-design-listed']], ['fail', 'inconclusive', 'inconclusive'])
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-design-listed').observed, { listed: [] })
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-mcp-server-loaded').observed, { servers: [], tools: [] })
  const opened = planIssueActions(report, { openTitles: new Set() }).filter((action) => action.kind === 'open')
  assert.deepEqual(opened.map((action) => action.check), ['skraft-mcp-server-loaded'])
})

test('a session snapshot that keeps the first directory after a change fails its requirement and opens an issue', async (t) => {
  const { report, verdicts } = await probe(t, { staleSnapshot: true })

  assert.equal(verdicts['snapshot-working-directory'], 'fail')
  const snapshot = report.checks.find((item) => item.id === 'snapshot-working-directory')
  assert.equal(snapshot.observed.atLoad, snapshot.observed.repoA)
  assert.equal(snapshot.observed.afterCd, snapshot.observed.repoA)
  assert.deepEqual(planIssueActions(report, { openTitles: new Set() }).filter((action) => action.kind === 'open').map((action) => action.check), ['snapshot-working-directory'])
})

test('a native Copilot tool named like a skraft tool fails its requirement and opens an issue', async (t) => {
  const { report, verdicts } = await probe(t, { nativeTools: [...NATIVE_TOOLS, 'skraft_decide'] })

  assert.equal(verdicts['skraft-tool-names-free'], 'fail')
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-tool-names-free').observed.collisions, ['skraft_decide'])
  assert.deepEqual(planIssueActions(report, { openTitles: new Set() }).filter((action) => action.kind === 'open').map((action) => action.check), ['skraft-tool-names-free'])
})

test('a host that refuses every workflow run leaves the bad tool name isolation inconclusive, not passed', async (t) => {
  const { report, verdicts } = await probe(t, { workflowRunError: WORKFLOWS_UNAVAILABLE })

  assert.equal(verdicts['bad-tool-name-isolation'], 'inconclusive')
  assert.deepEqual(report.checks.find((item) => item.id === 'bad-tool-name-isolation').observed, { status: 'rpc-error', error: WORKFLOWS_UNAVAILABLE })
  assert.equal(verdicts['broken-workflow-isolation'], 'pass')
})

test('an undeclared phase is measured as kept only when the run completes and the host lists it entered, with no ordinal', async (t) => {
  const kept = await probe(t)
  const throwing = await probe(t, { undeclaredPhase: 'throws' })
  const ignoring = await probe(t, { undeclaredPhase: 'ignored' })
  const unavailable = await probe(t, { workflowRunError: WORKFLOWS_UNAVAILABLE })
  const observed = ({ report }) => report.checks.find((item) => item.id === 'workflow-undeclared-phase').observed

  assert.deepEqual([kept, throwing, ignoring, unavailable].map(({ verdicts }) => verdicts['workflow-undeclared-phase']), ['pass', 'fail', 'fail', 'inconclusive'])
  assert.deepEqual(observed(kept).phases, [{ title: 'Probe', ordinal: 0, status: 'completed', entryCount: 2 }, { title: 'UNDECLARED', ordinal: null, status: 'completed', entryCount: 1 }])
  assert.equal(observed(throwing).threw, true)
  assert.equal(observed(ignoring).phases.some(({ title }) => title === 'UNDECLARED'), false)
  assert.deepEqual(observed(unavailable), { status: 'rpc-error', error: WORKFLOWS_UNAVAILABLE })
})

test('a host that gives the declared phase no ordinal once an undeclared one was opened before it fails the undeclared phase check', async (t) => {
  const { report, verdicts } = await probe(t, { undeclaredPhase: 'shifts' })

  assert.equal(verdicts['workflow-undeclared-phase'], 'fail')
  const { phases } = report.checks.find((item) => item.id === 'workflow-undeclared-phase').observed
  assert.deepEqual(phases.map(({ title, ordinal }) => [title, ordinal]), [['Probe', null], ['UNDECLARED', null]])
})

test('a host that leaves out the declared phase opened after an undeclared one fails the undeclared phase check, though the declared phase keeps its ordinal', async (t) => {
  const { report, verdicts } = await probe(t, { undeclaredPhase: 'forgets' })

  assert.equal(verdicts['workflow-undeclared-phase'], 'fail')
  const { phases } = report.checks.find((item) => item.id === 'workflow-undeclared-phase').observed
  assert.deepEqual(phases.map(({ title, ordinal, entryCount }) => [title, ordinal, entryCount]), [['Probe', 0, 1], ['UNDECLARED', null, 1]])
})

test('a workflow run that ends in an error the probe does not know leaves the bad tool name isolation inconclusive', async (t) => {
  const { report, verdicts } = await probe(t, { workflowRunError: 'socket hang up' })

  assert.equal(verdicts['bad-tool-name-isolation'], 'inconclusive')
  assert.deepEqual(report.checks.find((item) => item.id === 'bad-tool-name-isolation').observed, { status: 'rpc-error', error: 'socket hang up' })
})

test('a host whose native tools lack bash leaves the tool names check inconclusive, not passed', async (t) => {
  const { report, verdicts } = await probe(t, { nativeTools: ['extensions_manage', 'extensions_reload'] })

  assert.equal(verdicts['skraft-tool-names-free'], 'inconclusive')
  assert.deepEqual(report.checks.find((item) => item.id === 'skraft-tool-names-free').observed, { native: ['extensions_manage', 'extensions_reload'], skraft: ['skraft_decide'] })
})

test('without Copilot model names in skraft-config.json, the model check is inconclusive', async (t) => {
  const { report, verdicts } = await probe(t, {}, { haiku: { 'claude-code': 'haiku' } })
  assert.equal(verdicts['copilot-models-available'], 'inconclusive')
  assert.deepEqual(report.checks.find((item) => item.id === 'copilot-models-available').observed, { configured: [] })
})

test('an inconclusive check reaches no issue', () => {
  const report = { environment: ENVIRONMENT, checks: [{ id: 'cwd-after-cd', issue: 245, verdict: 'inconclusive', expected: 'x', observed: {} }, { id: 'r', verdict: 'inconclusive', title: 'T', expected: 'x', observed: {} }] }
  assert.deepEqual(planIssueActions(report, { openTitles: new Set() }), [])
})

test('the Markdown report lists each check with its issue and escapes table pipes', () => {
  const text = reportMarkdown({ date: '2026-10-20T10:00:00Z', environment: ENVIRONMENT, checks: [{ id: 'cwd-after-cd', issue: 245, verdict: 'pass', observed: { a: 'x|y' } }, { id: 'session-agents', verdict: 'fail', observed: {} }] })
  assert.match(text, /\| `cwd-after-cd` \| #245 \| pass \| \{"a":"x\\\|y"\} \|/)
  assert.match(text, /\| `session-agents` \| — \| fail \|/)
})

test('the command line takes known options only', () => {
  assert.deepEqual(parseArgs(['--report-issues', '--dry-run', '--out', 'r']), { sdk: null, copilot: null, out: 'r', reportIssues: true, dryRun: true, repo: 'SebastienDegodez/skraft-plugin', keep: false, agentCalls: false, incidentSession: false, require: [] })
  assert.deepEqual(parseArgs(["--require", "cwd-after-cd,skraft-extension-loaded"]).require, ["cwd-after-cd", "skraft-extension-loaded"])
  assert.equal(parseArgs(['--agent-calls']).agentCalls, true)
  assert.equal(parseArgs(['--incident-session']).incidentSession, true)
  assert.throws(() => parseArgs(['--bogus']), /usage/)
  assert.throws(() => parseArgs(['--sdk']), /usage/)
})

test('a required check fails the run unless it passed, and a required check the report lacks fails it too', async (t) => {
  const { report } = await probe(t, { skraftLoads: false })

  assert.deepEqual(requiredFailures(report, ["cwd-after-cd", "skraft-extension-loaded", "confirm-in-autopilot", "no-such-check"]), ["skraft-extension-loaded: fail", "no-such-check: missing"])
  assert.deepEqual(requiredFailures(report, ["cwd-after-cd"]), [])
})

test('a tool result is read from a string or from an expanded result', () => {
  assert.equal(toolText('plain'), 'plain')
  assert.equal(toolText({ textResultForLlm: 'expanded', resultType: 'success' }), 'expanded')
  assert.equal(toolText(undefined), '')
})

test('a host that lists the fixture plugin\'s commands passes plugin-command-listed and reports their names, aliases, kinds and hints; the typed input is measured where it lands', async (t) => {
  const { report, verdicts } = await probe(t)
  const observed = (id) => report.checks.find((item) => item.id === id).observed

  assert.equal(verdicts['plugin-command-listed'], 'pass')
  assert.deepEqual(observed('plugin-command-listed').commands, [
    { name: 'skraft-probe-cmd:other', aliases: [], kind: 'skill', hint: '' },
    { name: 'skraft-probe-cmd', aliases: [], kind: 'skill', hint: 'probe hint' },
  ])
  assert.deepEqual(observed('plugin-command-input'), { name: 'skraft-probe-cmd', kind: 'agent-prompt', placement: 'appended', placeholderLeft: true, input: 'checkout #42 Pay by card --base develop' })
  assert.deepEqual(observed('skraft-command-listed').names, ['skraft', 'skraft-backlog:skraft-refine'])
  assert.deepEqual(observed('skraft-command-listed').typed, { name: 'skraft', kind: 'agent-prompt', placement: 'appended', placeholderLeft: false })
  assert.deepEqual(observed('skraft-command-listed').skills, [{ name: 'skraft', pluginName: 'skraft', argumentHint: true }, { name: 'skraft-refine', pluginName: 'skraft-backlog', argumentHint: true }])
  assert.equal(report.checks.some((item) => item.id === 'plugin-command-not-model-invoked'), false)
})

test('a host that lists no plugin command, or lists a command twice, fails plugin-command-listed and opens an issue; a host that drops the typed input fails plugin-command-input and skraft-command-listed', async (t) => {
  const none = await probe(t, { commands: 'none' })
  assert.deepEqual([none.verdicts['plugin-command-listed'], none.verdicts['plugin-command-input'], none.verdicts['skraft-command-listed']], ['fail', 'inconclusive', 'fail'])
  assert.deepEqual(planIssueActions(none.report, { openTitles: new Set() }).filter((action) => action.kind === 'open').map((action) => action.check), ['plugin-command-listed', 'skraft-command-listed'])

  const twice = await probe(t, { commands: 'duplicate' })
  assert.equal(twice.verdicts['plugin-command-listed'], 'fail')
  assert.deepEqual(twice.report.checks.find((item) => item.id === 'plugin-command-listed').observed.duplicates, ['skraft-probe-cmd'])
  assert.equal(twice.verdicts['skraft-command-listed'], 'fail')

  const dropped = await probe(t, { commandInput: 'absent' })
  assert.deepEqual([dropped.verdicts['plugin-command-input'], dropped.report.checks.find((item) => item.id === 'plugin-command-input').observed.placement], ['fail', 'absent'])
  assert.equal(dropped.verdicts['skraft-command-listed'], 'fail')
  assert.equal(dropped.report.checks.find((item) => item.id === 'skraft-command-listed').observed.typed.placement, 'absent')
})

const hooksCheck = (report) => report.checks.find((item) => item.id === 'plugin-hooks-quiet')

test('the skraft plugins make the host log no hooks error, which counts because a witness plugin with its hooks only at the root makes it log one', async (t) => {
  const { report, verdicts } = await probe(t)

  assert.equal(verdicts['plugin-hooks-quiet'], 'pass')
  assert.equal(hooksCheck(report)?.observed.witness.length, 1)
  assert.match(hooksCheck(report)?.observed.witness[0], /^\[ERROR\] \[rust:hooks\] Plugin "skraft-probe-hooks" declares the Agent Plugins v1 \$schema/)
  assert.deepEqual(hooksCheck(report)?.observed.plugins, [])
})

test('a host that logs a hooks error for the skraft plugins fails plugin-hooks-quiet and opens an issue; a host whose log shows nothing, not even for the witness, leaves it inconclusive', async (t) => {
  const noisy = await probe(t, { hooksLog: 'every-plugin' })
  assert.equal(noisy.verdicts['plugin-hooks-quiet'], 'fail')
  assert.match(hooksCheck(noisy.report)?.observed.plugins[0], /^\[ERROR\] \[rust:hooks\] Plugin "skraft" declares/)
  assert.deepEqual(planIssueActions(noisy.report, { openTitles: new Set() }).filter((action) => action.kind === 'open').map((action) => action.check), ['plugin-hooks-quiet'])

  const silent = await probe(t, { hooksLog: 'silent' })
  assert.equal(silent.verdicts['plugin-hooks-quiet'], 'inconclusive')
  assert.deepEqual(hooksCheck(silent.report)?.observed, { witness: [], plugins: [] })
  assert.deepEqual(planIssueActions(silent.report, { openTitles: new Set() }).filter((action) => action.check === 'plugin-hooks-quiet'), [])
})

test('with --incident-session, a session that reads the incident question and its output, then records one option, passes; the prompt is the only model call reported', async (t) => {
  const { report, verdicts } = await probe(t, {}, CONFIGURED_MODELS, false, true)
  const observed = report.checks.find((item) => item.id === 'incident-read-answered').observed
  assert.equal(verdicts['incident-read-answered'], 'pass')
  assert.deepEqual(observed.answered, [{ key: 'research-1', answer: 'ABORT', by: 'decide' }])
  assert.deepEqual(observed.calls.map(({ toolName }) => toolName), ['skraft_decide', 'view', 'skraft_decide'])
  assert.equal(observed.quotedToken, true)
  assert.equal(observed.hostAsked, 0)
  assert.deepEqual(observed.usage, [{ model: 'simulated', inputTokens: 10, outputTokens: 5, cost: 1, totalNanoAiu: 42 }])
  assert.match(reportMarkdown(report), /Un prompt au modèle par défaut \(--incident-session\)\./)
})

test('with --incident-session, a session that records an option without reading the output it names fails the incident check', async (t) => {
  const { report, verdicts } = await probe(t, { incidentModel: 'guesses' }, CONFIGURED_MODELS, false, true)
  assert.equal(verdicts['incident-read-answered'], 'fail')
  assert.equal(report.checks.find((item) => item.id === 'incident-read-answered').observed.quotedToken, false)
})

test('the probe reads gh\'s help for --attach, which the engine uploads a pull request\'s screenshots with: a gh without it fails, no gh is inconclusive', async (t) => {
  const verdictOf = async (help) => (await probe(t, {}, CONFIGURED_MODELS, false, false, help)).report.checks.find((item) => item.id === 'gh-pr-attach')

  assert.deepEqual([(await verdictOf(() => GH_HELP)).verdict, (await verdictOf(() => '  -B, --base branch\n')).verdict, (await verdictOf(() => null)).verdict], ['pass', 'fail', 'inconclusive'])
})

const downloaded = async (pkg, version, { sdk = true } = {}) => {
  const folder = join(pkg, 'linux-x64', version)
  await mkdir(join(folder, 'copilot-sdk'), { recursive: true })
  if (sdk) await writeFile(join(folder, 'copilot-sdk', 'index.js'), '')
  return join(folder, 'copilot-sdk')
}

test('the SDK is found in every folder a Copilot CLI downloads its packages into, the newest first, and a download without its SDK is skipped', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'skraft probe sdks '))
  t.after(() => rm(root, { recursive: true, force: true }))
  const home = join(root, 'home')
  const cached = await downloaded(join(home, '.cache', 'copilot', 'pkg'), '1.0.111')
  const older = await downloaded(join(home, '.cache', 'copilot', 'pkg'), '1.0.108')
  await downloaded(join(home, '.cache', 'copilot', 'pkg'), '1.0.112', { sdk: false })
  const legacy = await downloaded(join(home, '.copilot', 'pkg'), '1.0.78')
  const elsewhere = {
    xdg: await downloaded(join(root, 'xdg', 'copilot', 'pkg'), '1.0.90'),
    mac: await downloaded(join(home, 'Library', 'Caches', 'copilot', 'pkg'), '1.0.91'),
    windows: await downloaded(join(root, 'local', 'copilot', 'pkg'), '1.0.92'),
    cache: await downloaded(join(root, 'cache', 'pkg'), '1.0.93'),
    pkgCache: await downloaded(join(root, 'pkg-cache', 'pkg'), '1.0.94'),
    copilotHome: await downloaded(join(root, 'copilot-home', 'pkg'), '1.0.95'),
  }
  const found = (env, os = 'linux') => installedSdks({ env, home, os })

  assert.deepEqual(found({}), [{ version: '1.0.111', path: cached }, { version: '1.0.108', path: older }, { version: '1.0.78', path: legacy }])
  assert.deepEqual(found({ XDG_CACHE_HOME: join(root, 'xdg') }).map(({ path }) => path), [elsewhere.xdg, legacy])
  assert.deepEqual(found({}, 'darwin').map(({ path }) => path), [cached, older, elsewhere.mac, legacy])
  assert.deepEqual(found({ LOCALAPPDATA: join(root, 'local') }, 'win32').map(({ path }) => path), [cached, older, elsewhere.windows, legacy])
  assert.deepEqual(found({ COPILOT_CACHE_HOME: join(root, 'cache'), COPILOT_PKG_CACHE_HOME: join(root, 'pkg-cache'), COPILOT_HOME: join(root, 'copilot-home') }).map(({ version }) => version), ['1.0.111', '1.0.108', '1.0.95', '1.0.94', '1.0.93', '1.0.78'])
})

test('the probe reports the version of the Copilot CLI it drives: the package that holds its entry, else what the program prints for --version', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'skraft probe cli '))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'package.json'), JSON.stringify({ name: '@github/copilot-linux-x64', version: '1.0.78' }))
  const other = join(root, 'other')
  await mkdir(other)
  await writeFile(join(other, 'package.json'), JSON.stringify({ name: 'not-copilot', version: '9.9.9' }))

  assert.equal(drivenCliVersion(join(root, 'index.js')), '1.0.78')
  assert.equal(drivenCliVersion(join(other, 'index.js')), null)
  assert.equal(drivenCliVersion(process.execPath), process.version)
})
