import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, API, nominal, pipelineHost, REFS_42, RESEARCH_TEMPLATE, scripted, SLUG, TRACKING } from '../support/pipeline-host.mjs'

const EVIDENCE = "- Evidence: before the commit line, run the gates of each component you changed in one `skraft_repl` cell, with `gate(name, command, { cwd: <the component's root> })`, in this order: `build`, `format`, `lint`, `architecture`, `await` each before the next, never in parallel, and for a gate whose line above says `no command`, its `absent(…)` call as that line gives it, never a skipped gate; the last of these cells ends with the commit line, `run(line, { gate: 'test', label: 'green' })`, the run of `test` that commits. Fix every gate failure before the commit line, then run the cell again; no `style` commit. Then, on that commit and a clean tree, run `coverage`, or its `absent(…)` call, and `e2e` last when listed. The DELIVER review reports a gate of a component you changed with no passing traced run for that commit, unless you declared it with `absent(gate, component, reason)`; `test` is never absent. Await or kill every run before your result."

/** The brief line of a gate the component names no command for: the exact call the engineer makes. */
const absentLine = (component, gate) => `- ${component}: ${gate}: no command → absent('${gate}', '${component}', 'no command in skraft-config.json')`
/** The gate lines of the API component, which names a command for build and test only. */
const API_GATES = ['- api: build: dotnet build', absentLine('api', 'format'), absentLine('api', 'lint'), '- api: test: dotnet test', absentLine('api', 'architecture'), absentLine('api', 'coverage')]

const RESEARCH = 'research/2026-10-11/checkout-research.md'
const MATRIX = 'details/2026-10-11/consistency-matrix-checkout.md'
const TEST_PLAN = 'details/2026-10-11/test-plan-checkout.md'
const CHANGE_LOG = 'changes/2026-10-11/change-log.md'
/** The story's issue, as the run read it when it started. */
const ISSUE = 'plans/2026-10-11/issue-42.md'
const RESULT_SHAPE = '{"status": "done" | "blocked", "summary": "<what you did, or why you cannot go on>"}'

/** What the acceptance designer is told of how each component's tests treat what the code depends on, then the review criteria. */
const POLICY = Object.freeze([
  '- How the tests of each component treat what the code depends on, in the scenarios\' acceptance tests (targeted) and in the walking skeleton:',
  '- api (dotnet) entry point: in-process (targeted), real (walking skeleton) — WebApplicationFactory; source plugin',
  '- api (dotnet) internal gateway: in-memory (targeted), testcontainers (walking skeleton) — Testcontainers; source plugin',
  '- api (dotnet) external gateway: in-process (targeted), in-process (walking skeleton) — WebApplicationFactory; source skraft-config.json (mocking.strategy)',
  '- api (dotnet) clock: fake (targeted), fake (walking skeleton); source plugin',
  '- Before you write your result, check your outputs against every gate of the skill `acceptance-review-coverage` you loaded, the gates the review of your phase judges them by, and fix each one they fail.',
  '- Before you write your result, check your outputs against every gate of the skill `acceptance-review-business-alignment` you loaded, the gates the review of your phase judges them by, and fix each one they fail.',
  '- Before you write your result, check your outputs against every gate of the skill `acceptance-review-testability` you loaded, the gates the review of your phase judges them by, and fix each one they fail.',
  '- Before you write your result, check your outputs against every gate of the skill `acceptance-review-boundary-enforcement` you loaded, the gates the review of your phase judges them by, and fix each one they fail.',
])

test('the nominal run goes through RESEARCH, DESIGN, DISTILL and DELIVER, the traced gate runs and the delivery review closing it, then PUBLISH writes the pull request', async () => {
  const scratchAtDispatch = []
  const host = scripted({}, (it) => nominal(it, REFS_42).map((behaviour, index) => async (dispatch) => {
    scratchAtDispatch.push(await it.tracking.list(SLUG, '.tmp'))
    const answer = await behaviour(dispatch)
    await it.tracking.write(SLUG, `.tmp/from-agent-${index}`, 'old')
    return answer
  }))
  await host.tracking.write(SLUG, '.tmp/stale', 'old')
  const lens = host.agentRunner.review
  const scratchAtLens = new Set()
  host.agentRunner.review = async (dispatch) => {
    scratchAtLens.add(JSON.stringify(await host.tracking.list(SLUG, '.tmp')))
    await host.tracking.write(SLUG, `.tmp/${dispatch.agent}`, 'old')
    return lens(dispatch)
  }

  const outcome = await host.start({ story: { issue: 42, title: 'Pay by card' } })

  assert.deepEqual(outcome, { status: 'done', slug: SLUG, phase: 'PUBLISH', code: null, reason: 'PUBLISH closed' })
  assert.deepEqual(scratchAtDispatch, [[], [], [], []])
  assert.equal(scratchAtLens.has('[]'), true)
  assert.deepEqual([...scratchAtLens].filter((seen) => JSON.parse(seen).some((path) => !path.endsWith('-lens'))), [])
  assert.deepEqual(host.agentRunner.dispatches.map(({ agent: id, source, label }) => `${id} ${source} ${label}`), [
    `solution-researcher plugin skraft ${SLUG} · research · attempt 1`,
    `solution-architect plugin skraft ${SLUG} · design · attempt 1`,
    `acceptance-designer plugin skraft ${SLUG} · distill · attempt 1`,
    `software-engineer plugin skraft ${SLUG} · deliver · attempt 1`,
    `pr-writer plugin skraft ${SLUG} · pr_writer · attempt 1`,
  ])
  assert.deepEqual(host.types(), [
    'run.started',
    'step.started', 'step.recorded', 'phase.closed', 'issue.comment-skipped',
    'step.started', 'step.recorded',
    'step.started', 'review.lens', 'review.lens', 'review.lens', 'step.recorded',
    'step.started', 'step.recorded', 'phase.closed', 'issue.comment-skipped',
    'step.started', 'commits.checked', 'evidence.checked', 'step.recorded',
    'step.started', 'review.lens', 'review.lens', 'review.lens', 'review.lens', 'step.recorded',
    'step.started', 'question.asked', 'question.answered', 'step.recorded', 'phase.closed', 'issue.comment-skipped',
    'step.started', 'commits.checked', 'evidence.checked', 'step.recorded',
    'step.started', 'review.lens', 'review.lens', 'review.lens', 'review.lens', 'step.recorded',
    'step.started', 'step.recorded', 'phase.closed', 'issue.comment-skipped',
    'step.started', 'step.recorded',
    'step.started', 'step.recorded', 'phase.closed', 'issue.comment-skipped',
    'run.finished', 'issue.comment-skipped',
  ])
  const events = host.events()
  assert.deepEqual(events.filter((event) => event.type === 'phase.closed').map((event) => event.phase), ['RESEARCH', 'DESIGN', 'DISTILL', 'DELIVER', 'PUBLISH'])
  assert.deepEqual(events.find((event) => event.type === 'step.recorded' && event.step === 'design').committed, { subject: `docs(${SLUG}): design ${SLUG}`, files: ['docs/adr/adr-001-card-payment.md'] })
  assert.deepEqual(host.git.engineCommits[0], { dir: '.', paths: ['docs/adr/adr-001-card-payment.md'], message: `docs(${SLUG}): design ${SLUG}\n\nRefs: #42` })
  assert.deepEqual(events.filter((event) => event.type === 'step.recorded' && event.committed !== undefined).map((event) => event.step), ['design'])
  assert.deepEqual([...new Set(events.filter((event) => event.type === 'issue.comment-skipped').map((event) => event.reason))], ['skraft-config.json does not set publish.pullRequest to true'])
  assert.deepEqual(events.filter((event) => event.type === 'step.recorded').map(({ step, outcome: result, code, next }) => [step, result, code, next]), [
    ['research', 'done', null, 'design'],
    ['design', 'done', null, 'design_review'],
    ['design_review', 'approved', null, 'adr'],
    ['adr', 'skipped', null, 'distill'],
    ['distill', 'done', null, 'distill_review'],
    ['distill_review', 'approved', null, 'scenario_review'],
    ['scenario_review', 'answered', null, 'deliver'],
    ['deliver', 'done', null, 'deliver_review'],
    ['deliver_review', 'approved', null, 'visuals'],
    ['visuals', 'skipped', null, 'pr_writer'],
    ['pr_writer', 'done', null, 'publish'],
    ['publish', 'local', null, 'exit'],
  ])
  assert.deepEqual(events.at(-2), { ...events.at(-2), type: 'run.finished', status: 'completed', reason: 'PUBLISH closed' })
  assert.deepEqual(host.progress.lines, [
    'phase RESEARCH',
    `${SLUG}: solution-researcher, attempt 1 — researcher · economy · haiku`, `${SLUG}: RESEARCH closed`,
    'phase DESIGN', `${SLUG}: solution-architect, attempt 1 — planner · frontier · opus`,
    `${SLUG}: design_review (consistency, architecture-compliance, fitness) — reviewer · economy · haiku`, `${SLUG}: design_review APPROVED: every lens passed`,
    `${SLUG}: adr RATIFIED (no Proposed ADR to ratify)`, `${SLUG}: DESIGN closed`,
    'phase DISTILL', `${SLUG}: acceptance-designer, attempt 1 — implementer · standard · sonnet`,
    `${SLUG}: distill_review (coverage, business-alignment, testability, boundary-enforcement) — reviewer · economy · haiku`, `${SLUG}: distill_review APPROVED: every lens passed`, `${SLUG}: scenario_review APPROVED`, `${SLUG}: DISTILL closed`,
    'phase DELIVER', `${SLUG}: software-engineer, attempt 1 — implementer · standard · sonnet`,
    `${SLUG}: deliver_review (test-integrity, architecture-boundaries, cold-reader, quality-gates, mock-fidelity, contract-fidelity) — reviewer · economy · haiku`, `${SLUG}: deliver_review APPROVED: every lens passed`,
    `${SLUG}: visuals: no component of skraft-config.json is a front end (stack react, or an e2e command)`, `${SLUG}: DELIVER closed`,
    'phase PUBLISH', `${SLUG}: pr-writer, attempt 1 — economy · haiku`, `${SLUG}: publish: pull request not opened: skraft-config.json sets publish.pullRequest to false; pull-request.md holds its description, and skraft publish opens it once that is fixed`, `${SLUG}: PUBLISH closed`,

  ])
})

test('each agent is told its story, inputs, outputs, result file and the paths it may change', async () => {
  const host = scripted({}, (it) => nominal(it, REFS_42))

  await host.start({ story: { issue: 42, title: 'Pay by card' } })

  const [research, design, , deliver] = host.agentRunner.dispatches.map((dispatch) => dispatch.prompt)
  assert.equal(research, [
    '## Skraft dispatch: solution-researcher (RESEARCH)',
    '- Story: #42 — Pay by card',
    `- Feature scope: ${SLUG}`,
    '- Attempt: 1 of 3',
    '- Read first:',
    `- ${TRACKING}/${ISSUE}`,
    '- Fill each output in place; keep the path, create no other copy:',
    `- ${TRACKING}/${RESEARCH}`,
    `- Write your result as JSON to ${TRACKING}/results/research-1-1.json: ${RESULT_SHAPE}`,
    `- Send what the commands you run print to files under ${TRACKING}/logs/, and keep your temporary files under ${TRACKING}/.tmp/; write no file outside the working copy, the system's temporary folder included.`,
    '- Change nothing outside these paths of the working copy; the engine refuses the step otherwise:',
    `- .copilot-tracking/skraft-plans/${SLUG}`,
  ].join('\n'))
  assert.equal(design, [
    '## Skraft dispatch: solution-architect (DESIGN)',
    '- Story: #42 — Pay by card',
    `- Feature scope: ${SLUG}`,
    '- Attempt: 1 of 3',
    '- Read first:',
    `- ${TRACKING}/${ISSUE}`,
    `- ${TRACKING}/${RESEARCH}`,
    `- ${TRACKING}/details/2026-10-11/structural-scan.json`,
    '- Fill each output in place; keep the path, create no other copy:',
    `- ${TRACKING}/${MATRIX}`,
    `- Write your result as JSON to ${TRACKING}/results/design-1-1.json: ${RESULT_SHAPE}`,
    `- Send what the commands you run print to files under ${TRACKING}/logs/, and keep your temporary files under ${TRACKING}/.tmp/; write no file outside the working copy, the system's temporary folder included.`,
    '- Change nothing outside these paths of the working copy; the engine refuses the step otherwise:',
    `- .copilot-tracking/skraft-plans/${SLUG}`,
    '- docs/adr',
    '- docs/architecture',
    '- docs/domain/event-model',
    '- ARCHITECTURE.md',
    '- CONTRIBUTING.md',
    '- AGENTS.md',
  ].join('\n'))
  const [distillRed] = host.events().filter((event) => event.type === 'commits.checked' && event.step === 'distill').map((event) => event.commits[0].sha.slice(0, 7))
  assert.equal(deliver, [
    '## Skraft dispatch: software-engineer (DELIVER)',
    '- Story: #42 — Pay by card',
    `- Feature scope: ${SLUG}`,
    '- Attempt: 1 of 3',
    '- Skills (read each before you start):',
    '- /plugin/skills/mocking-inprocess-dotnet/SKILL.md',
    '- Read first:',
    `- ${TRACKING}/${ISSUE}`,
    `- ${TRACKING}/${RESEARCH}`,
    `- ${TRACKING}/${MATRIX}`,
    `- ${TRACKING}/${TEST_PLAN}`,
    '- Fill each output in place; keep the path, create no other copy:',
    `- ${TRACKING}/${CHANGE_LOG}`,
    `- Write your result as JSON to ${TRACKING}/results/deliver-1-1.json: ${RESULT_SHAPE}`,
    `- Send what the commands you run print to files under ${TRACKING}/logs/, and keep your temporary files under ${TRACKING}/.tmp/; write no file outside the working copy, the system's temporary folder included.`,
    '- Change nothing outside these paths of the working copy; the engine refuses the step otherwise:',
    `- .copilot-tracking/skraft-plans/${SLUG}`,
    '- src',
    '- tests',
    '- ./* (the files right in the root of api)',
    '- Components:',
    '- api: . (dotnet), mocking: inprocess, contract testing: off, tests: dotnet test',
    '- Commit every file you change outside the tracking folder before you write your result, as `type(<story>): subject` (`docs(<story>): …` for a document); the engine refuses a change left uncommitted.',
    '- End every commit body with `Refs: #42`; never close the issue in a commit: the pull request closes it.',
    '- Groups, in the order you work them; their code and their unit tests go in one green commit (a group whose acceptance tests already pass needs no code: name the scenario whose code makes them pass on the change-log line):',
    '- 1 of 1 — S1 "Customer pays by card" (component api, tags @walking-skeleton)',
    '- Acceptance tests DISTILL committed, which you never change (a wrong one, or one failing on a build or setup error: stop blocked, naming it):',
    `- ${distillRed} "test(checkout): acceptance of the card payment": tests/Acceptance/CheckoutAcceptanceTests.cs`,
    '- The walking skeleton passes in that commit, with every acceptance test and the whole suite.',
    "- Deliver every group in this one pass, in this order, with outside-in TDD, unit tests included, and commit nothing until every acceptance test and the whole suite pass; change another component than the groups' own only where a group needs it, in the same commit. The pass ends when that one commit is made, or on a blocker.",
    '- Commit once, naming each file you changed; in sh or PowerShell 7:',
    '  dotnet test && git add <each file you changed> && git commit -s -m "feat(checkout): S1 <the rules of the story, as your implementation plan names them>" -m "Refs: #42"',
    '  in Windows PowerShell 5.1:',
    '  dotnet test; if ($?) { git add <each file you changed>; if ($?) { git commit -s -m "feat(checkout): S1 <the rules of the story, as your implementation plan names them>" -m "Refs: #42" } }',
    '- Gate commands: run those of each component you changed, from its root, through skraft_repl, and fix every failure; the DELIVER review reads the traced runs of your attempt:',
    ...API_GATES,
    EVIDENCE,
  ].join('\n'))
  assert.ok(host.agentRunner.dispatches[2].prompt.endsWith([
    `- .copilot-tracking/skraft-plans/${SLUG}`,
    '- src',
    '- tests',
    '- ./* (the files right in the root of api)',
    '- Components:',
    '- api: . (dotnet), mocking: inprocess, contract testing: off, tests: dotnet test',
    '- Commit every file you change outside the tracking folder before you write your result, as `type(<story>): subject` (`docs(<story>): …` for a document); the engine refuses a change left uncommitted.',
    '- End every commit body with `Refs: #42`; never close the issue in a commit: the pull request closes it.',
    '- Scenarios: write every scenario of the story, then list them in your test plan under a `## Scenarios` heading, as the table',
    '  `| # | Scenario | Component | Tags |`, one row per scenario, S1, S2, …, each in the component where its test lives.',
    '  S1 is the scenario the walking skeleton walks, tagged `@walking-skeleton`, in a back-end component; a story with no new entry point writes instead',
    '  `Walking skeleton exemption: library`, `refactoring` or `docs-only` under the table, and tags no scenario `@walking-skeleton`.',
    '- Groups: in your implementation plan, the table `| Group | Scenarios | Rule | … |`, one row per group DELIVER works, in its order:',
    '  the scenarios one rule of the story makes pass together (`S1, S2` or `S3–S5`), every scenario once, S1 in group 1.',
    '- Write the failing walking skeleton, a plain test with no Gherkin in the integration tests of S1\'s component: it enters by the real entry point,',
    '  crosses the chain the production wiring builds, asserts the response\'s status, its shape and one value S1 names, and no other rule.',
    '- Write the failing acceptance test of every scenario, the binding of its Gherkin entering by its use case; name a test written in code after its scenario\'s number (`S1_…`, `test_s1_…`),',
    '  never a title of the `.feature`, found by its `@AC-<n>` tag; with them, the skeleton of every class they call, each returning an empty value.',
    `- Run the acceptance tests once through \`skraft_repl\`, as \`gate('test', <the component\'s test command>, { cwd, label: 'red' })\`, and read its output: every acceptance test and the walking skeleton fail, each on its assertion, except a guard (\`outside-in-tdd\`, Guards), seen failing in a run of its own labelled \`guard\`. Then commit them, the skeleton they call and the scenarios in one commit, exactly:`,
    '  git commit -s -m "test(checkout): acceptance tests S1–S<n>, n the last scenario of your test plan" -m "Refs: #42"',
    ...POLICY,
  ].join('\n')), host.agentRunner.dispatches[2].prompt)
})

test('the step journals its outputs, its result file and where each repository stood', async () => {
  const host = scripted({}, (it) => [agent()(it), () => ({ ok: false, unavailable: true, text: '', error: 'no architect here' })])
  host.git.change('src/Draft.cs')

  await host.start()

  const started = host.events().find((event) => event.type === 'step.started' && event.step === 'research')
  assert.deepEqual(
    { step: started.step, phase: started.phase, agent: started.agent, visit: started.visit, attempt: started.attempt, outputs: started.outputs, result: started.result, missing: started.missing, feedback: started.feedback, heads: started.heads },
    { step: 'research', phase: 'RESEARCH', agent: 'solution-researcher', visit: 1, attempt: 1, outputs: [RESEARCH], result: 'results/research-1-1.json', missing: [], feedback: [], heads: [{ repository: '.', sha: 'root-0', dirty: [{ path: 'src/Draft.cs', hash: null }] }] },
  )
})

test('the research document is pre-created from its template, and one already there is kept', async () => {
  const seen = []
  const host = scripted({}, (it) => [async (dispatch) => { seen.push(await it.tracking.read(SLUG, RESEARCH)); return agent()(it)(dispatch) }])
  host.agentRunner.behaviours.push(() => ({ ok: false, unavailable: true, text: '' }))
  await host.start()
  assert.deepEqual(seen, [RESEARCH_TEMPLATE])

  const kept = []
  const again = scripted({}, (it) => [async (dispatch) => { kept.push(await it.tracking.read(SLUG, RESEARCH)); return agent()(it)(dispatch) }])
  again.agentRunner.behaviours.push(() => ({ ok: false, unavailable: true, text: '' }))
  await again.tracking.write(SLUG, RESEARCH, 'Earlier findings.\n')
  await again.start()
  assert.deepEqual(kept, ['Earlier findings.\n'])
})

test('outputs without a template are not pre-created', async () => {
  const seen = []
  const host = scripted({}, (it) => [agent()(it), async () => { seen.push(await it.tracking.list(SLUG, 'details')); return { ok: false, unavailable: true, text: '' } }])

  await host.start()

  // The context map has no template: only the structural scan the engine writes is there.
  assert.deepEqual(seen, [['details/2026-10-11/structural-scan.json']])
})

test('a document left as its template, with a placeholder left, blank or deleted counts as missing', async () => {
  for (const write of [
    async (it) => it.tracking.write(SLUG, RESEARCH, RESEARCH_TEMPLATE),
    async (it) => it.tracking.write(SLUG, RESEARCH, '# Research: {{topic}}\nFindings.\n'),
    async (it) => it.tracking.write(SLUG, RESEARCH, '  \n'),
    async (it) => { it.tracking.files.delete(`${SLUG}/${RESEARCH}`) },
  ]) {
    const host = scripted({ answers: [{ answer: 'STOP' }] }, (it) => [agent({ fill: false, work: () => write(it) })(it), agent({ fill: false, work: () => write(it) })(it)])

    const outcome = await host.start()

    assert.equal(outcome.code, 'repeated-failure')
    assert.match(outcome.reason, /^research stopped after 2 occurrences of failure signature [0-9a-f]+; evidence: unavailable$/)
  }
})

test('a document that quotes double braces of its subject, not of its template, is filled', async () => {
  const host = scripted({}, (it) => [
    agent({ fill: false, work: () => it.tracking.write(SLUG, RESEARCH, '# Research: Checkout\nThe collection calls {{baseUrl}}/pay.\n') })(it),
    () => ({ ok: false, unavailable: true, text: '' }),
  ])

  await host.start()

  const recorded = host.events().filter((event) => event.type === 'step.recorded')
  assert.deepEqual(recorded.map(({ step, outcome, missing }) => [step, outcome, missing]), [['research', 'done', []]])
})

test('a missing document is asked again with its path, and a retry that fills it goes on', async () => {
  const host = scripted({}, (it) => [agent({ fill: false })(it), agent()(it), () => ({ ok: false, unavailable: true, text: '' })])

  await host.start()

  const [first, second] = host.agentRunner.dispatches
  assert.equal(second.label, `skraft ${SLUG} · research · attempt 2`)
  assert.ok(!first.prompt.includes('Missing outputs'))
  assert.equal(second.prompt, [
    '## Skraft dispatch: solution-researcher (RESEARCH)',
    '- Story: none',
    `- Feature scope: ${SLUG}`,
    '- Attempt: 2 of 3',
    '- Fill each output in place; keep the path, create no other copy:',
    `- ${TRACKING}/${RESEARCH}`,
    `- Write your result as JSON to ${TRACKING}/results/research-1-2.json: ${RESULT_SHAPE}`,
    `- Send what the commands you run print to files under ${TRACKING}/logs/, and keep your temporary files under ${TRACKING}/.tmp/; write no file outside the working copy, the system's temporary folder included.`,
    '- Change nothing outside these paths of the working copy; the engine refuses the step otherwise:',
    `- .copilot-tracking/skraft-plans/${SLUG}`,
    '',
    'Missing outputs from attempt 1 of 3:',
    `- ${TRACKING}/${RESEARCH}`,
  ].join('\n'))
  const recorded = host.events().filter((event) => event.type === 'step.recorded')
  assert.deepEqual(recorded.map(({ outcome, code, missing, next }) => [outcome, code, missing, next]), [['failed', 'missing-outputs', [RESEARCH], null], ['done', null, [], 'design']])
  assert.deepEqual(host.events().filter((event) => event.type === 'step.started').map((event) => [event.attempt, event.missing, event.outputs]), [
    [1, [], [RESEARCH]], [2, [RESEARCH], [RESEARCH]], [1, [], [MATRIX]],
  ])
})

test('a retry after midnight keeps the paths of the first attempt', async () => {
  const host = scripted({}, (it) => [() => it.clock.pass(24 * 3600_000), agent()(it), () => ({ ok: false, unavailable: true, text: '' })])

  await host.start()

  assert.deepEqual(host.events().filter((event) => event.type === 'step.started').map((event) => event.outputs), [[RESEARCH], [RESEARCH], ['details/2026-10-12/consistency-matrix-checkout.md']])
})

test('an agent the host cannot start stops the run without spending the attempt; the next run dispatches it again', async () => {
  const host = scripted({}, (it) => [() => ({ ok: false, unavailable: true, text: '', error: 'agent "solution-researcher" is not installed' })])

  const outcome = await host.start()

  assert.deepEqual(outcome, { status: 'blocked', slug: SLUG, phase: 'RESEARCH', code: 'agent-unavailable', reason: 'agent "solution-researcher" is not installed' })
  assert.deepEqual(host.types(), ['run.started', 'step.started', 'run.stopped'])
  assert.deepEqual(host.events()[2], { ...host.events()[2], code: 'agent-unavailable', reason: outcome.reason })

  host.agentRunner.behaviours.push(() => ({ ok: false, unavailable: true, text: '' }))
  assert.equal((await host.run()).reason, 'solution-researcher could not be started')
  host.agentRunner.behaviours.push(agent()(host), () => ({ ok: false, unavailable: true, text: '' }))
  await host.run()
  assert.deepEqual(host.agentRunner.dispatches.map((dispatch) => dispatch.label).slice(0, 3), Array(3).fill(`skraft ${SLUG} · research · attempt 1`))
  assert.equal(host.events().filter((event) => event.type === 'step.started' && event.step === 'research').length, 1)
})

test('an agent a person stops without finishing stops the run; one that answers nothing but did its work goes on', async () => {
  const host = scripted({}, () => [() => ({ ok: false, text: '', interrupted: true, error: 'aborted by the user' })])

  const outcome = await host.start()

  assert.deepEqual(outcome, { status: 'blocked', slug: SLUG, phase: 'RESEARCH', code: 'agent-failed', reason: 'solution-researcher stopped without finishing: aborted by the user' })
  assert.deepEqual(host.types(), ['run.started', 'step.started', 'run.stopped'])
  host.agentRunner.behaviours.push(() => ({ ok: false, text: '', interrupted: true }))
  assert.equal((await host.run()).reason, 'solution-researcher stopped without finishing: no answer')

  host.agentRunner.behaviours.push(agent({ answer: { ok: false, text: '' } })(host), () => ({ ok: false, unavailable: true, text: '' }))
  assert.equal((await host.run()).code, 'agent-unavailable')
  assert.equal(host.agentRunner.dispatches.at(-1).agent, 'solution-architect')
})

test('a step records what its dispatch cost and how long its agent took, whichever command records it, the time the run waited on an answer left out', async () => {
  const host = scripted({}, (it) => [
    async (dispatch) => {
      it.clock.advance(90_000)
      await agent()(it)(dispatch)
      return { ok: true, text: 'done', costUsd: 0.42 }
    },
    async (dispatch) => {
      it.clock.advance(240_000)
      it.git.commits = async () => null
      return agent()(it)(dispatch)
    },
    () => ({ ok: false, unavailable: true, text: '' }),
  ])

  const waiting = await host.start()
  host.clock.sleep(2 * 3_600_000)
  delete host.git.commits
  await host.decide({ answer: 'RETRY' })
  await host.run()

  assert.equal(waiting.code, 'environment')
  const [recorded, design] = ['research', 'design'].map((step) => host.events().find((event) => event.type === 'step.recorded' && event.step === step))
  assert.equal(recorded.durationMs, 90_000)
  assert.equal(recorded.cost, 0.42)
  assert.equal(design.durationMs, 240_000)
  assert.ok(host.agentRunner.dispatches[0].prompt.includes('- Story: none\n'))
})

test('a run resumed once done dispatches nothing and writes nothing', async () => {
  const host = scripted({}, nominal)
  await host.start()
  const lines = await host.tracking.lines(SLUG)

  const again = await host.run()

  assert.deepEqual(again, { status: 'done', slug: SLUG, phase: 'PUBLISH', code: null, reason: 'PUBLISH closed' })
  assert.equal(host.agentRunner.dispatches.length, 5)
  assert.deepEqual(await host.tracking.lines(SLUG), lines)
})

test('a later agent reads the DISCUSS stories already in the tracking folder', async () => {
  const host = scripted({}, (it) => [agent()(it), () => ({ ok: false, unavailable: true, text: '' })])
  await host.tracking.write(SLUG, 'plans/2026-10-01/stories-v1.md', '# Stories\n')
  await host.tracking.write(SLUG, 'plans/2026-10-01/ac-draft-us-1.md', '# AC\n')
  await host.tracking.write(SLUG, 'plans/2026-10-01/notes.md', '# Notes\n')

  await host.start()

  assert.deepEqual(host.events()[0].artifacts, ['plans/2026-10-01/ac-draft-us-1.md', 'plans/2026-10-01/stories-v1.md'])
  assert.ok(host.agentRunner.dispatches[1].prompt.includes([
    '- Read first:',
    `- ${TRACKING}/plans/2026-10-01/ac-draft-us-1.md`,
    `- ${TRACKING}/plans/2026-10-01/stories-v1.md`,
    `- ${TRACKING}/${RESEARCH}`,
  ].join('\n')))
})

test('a run whose journal another writer changed meanwhile stops without breaking the chain', async () => {
  const appended = pipelineHost()
  await appended.init()
  appended.agentRunner.behaviours.push(async (dispatch) => {
    await appended.tracking.append(SLUG, JSON.stringify({ type: 'decision.recorded', prev: 'x' }))
    return agent()(appended)(dispatch)
  })
  const outcome = await appended.run()
  assert.deepEqual(outcome, { status: 'blocked', slug: SLUG, phase: null, code: 'journal-changed', reason: `${SLUG}: another run wrote events.jsonl meanwhile; run again once it stops` })

  const rewritten = pipelineHost()
  await rewritten.init()
  rewritten.agentRunner.behaviours.push(async (dispatch) => {
    rewritten.tracking.rewriteJournal(SLUG, (lines) => [...lines.slice(0, -1), lines.at(-1).replace('"attempt":1', '"attempt":2')])
    return agent()(rewritten)(dispatch)
  })
  assert.equal((await rewritten.run()).code, 'journal-changed')
})

test('a blocked run run again writes nothing more', async () => {
  const host = scripted({ answers: [{ answer: 'STOP' }] }, (it) => [agent({ fill: false })(it), agent({ fill: false })(it)])
  const first = await host.start()
  const lines = await host.tracking.lines(SLUG)

  const again = await host.run()

  assert.deepEqual(again, first)
  assert.deepEqual(await host.tracking.lines(SLUG), lines)
  assert.deepEqual(host.events().at(-1), { ...host.events().at(-1), type: 'run.finished', status: 'blocked', code: 'repeated-failure', reason: first.reason })
})

test('a configuration that became invalid stops the run before anything is dispatched', async () => {
  const host = pipelineHost()
  await host.init()
  await host.deps.workspace.write('skraft-config.json', '{ "components": 3 }')

  const outcome = await host.run()

  assert.deepEqual(outcome, { status: 'blocked', slug: SLUG, phase: null, code: 'config-invalid', reason: 'skraft-config.json is invalid: components must be an array' })
  assert.equal(host.agentRunner.dispatches.length, 0)
})

test('the engineer works on every component, each with its test command when it has one and each gate it runs before its result with its command or, without one, the exact absent call that declares it, a front end\'s e2e command last among them and mutation left out, a path list left out being the whole root', async () => {
  const WEB = { name: 'web', root: '../web', stack: 'react', mocking: { strategy: 'inprocess' }, paths: { src: ['src'], tests: ['src'] }, commands: { lint: 'npx eslint .' } }
  const host = scripted({ components: [API, WEB] }, (it) => [agent()(it), agent()(it), agent()(it), () => ({ ok: false, unavailable: true, text: '' })])

  await host.start()

  const deliver = host.agentRunner.dispatches[3].prompt
  assert.ok(deliver.includes(`- .copilot-tracking/skraft-plans/${SLUG}\n- src\n- tests\n- ../web/src\n- ./* (the files right in the root of api)\n- ../web/* (the files right in the root of web)\n- Components:\n- api: . (dotnet), mocking: inprocess, contract testing: off, tests: dotnet test\n- web: ../web (react), mocking: inprocess, contract testing: off\n`), deliver)
  assert.ok(host.agentRunner.dispatches[2].prompt.includes(`- .copilot-tracking/skraft-plans/${SLUG}\n- src\n- tests\n- ../web/src\n- ./* (the files right in the root of api)`))
  assert.ok(deliver.endsWith(`- Gate commands: run those of each component you changed, from its root, through skraft_repl, and fix every failure; the DELIVER review reads the traced runs of your attempt:\n${[...API_GATES, absentLine('web', 'build'), absentLine('web', 'format'), '- web: lint: npx eslint .', absentLine('web', 'architecture'), absentLine('web', 'coverage')].join('\n')}\n${EVIDENCE}`), deliver)

  const partial = scripted({ components: [{ ...API, paths: { src: ['src'] } }, { ...WEB, paths: { tests: ['src'] }, commands: { e2e: 'npx playwright test', mutation: 'npx stryker run' } }] }, (it) => [agent()(it), agent()(it), agent()(it), () => ({ ok: false, unavailable: true, text: '' })])
  await partial.start()
  const [distill, engineer] = partial.agentRunner.dispatches.slice(2).map((dispatch) => dispatch.prompt)
  assert.ok(distill.includes(`- .copilot-tracking/skraft-plans/${SLUG}\n- src\n- .\n- ../web\n- ../web/src\n- ./* (the files right in the root of api)`), distill)
  assert.ok(engineer.includes(`- .copilot-tracking/skraft-plans/${SLUG}\n- src\n- .\n- ../web\n- ../web/src\n- ./* (the files right in the root of api)`), engineer)
  assert.ok(engineer.endsWith(`- Gate commands: run those of each component you changed, from its root, through skraft_repl, and fix every failure; the DELIVER review reads the traced runs of your attempt:\n${[...API_GATES, ...['build', 'format', 'lint', 'architecture', 'coverage'].map((gate) => absentLine('web', gate)), '- web: e2e: npx playwright test'].join('\n')}\n${EVIDENCE}`), engineer)
})

test('the test and gate commands the engineer is given have the run\'s base in place of {baseSha}', async () => {
  const host = scripted({ components: [{ ...API, commands: { test: 'dotnet test --filter Since={baseSha}' } }] }, (it) => [agent()(it), agent()(it), agent()(it), () => ({ ok: false, unavailable: true, text: '' })])

  await host.start()

  assert.ok(host.agentRunner.dispatches[3].prompt.includes('- api: . (dotnet), mocking: inprocess, contract testing: off, tests: dotnet test --filter Since=root-0\n'))
  assert.ok(host.agentRunner.dispatches[3].prompt.endsWith(`\n- api: test: dotnet test --filter Since=root-0\n${absentLine('api', 'architecture')}\n${absentLine('api', 'coverage')}\n${EVIDENCE}`), host.agentRunner.dispatches[3].prompt)
})
