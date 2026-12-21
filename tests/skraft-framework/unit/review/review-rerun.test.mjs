import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withContext } from '../support/answer-yaml.mjs'
import { agent, API, finding, green, lenses, nominal, REFS_42, refutes, reviews, says, scripted, SLUG, tddCycle, TRACKING } from '../support/pipeline-host.mjs'
import { ejectedPipeline, edit, withLenses } from '../workflow/support.mjs'
import { BUILT_IN_WORKFLOW, InMemoryAgentCatalog, PLUGIN_AGENTS } from '../support/in-memory-host.mjs'
import { indexFor } from '../support/decisions.mjs'
import { openJournal } from '../../../../plugins/skraft-framework/engine/application/journal/run-journal.mjs'

const blocker = says('consistency', 'fail', [finding('F1', 'blocker', 'the ADR contradicts the context map')])

/** The lenses dispatched by the review node on its pass. @param {ReturnType<typeof scripted>} host @param {string} step @param {number} visit */
const askedOn = (host, step, visit) => host.agentRunner.reviewed()
  .filter((dispatch) => dispatch.agent !== 'finding-refuter' && dispatch.label.includes(` · ${step} · `) && (visit > 1 ? dispatch.label.includes(`· pass ${visit} ·`) : !dispatch.label.includes('· pass ')))
  .map((dispatch) => dispatch.agent)

test('on the next pass a lens that had findings runs again; the clean ones whose inputs did not move keep their verdict', async () => {
  const host = scripted({}, (it) => [
    ...nominal(it).slice(0, 2),
    agent({ fill: false })(it),
    ...nominal(it).slice(2),
  ])
  host.agentRunner.review = lenses({ consistency: [blocker] })

  await host.start()

  assert.deepEqual(askedOn(host, 'design_review', 1), ['consistency-lens', 'architecture-compliance-lens', 'fitness-lens'])
  assert.deepEqual(askedOn(host, 'design_review', 2), ['consistency-lens'])
  const second = host.events().filter((event) => event.type === 'review.lens' && event.step === 'design_review' && event.visit === 2)
  assert.deepEqual(second.map(({ lens, verdict, reused }) => [lens, verdict, reused]), [
    ['architecture-compliance', 'pass', true],
    ['fitness', 'pass', true],
    ['consistency', 'pass', undefined],
  ])
  const first = host.events().find((event) => event.type === 'review.lens' && event.lens === 'fitness')
  assert.equal(second[1].fingerprint, first.fingerprint)
  assert.deepEqual(reviews(host).slice(0, 2), [['design_review', 1, 'needs-rework', 'design'], ['design_review', 2, 'approved', 'adr']])
  assert.ok((await host.tracking.read(SLUG, 'reviews/design_review-1/verdict.yaml')).endsWith('\nreused: []\n'))
  assert.ok((await host.tracking.read(SLUG, 'reviews/design_review-2/verdict.yaml')).endsWith('\nrefutations: []\nreused:\n  - lens: "architecture-compliance"\n  - lens: "fitness"\n'))
})

test('a lens that passed with a low finding runs again on the next pass, its inputs unchanged', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), agent({ fill: false })(it), ...nominal(it).slice(2)])
  host.agentRunner.review = lenses({ consistency: [blocker], fitness: [says('fitness', 'pass', [finding('F1', 'low', 'name the latency budget')])] })

  await host.start()

  assert.deepEqual(askedOn(host, 'design_review', 2), ['consistency-lens', 'fitness-lens'])
})

test('an answer that cannot be read is asked once more with the reason; a second one asks for a recovery naming the lens, and the retried run asks only that lens again', async () => {
  const host = scripted({}, nominal)
  host.agentRunner.review = lenses({ consistency: ['Looks fine to me.', 'lens: consistency\nverdict: ok\nfindings: []'] })

  const outcome = await host.start()

  const reason = 'consistency-lens answered 2 times without a readable verdict: verdict "ok" is not one of pass, fail, inconclusive'
  assert.deepEqual([outcome.status, outcome.code], ['waiting', 'unforeseen'])
  const question = host.events().filter((event) => event.type === 'question.asked').at(-1)
  assert.deepEqual([question.step, question.incidents[0].category], ['design_review', 'lens-unreadable'])
  assert.equal(await host.tracking.read(SLUG, question.incident.log.slice(question.incident.log.indexOf('logs/'))), `${reason}\n`)
  const asked = host.agentRunner.reviewed().filter((dispatch) => dispatch.agent === 'consistency-lens')
  assert.deepEqual(asked.map((dispatch) => dispatch.label), [`skraft ${SLUG} · design_review · consistency · attempt 1`, `skraft ${SLUG} · design_review · consistency · attempt 2`])
  assert.ok(asked[1].prompt.endsWith('\n\nYour previous answer was refused: the answer is not the YAML document the brief shows (line 1: is not a `key: value` line). Answer again with the YAML document only.'), asked[1].prompt)
  assert.deepEqual(host.agentRunner.batches.map((batch) => batch.map((dispatch) => dispatch.agent)), [['consistency-lens', 'architecture-compliance-lens', 'fitness-lens'], ['consistency-lens']])
  assert.equal(host.events().some((event) => event.type === 'step.recorded' && event.step === 'design_review'), false)
  assert.deepEqual(host.events().filter((event) => event.type === 'review.lens').map((event) => event.lens), ['architecture-compliance', 'fitness'])

  assert.equal((await host.decide({ answer: 'RETRY', by: 'host-llm', model: 'observed-test-model', cost: 0.02, costUnit: 'USD' })).ok, true)
  assert.equal((await host.run()).status, 'done')

  assert.deepEqual(host.agentRunner.batches[2].map((dispatch) => dispatch.label), [`skraft ${SLUG} · design_review · consistency · attempt 1`])
  assert.equal(host.events().filter((event) => event.type === 'step.started' && event.step === 'design_review').length, 1)
  assert.deepEqual(host.events().filter((event) => event.type === 'review.lens' && event.step === 'design_review').map((event) => event.lens), ['architecture-compliance', 'fitness', 'consistency'])
  assert.deepEqual(reviews(host)[0], ['design_review', 1, 'approved', 'adr'])
})

test('an answer read on the second ask counts; one in a fenced block after prose is read; a lens that answered nothing is asked again', async () => {
  const host = scripted({}, nominal)
  host.agentRunner.review = lenses({
    consistency: [{ ok: false, text: '', error: 'consistency-lens ended: max_turns' }, `I checked the ADR.\n\n\`\`\`yaml\n${says('consistency', 'pass')}\n\`\`\``],
    fitness: [`\`\`\`yaml\nlens: fitness\nverdict: fail\nfindings: []\n\`\`\`\nThat was the example; my answer:\n\`\`\`\n${says('fitness', 'pass')}\n\`\`\``],
  })

  assert.equal((await host.start()).status, 'done')
  const retry = host.agentRunner.reviewed().find((dispatch) => dispatch.label.endsWith('consistency · attempt 2'))
  assert.ok(retry.prompt.endsWith('Your previous answer was refused: consistency-lens ended: max_turns. Answer again with the YAML document only.'), retry.prompt)
})

test('a refuter answer that cannot be read twice leaves the finding unverifiable, so it counts', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), agent()(it), ...nominal(it).slice(2)])
  host.agentRunner.review = lenses({ consistency: [blocker], refuter: ['no idea', 'still no idea'] })

  await host.start()

  assert.deepEqual(host.events().filter((event) => event.type === 'review.refuted').map(({ verdict, reason }) => [verdict, reason]), [['unverifiable', 'unreadable 2 times: the answer is not the YAML document the brief shows (line 1: is not a `key: value` line)']])
  assert.deepEqual(reviews(host)[0], ['design_review', 1, 'needs-rework', 'design'])
})

test('a lens the host cannot start stops the run; the next run asks only the lenses that had not answered', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), ...nominal(it).slice(2)])
  const answers = lenses({ consistency: [{ ok: false, text: '', unavailable: true, error: 'consistency-lens is not installed' }] })
  const scratch = []
  host.agentRunner.review = async (dispatch) => {
    if (dispatch.agent === 'fitness-lens') await host.tracking.write(SLUG, '.tmp/fitness-notes', 'x')
    if (dispatch.agent === 'consistency-lens') scratch.push(await host.tracking.list(SLUG, '.tmp'))
    return answers(dispatch)
  }

  const stopped = await host.start()

  assert.deepEqual(stopped, { status: 'blocked', slug: SLUG, phase: 'DESIGN', code: 'agent-unavailable', reason: 'consistency-lens is not installed' })
  assert.deepEqual(host.events().filter((event) => event.type === 'review.lens').map((event) => event.lens), ['architecture-compliance', 'fitness'])

  const resumed = await host.run()

  assert.equal(resumed.status, 'done')
  assert.deepEqual(scratch, [[], ['.tmp/fitness-notes']])
  assert.deepEqual(host.agentRunner.batches[1].map((dispatch) => dispatch.agent), ['consistency-lens'])
  assert.equal(host.events().filter((event) => event.type === 'step.started' && event.step === 'design_review').length, 1)
})

test('a resumed review does not check again the findings of a lens the refuter already answered', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), agent()(it), ...nominal(it).slice(2)])
  host.agentRunner.review = lenses({
    consistency: [says('consistency', 'fail', [finding('F1', 'blocker', 'the ADR is missing'), finding('F2', 'high', 'two contexts own payments')])],
    fitness: [says('fitness', 'fail', [finding('F1', 'high', 'no latency budget', { location: 'src/Checkout.cs:13' })])],
    refuter: [refutes('refuted'), refutes('confirmed'), { ok: false, text: '', unavailable: true, error: 'finding-refuter is not installed' }],
  })

  assert.equal((await host.start()).code, 'agent-unavailable')
  await host.run()

  assert.deepEqual(host.agentRunner.reviewed().filter((dispatch) => dispatch.agent === 'finding-refuter').map((dispatch) => dispatch.label.split(' · ')[2]), [
    'refute consistency F1, consistency F2', 'refute fitness F1', 'refute fitness F1',
  ])
  const recorded = host.events().find((event) => event.type === 'step.recorded' && event.step === 'design_review')
  assert.deepEqual(recorded.failures, ['consistency F2 G1 high at src/Checkout.cs:12: two contexts own payments', 'fitness F1 G1 high at src/Checkout.cs:13: no latency budget'])
})

test('each lens journals its own cost, and the review records what its lenses and checks cost together', async () => {
  const host = scripted({}, nominal)
  host.agentRunner.review = (dispatch) => ({ ok: true, text: says(dispatch.agent.replace(/-lens$/, ''), 'pass'), costUsd: 0.25 })

  await host.start()

  const lensed = host.events().filter((event) => event.type === 'review.lens' && event.step === 'design_review')
  assert.deepEqual(lensed.map((event) => event.cost), [0.25, 0.25, 0.25])
  const recorded = host.events().find((event) => event.type === 'step.recorded' && event.step === 'design_review')
  assert.equal(recorded.cost, 0.75)
  assert.equal((await host.view()).costUsd, 0.75 * 3 + 0.25 * 2)

  const batched = scripted({}, nominal)
  batched.agentRunner.batchCostUsd = 0.5
  await batched.start()
  assert.equal(batched.events().find((event) => event.type === 'review.lens').cost, undefined)
  assert.equal(batched.events().find((event) => event.type === 'step.recorded' && event.step === 'design_review').cost, 0.5)

  const silent = scripted({}, nominal)
  await silent.start()
  assert.equal(silent.events().find((event) => event.type === 'step.recorded' && event.step === 'design_review').cost, undefined)
  assert.equal((await silent.view()).costUsd, null)
})

const WITH_THREATS = withLenses(BUILT_IN_WORKFLOW, 'design_review', ['consistency', 'architecture-compliance', 'fitness', 'acme-threat-model'])

test('a lens the repository adds to a review runs with the others, as a repository agent reading every input', async () => {
  const host = scripted({ files: ejectedPipeline(WITH_THREATS, { components: [API] }), catalog: new InMemoryAgentCatalog({ repository: ['acme-threat-model-lens'] }) }, (it) => nominal(it, REFS_42))
  host.agentRunner.review = lenses({ 'acme-threat-model': [says('acme-threat-model', 'fail', [finding('F1', 'medium', 'card data crosses the gateway unencrypted')])] })
  host.agentRunner.behaviours.splice(2, 0, agent()(host))

  await host.start({ story: { issue: 42, title: 'Pay by card' } })

  const [batch] = host.agentRunner.batches
  assert.deepEqual(batch.map(({ agent: id, source }) => `${id} ${source}`), ['consistency-lens plugin', 'architecture-compliance-lens plugin', 'fitness-lens plugin', 'acme-threat-model-lens repository'])
  assert.ok(batch[3].prompt.startsWith('## Skraft review lens: acme-threat-model (DESIGN)\n- Story: #42 — Pay by card\n'), batch[3].prompt)
  assert.deepEqual(batch[3].prompt.split('\n').filter((line) => /^  - .+: \/work\//.test(line)).map((line) => line.split(':')[0].trim()), [
    '- Review context (story, project rules, who wrote which document)', '- Documents of this phase', '- Documents of this phase', '- Documents of the story and of the other phases', '- Documents of the story and of the other phases',
    '- Changes since the base of the run (open a whole file only when the patch lacks the context a finding needs)',
    '- Paths those changes touch (a path with no section in the patch is a new file',
  ])
  assert.deepEqual(reviews(host)[0], ['design_review', 1, 'needs-rework', 'design'])
})

test('a lens nobody provides refuses the workflow, naming the lens and its agent', async () => {
  const host = scripted({ files: ejectedPipeline(WITH_THREATS) }, () => [])

  const outcome = await host.init()

  assert.equal(outcome.ok, false)
  assert.match(outcome.reason, /node design_review: lens acme-threat-model \(agent acme-threat-model-lens\) not found in the plugin, \.claude\/agents\/ or \.github\/agents\//)

  const noRefuter = scripted({ catalog: new InMemoryAgentCatalog({ plugin: PLUGIN_AGENTS.filter((id) => id !== 'finding-refuter') }) }, () => [])
  const refused = await noRefuter.init()
  assert.match(refused.reason, /node design_review: agent finding-refuter not found/)
  assert.equal(refused.reason.match(/finding-refuter/g).length, 1)
})

test('a skill a lens or the refuter declares and nobody provides refuses the workflow, naming the node, the agent and the skill', async () => {
  const catalog = new InMemoryAgentCatalog({
    skills: { 'fitness-lens': ['acme-latency-budget', 'architecture-review-criteria'], 'coverage-lens': ['acme-scenarios'], 'finding-refuter': ['acme-evidence'], 'solution-architect': ['acme-house-style'] },
    skillFiles: { 'architecture-review-criteria': '# Criteria\n' },
  })
  const host = scripted({ catalog }, () => [])

  const outcome = await host.init()

  const where = "not found in the plugin's skills/, .claude/skills/ or .github/skills/"
  assert.deepEqual([outcome.ok, outcome.code, outcome.reason], [false, 'workflow-invalid', [
    `skraft is invalid: node design_review: skill acme-latency-budget of lens fitness (agent fitness-lens) ${where}`,
    `node design_review: skill acme-evidence of agent finding-refuter ${where}`,
    `node distill_review: skill acme-scenarios of lens coverage (agent coverage-lens) ${where}`,
  ].join('; ')])
})

test('each way an answer cannot be read is told to the lens on its second ask', async () => {
  const good = says('consistency', 'pass')
  const notYaml = (line, what) => `the answer is not the YAML document the brief shows (line ${line}: ${what})`
  const many = Array.from({ length: 21 }, (_, index) => finding(`F${index + 1}`, 'low', `note ${index + 1}`))
  const cases = [
    ['', 'the answer holds no YAML document'],
    ['{"lens": "consistency", "verdict": "pass", "findings": []}', notYaml(1, 'is not a `key: value` line')],
    ['- 1\n- 2', notYaml(1, 'is not a `key: value` line')],
    [{ ok: false, text: '' }, 'no answer'],
    [`\`\`\`yaml\n${good}\n\`\`\`\n\`\`\`\n${says('fitness', 'pass')}\n\`\`\``, 'lens is "fitness", expected "consistency"'],
    ['verdict: pass\nfindings: []', 'lens is null, expected "consistency"'],
    ['lens: consistency\nfindings: []', 'verdict null is not one of pass, fail, inconclusive'],
    ['lens: consistency\nverdict: pass', 'findings is missing; write `findings: []` when you find none'],
    ['lens: consistency\nverdict: pass\nfindings: none', notYaml(3, 'findings must be a list of `- key: value` items, or []')],
    ['lens: consistency\nverdict: fail\ndefects:\n  - severity: blocker\n    description: "the ADR is missing"', 'the key defects is not in the contract; the keys are lens, verdict, findings'],
    ['lens: consistency\nverdict: pass\nfindings: []\nlens: fitness', notYaml(4, 'repeats the key lens')],
    ['lens: *consistency\nverdict: pass\nfindings: []', notYaml(1, 'starts its value with a YAML marker; quote the value')],
    ['lens: consistency\nverdict: fail\nfindings:\n  - gate: G1\n    severity: high\n    description: the port: named twice', notYaml(6, 'holds `: ` or ` #` in a plain value; quote the value')],
    ['lens: consistency\nverdict: fail\nfindings:\n  - gate: G1\n    severity: high\n    description: "the port', notYaml(6, 'has a double-quoted value that does not close')],
    ['lens: consistency\nverdict: pass\nfindings: []\n  extra: 1', notYaml(4, 'is indented where a top-level key belongs')],
    ['lens: consistency\n\tverdict: pass', notYaml(2, 'is indented with a tab')],
    ['lens: consistency\nverdict: fail\nfindings:\n  - gate: G1\n    occurrences: "a.md:1"\n      - "b.md:2"', notYaml(6, 'is not a `key: value` line')],
    ['lens: consistency\nverdict: fail\nfindings:\n  - gate: G1\n    occurrences:\n      - "a.md:1"\n    - "b.md:2"', notYaml(7, 'is not a `key: value` line')],
    ['lens: consistency\nverdict: pass\nfindings: []\n"lens verdict": pass', notYaml(4, 'is not a `key: value` line')],
    ['"lens":consistency\nverdict: pass\nfindings: []', notYaml(1, 'is not a `key: value` line')],
    ['lens("consistency") # mine\nverdict: pass\nfindings: []', notYaml(1, 'is not a `key: value` line')],
    ['the lens("consistency")\nverdict: pass\nfindings: []', notYaml(1, 'is not a `key: value` line')],
    [says('consistency', 'fail', [finding('F1', 'high', 'one', { severityReason: '' })]).replace('severityReason:', 'severityReason"":'), 'finding 1: severityReason is missing; say why this severity: what it breaks, for whom'],
    [says('consistency', 'fail', [finding('F1', 'high', 'one', { severityReason: '' })]).replace('severityReason: ""', 'severityReason("")'), 'finding 1: severityReason is missing; say why this severity: what it breaks, for whom'],
    [says('consistency', 'fail', [finding('F1', 'high', 'one')]).replace('severityReason:', '"severityRaison":'), 'finding 1: the key severityRaison is not in the contract; the keys are id, gate, severity, location, description, suggestion, severityReason, drift, occurrences'],
    [says('consistency', 'fail', [finding('F1', 'high', 'one'), { gate: 'G2', severity: 'major', description: 'two' }]), 'finding 2: severity must be one of blocker, high, medium, low'],
    [says('consistency', 'fail', [{ gate: 'G1', severity: 'high', description: '  ' }]), 'finding 1: description is empty'],
    [says('consistency', 'fail', [{ severity: 'high', description: 'no gate named' }]), 'finding 1: gate must name the gate of your table, such as G1'],
    [says('consistency', 'fail', [finding('F1', 'high', 'one', { rule: 'R1' })]), 'finding 1: the key rule is not in the contract; the keys are id, gate, severity, location, description, suggestion, severityReason, drift, occurrences'],
    [says('consistency', 'fail', [finding('F1', 'high', 'one', { drift: 'naming' })]), 'finding 1: drift must be one of label, classification, structural'],
    [says('consistency', 'fail', [finding('F1', 'low', 'one'), { gate: 'G1', severity: 'low', location: 'a.md:1', description: 'two', drift: 'label', occurrences: 'a.md:1' }]), 'finding 2: severityReason is missing; say why this severity: what it breaks, for whom'],
    [says('consistency', 'fail', [{ gate: 'G1', severity: 'medium', location: 'a.md:1', description: 'one', severityReason: '  ', drift: 'label', occurrences: 'a.md:1' }]), 'finding 1: severityReason is missing; say why this severity: what it breaks, for whom'],
    [says('consistency', 'fail', [{ gate: 'G1', severity: 'high', location: 'a.md:1', description: 'one', severityReason: 'billing breaks', occurrences: 'a.md:1' }]), 'finding 1: drift must be one of label, classification, structural'],
    [says('consistency', 'fail', [{ gate: 'G1', severity: 'blocker', location: 'a.md:1', description: 'one', severityReason: 'billing breaks', drift: 'label' }]), 'finding 1: occurrences is missing; list every `path:line` the same fact is wrong at, the location first'],
    [says('consistency', 'fail', [finding('F1', 'high', 'one', { occurrences: ' , ; ' })]), 'finding 1: occurrences is missing; list every `path:line` the same fact is wrong at, the location first'],
    [says('consistency', 'pass', [finding('F1', 'high', 'the ADR is missing')]), 'verdict is pass but finding F1 is high'],
    [says('consistency', 'fail', many), '21 findings; give at most 20, the most severe first'],
  ]
  for (const [bad, reason] of cases) {
    const host = scripted({}, nominal)
    host.agentRunner.review = lenses({ consistency: [bad, good] })

    await host.start()

    const retry = host.agentRunner.reviewed().find((dispatch) => dispatch.label.endsWith('consistency · attempt 2'))
    assert.ok(retry?.prompt.endsWith(`Your previous answer was refused: ${reason}. Answer again with the YAML document only.`), `${typeof bad === 'string' ? bad : JSON.stringify(bad)}\n${retry?.prompt}`)
  }
})

test('the last fenced block of an answer is read whatever its tag, its words in any case; a finding without id takes the first free number, its text on one line', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), agent()(it), ...nominal(it).slice(2)])
  const answer = says('consistency-lens', 'FAIL', [finding('F1', 'low', 'a note'), withContext({ gate: 'G2', severity: 'Medium', location: '', description: 'no owner\n   for refunds' }), finding('F3', 'low', 'another note')])
  // The answer ends on a key left empty.
  host.agentRunner.review = lenses({ consistency: [`Notes first.\n\`\`\`text\n${answer}\n    suggestion:\n\`\`\``] })

  await host.start()

  const recorded = host.events().find((event) => event.type === 'step.recorded' && event.step === 'design_review')
  assert.deepEqual(recorded.failures, ['consistency F2 G2 medium: no owner for refunds', 'consistency F1 G1 low at src/Checkout.cs:12: a note', 'consistency F3 G1 low at src/Checkout.cs:12: another note'])
  assert.deepEqual(host.events().find((event) => event.type === 'review.lens' && event.lens === 'consistency').findings.map(({ id }) => id), ['F1', 'F2', 'F3'])
})

test('a refuter answer with a verdict outside the three is asked again with the reason', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), agent()(it), ...nominal(it).slice(2)])
  host.agentRunner.review = lenses({ consistency: [blocker], refuter: ['reason: "?"', refutes('confirmed')] })

  await host.start()

  const retry = host.agentRunner.reviewed().find((dispatch) => dispatch.label.endsWith('refute consistency F1 · attempt 2'))
  assert.ok(retry.prompt.endsWith('Your previous answer was refused: verdict null is not one of confirmed, refuted, unverifiable. Answer again with the YAML document only.'), retry.prompt)
})

test('a lens two review nodes share is asked by each; the second never takes over the first one\'s verdict or checks', async () => {
  const workflow = withLenses(BUILT_IN_WORKFLOW, 'distill_review', ['consistency', 'coverage'])
  const host = scripted({ files: ejectedPipeline(workflow, { components: [API] }) }, (it) => [...nominal(it).slice(0, 3), agent()(it), nominal(it)[3]])
  host.agentRunner.review = lenses({
    consistency: [says('consistency', 'fail', [finding('F1', 'blocker', 'the ADR is missing')]), says('consistency', 'fail', [finding('F1', 'blocker', 'the plan skips refunds')])],
    refuter: [refutes('refuted'), refutes('confirmed')],
  })

  await host.start()

  assert.deepEqual(host.agentRunner.batches.slice(0, 2).map((batch) => batch.map((dispatch) => dispatch.label.split(' · ').slice(1).join(' · '))), [
    ['design_review · consistency · attempt 1', 'design_review · architecture-compliance · attempt 1', 'design_review · fitness · attempt 1'],
    ['design_review · refute consistency F1 · attempt 1'],
  ])
  assert.deepEqual(host.agentRunner.batches[3].map((dispatch) => dispatch.label.split(' · ').slice(1).join(' · ')), ['distill_review · refute consistency F1 · attempt 1'])
  assert.deepEqual(reviews(host).slice(0, 2), [['design_review', 1, 'approved', 'adr'], ['distill_review', 1, 'needs-rework', 'distill']])
})

test('every lens that answered unreadably twice is named', async () => {
  const host = scripted({}, (it) => nominal(it).slice(0, 2))
  host.agentRunner.review = lenses({ consistency: ['no', 'no'], fitness: ['[]', '[]'] })

  await host.start()

  const notYaml = 'the answer is not the YAML document the brief shows (line 1: is not a `key: value` line)'
  const { incident } = host.events().filter((event) => event.type === 'question.asked').at(-1)
  assert.equal(await host.tracking.read(SLUG, incident.log.slice(incident.log.indexOf('logs/'))), `consistency-lens answered 2 times without a readable verdict: ${notYaml}; fitness-lens answered 2 times without a readable verdict: ${notYaml}\n`)
})

test('each agent\'s documents in the tracking folder reach the lenses, by phase, with a shared context naming who wrote them', async () => {
  const rules = ['AGENTS.md', 'CLAUDE.md', 'CONTRIBUTING.md', '.github/copilot-instructions.md', 'docs/adr/decisions-index.md']
  const host = scripted({ files: Object.fromEntries(rules.map((path) => [path, '# Rules\n'])) }, (it) => [
    agent()(it),
    agent({ work: ({ git, tracking }) => {
      tracking.write(SLUG, 'details/2026-10-11/supersession-plan-checkout.md', '# Supersession plan\n')
      tracking.write(SLUG, 'results/notes.json', '{}')
      git.commit('docs(checkout): ADR for the card payment', ['docs/adr/adr-001-card-payment.md', 'docs/architecture/context-map.md'], REFS_42)
    } })(it),
    ...nominal(it, REFS_42).slice(2),
  ])

  await host.start({ story: { issue: 42, title: 'Pay by card' } })

  const design = host.events().find((event) => event.type === 'step.recorded' && event.step === 'design')
  assert.deepEqual(design.documents, ['details/2026-10-11/consistency-matrix-checkout.md', 'details/2026-10-11/structural-scan.json', 'details/2026-10-11/supersession-plan-checkout.md'])
  const fitness = host.agentRunner.reviewed().find((dispatch) => dispatch.agent === 'fitness-lens').prompt
  assert.deepEqual(fitness.split('\n').filter((line) => /^  - .+: \//.test(line)), [
    `  - Review context (story, project rules, who wrote which document): ${TRACKING}/reviews/design_review-1/context.md`,
    `  - Documents of this phase: ${TRACKING}/details/2026-10-11/consistency-matrix-checkout.md`,
    `  - Documents of this phase: ${TRACKING}/details/2026-10-11/structural-scan.json`,
    `  - Documents of this phase: ${TRACKING}/details/2026-10-11/supersession-plan-checkout.md`,
    `  - Documents of the story and of the other phases: ${TRACKING}/plans/2026-10-11/issue-42.md`,
    `  - Documents of the story and of the other phases: ${TRACKING}/research/2026-10-11/checkout-research.md`,
    `  - Changes since the base of the run (open a whole file only when the patch lacks the context a finding needs): ${TRACKING}/reviews/design_review-1/design.patch`,
    `  - Paths those changes touch (a path with no section in the patch is a new file: open it): ${TRACKING}/reviews/design_review-1/design-files.txt`,
  ])
  assert.equal(await host.tracking.read(SLUG, 'reviews/design_review-1/design-files.txt'), 'docs/adr/adr-001-card-payment.md\ndocs/architecture/context-map.md\n')
  assert.equal(await host.tracking.read(SLUG, 'reviews/design_review-1/context.md'), [
    '# Review context: design_review (DESIGN)',
    '', '## Story', '', '#42 — Pay by card', '', 'Story documents:', `- ${TRACKING}/plans/2026-10-11/issue-42.md`,
    '', '## Project rules', '', ...rules.map((path) => `- ${path}`),
    '', '## Documents by phase',
    '', '### RESEARCH', '', '- research (solution-researcher):', `  - ${TRACKING}/research/2026-10-11/checkout-research.md`,
    '', '### DESIGN (under review)', '', '- design (solution-architect):', `  - ${TRACKING}/details/2026-10-11/consistency-matrix-checkout.md`,
    `  - ${TRACKING}/details/2026-10-11/structural-scan.json`, `  - ${TRACKING}/details/2026-10-11/supersession-plan-checkout.md`,
    '',
  ].join('\n'))
  const coverage = host.agentRunner.reviewed().find((dispatch) => dispatch.agent === 'coverage-lens').prompt
  assert.ok(coverage.includes(`  - Documents of the story and of the other phases: ${TRACKING}/details/2026-10-11/supersession-plan-checkout.md`), coverage)
  const story = await host.tracking.read(SLUG, 'reviews/distill_review-1/context.md')
  assert.ok(story.includes('- distill (acceptance-designer):'), story)

  const bare = scripted({}, nominal)
  await bare.start()
  assert.ok((await bare.tracking.read(SLUG, 'reviews/design_review-1/context.md')).includes('## Project rules\n\nnone found\n'))
})

test('a lens reading the changed paths runs again when a changed file\'s content changes, its path already listed', async () => {
  const host = scripted({ files: { 'docs/adr/decisions-index.md': indexFor(1), 'docs/adr/adr-001-card-payment.md': '---\nstatus: Proposed\ndecision: We will pay by card.\n---\n# ADR 001\n**Status:** Proposed\n' } }, (it) => [
    ...nominal(it).slice(0, 2),
    agent({ fill: false, work: () => it.deps.workspace.write('docs/adr/adr-001-card-payment.md', '---\nstatus: Proposed\ndecision: We will pay by card.\n---\n# ADR 001\n**Status:** Proposed\nThe payment context owns refunds.\n') })(it),
    ...nominal(it).slice(2),
  ])
  host.agentRunner.review = lenses({ consistency: [blocker] })

  await host.start()

  assert.deepEqual(askedOn(host, 'design_review', 2), ['consistency-lens', 'architecture-compliance-lens', 'fitness-lens'])
})

test('a lens answer that gives two findings the same id is asked again', async () => {
  const host = scripted({}, nominal)
  host.agentRunner.review = lenses({ consistency: [says('consistency', 'fail', [finding('F1', 'high', 'one'), finding('F1', 'blocker', 'two')]), says('consistency', 'pass')] })

  await host.start()

  const retry = host.agentRunner.reviewed().find((dispatch) => dispatch.label.endsWith('consistency · attempt 2'))
  assert.ok(retry.prompt.endsWith('Your previous answer was refused: finding id F1 is used twice. Answer again with the YAML document only.'), retry.prompt)
})

test('a review resumed after a stop still counts what its lenses cost before the stop, and the batches the host costs as a whole', async () => {
  const host = scripted({}, nominal)
  host.agentRunner.batchCostUsd = 0.5
  host.agentRunner.review = lenses({ fitness: [{ ok: false, text: '', unavailable: true, error: 'fitness-lens is not installed' }] })
  const priced = host.agentRunner.review
  host.agentRunner.review = async (dispatch) => {
    const answer = await priced(dispatch)
    return typeof answer === 'string' ? { ok: true, text: answer, costUsd: 0.25 } : answer
  }

  assert.equal((await host.start()).code, 'agent-unavailable')
  assert.equal((await host.run()).status, 'done')

  const recorded = host.events().find((event) => event.type === 'step.recorded' && event.step === 'design_review')
  assert.equal(recorded.cost, 0.25 * 3 + 0.5 * 2)
  assert.deepEqual(host.events().filter((event) => event.type === 'review.cost' && event.step === 'design_review').map(({ visit, cost }) => [visit, cost]), [[1, 0.5], [1, 0.5]])
})

test('a review running a lens twice, a lens node without a lens name, or a lens with a model family it cannot run on, is refused', async () => {
  const refusal = async (workflow) => (await scripted({ files: ejectedPipeline(workflow, { components: [API] }) }, () => []).init()).reason
  const twice = edit(withLenses(BUILT_IN_WORKFLOW, 'design_review', ['consistency', 'fitness']),
    ['  design_review_lenses -> design_review_fitness -> design_review_refuter\n', '  design_review_lenses -> design_review_fitness -> design_review_refuter\n  design_review_again [shape=note, lens="consistency", model="sonnet"]\n  design_review_lenses -> design_review_again -> design_review_refuter\n'])

  assert.match(await refusal(twice), /node design_review_lenses: lens consistency runs twice; a lens runs at most once per review/)
  assert.match(await refusal(edit(BUILT_IN_WORKFLOW, ['lens="consistency"', 'lens="consistency:2"'])), /node design_review_consistency: lens="consistency:2" must be a kebab-case lens name/)
  assert.match(await refusal(edit(BUILT_IN_WORKFLOW, ['lens="consistency"', 'label="consistency"'])), /node design_review_consistency: a note node needs lens="…"/)
  assert.match(await refusal(withLenses(BUILT_IN_WORKFLOW, 'design_review', ['fitness@Claude-Haiku'])), /node design_review_fitness: model="Claude-Haiku" must be a model family/)
  assert.equal((await scripted({ files: ejectedPipeline(withLenses(BUILT_IN_WORKFLOW, 'design_review', ['consistency@opus', 'fitness@haiku']), { components: [API] }) }, () => []).init()).ok, true)
})

test('a lens of an ejected workflow runs on the family its spec names, else on the lens rule of the configuration, and the refuter one tier above the strongest lens of its group', async () => {
  const workflow = withLenses(BUILT_IN_WORKFLOW, 'design_review', ['consistency', 'architecture-compliance@frontier', 'fitness@standard'])
  const host = scripted({ files: ejectedPipeline(workflow, { components: [API] }) }, (it) => [...nominal(it).slice(0, 2), agent()(it), ...nominal(it).slice(2)])
  host.agentRunner.review = lenses({
    consistency: [says('consistency', 'fail', [finding('F1', 'blocker', 'the ADR contradicts the context map')])],
    'architecture-compliance': [says('architecture-compliance', 'fail', [finding('F1', 'high', 'the domain imports the database driver', { location: 'src/Checkout.cs:40' })])],
    fitness: [says('fitness', 'fail', [finding('F1', 'high', 'no latency budget', { location: 'src/Checkout.cs:41' })])],
  })

  assert.equal((await host.start()).status, 'done')

  const [batch] = host.agentRunner.batches
  assert.deepEqual(batch.map(({ agent: id, model, label }) => [id, model, label.split(' · ')[2]]), [
    ['consistency-lens', 'reviewer', 'consistency'],
    ['architecture-compliance-lens', 'frontier', 'architecture-compliance'],
    ['fitness-lens', 'standard', 'fitness'],
  ])
  assert.ok(batch[2].prompt.startsWith(`## Skraft review lens: fitness (DESIGN)\n`) && batch[2].prompt.includes('\nlens: fitness\n'), batch[2].prompt)
  assert.deepEqual(host.events().filter((event) => event.type === 'review.lens' && event.step === 'design_review' && event.visit === 1).map(({ lens, agent: id }) => `${lens} ${id}`), [
    'consistency consistency-lens', 'architecture-compliance architecture-compliance-lens', 'fitness fitness-lens',
  ])
  const checks = host.agentRunner.reviewed().filter((dispatch) => dispatch.agent === 'finding-refuter')
  assert.deepEqual(checks.map(({ model, label }) => [label.split(' · ')[2], model]), [
    ['refute consistency F1', 'standard'],
    ['refute architecture-compliance F1', 'frontier'],
    ['refute fitness F1', 'frontier'],
  ])
  const phaseAgents = host.agentRunner.dispatches.map(({ model }) => model)
  assert.deepEqual([...new Set(phaseAgents)], ['researcher', 'planner', 'standard', 'implementer', 'economy'])
})

test('every attempt of a pass the review opened is told the review sent the work back', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), agent({ result: null })(it), agent()(it), ...nominal(it).slice(2)])
  host.agentRunner.review = lenses({ consistency: [blocker] })

  assert.equal((await host.start()).status, 'done')

  const second = host.agentRunner.dispatches.find((dispatch) => dispatch.label === `skraft ${SLUG} · design · pass 2 · attempt 2`)
  assert.ok(second.prompt.includes('- Pass: 2, after the review sent the work back'), second.prompt)
  assert.deepEqual(host.events().filter((event) => event.type === 'step.started' && event.step === 'design').map(({ visit, attempt, sentBy }) => [visit, attempt, sentBy ?? null]), [
    [1, 1, null], [2, 1, 'review'], [2, 2, 'review'],
  ])
})

test('a DELIVER pass the review opened is told which commit each finding takes: a fix holds its test and its code, a test committed apart or a fix with no test is refused, a strengthened test goes in a refactor', async () => {
  const integrity = says('test-integrity', 'fail', [finding('F1', 'blocker', 'the test asserts nothing', { gate: 'G7' })])
  const apart = ({ git }) => { git.commit('test(checkout): assert the card amount', ['tests/CheckoutTests.cs']); git.commit('fix(checkout): assert the card amount', ['src/Checkout.cs']) }
  const host = scripted({}, (it) => [...nominal(it).slice(0, 3), agent({ work: green() })(it), agent({ work: apart })(it)])
  host.agentRunner.review = lenses({ 'test-integrity': [integrity] })
  host.agentRunner.behaviours.push(() => ({ ok: false, unavailable: true, text: '', error: 'stop here' }))

  await host.start()

  const deliver = host.events().filter((event) => event.type === 'step.recorded' && event.step === 'deliver')
  assert.deepEqual(deliver.map(({ visit, attempt, outcome, code }) => [visit, attempt, outcome, code]), [[1, 1, 'done', null], [2, 1, 'failed', 'tdd']])
  const judged = host.events().find((event) => event.type === 'commits.checked' && event.step === 'deliver' && event.visit === 2)
  assert.deepEqual(judged.commits.map(({ subject, verdict }) => [subject, verdict]), [['test(checkout): assert the card amount', 'test-apart'], ['fix(checkout): assert the card amount', 'green-without-test']])
  assert.deepEqual(deliver[1].failures, [
    'commit root-4 "test(checkout): assert the card amount" commits a test on its own: after the story is delivered, each cycle is one feat or fix commit holding its test and the code that makes it pass, once green; squash it into that commit',
    'commit root-5 "fix(checkout): assert the card amount" holds no test: after the story is delivered, each cycle is one feat or fix commit holding its test and the code that makes it pass, once green',
  ])
  const reworked = host.agentRunner.dispatches.find((dispatch) => dispatch.label === `skraft ${SLUG} · deliver · pass 2 · attempt 1`).prompt
  const acceptance = host.events().find((event) => event.type === 'commits.checked' && event.step === 'distill').commits[0]
  assert.ok(reworked.includes(`- Acceptance tests DISTILL committed, which you never change (a wrong one, or one failing on a build or setup error: stop blocked, naming it):\n- ${acceptance.sha.slice(0, 7)} "${acceptance.subject}": `), reworked)
  assert.ok(!reworked.includes('- Groups, in the order you deliver them'), reworked)
  assert.ok(reworked.includes([
    '- This pass answers the review: a missing or wrong behaviour takes one `fix(<story>): …` commit holding its failing test and the code that makes it pass, once green;',
    '  a test that proves too little, a name, or any change the tests already pass with takes `refactor(<story>): …`.',
  ].join('\n')), reworked)
  const first = host.agentRunner.dispatches.find((dispatch) => dispatch.label === `skraft ${SLUG} · deliver · attempt 1`).prompt
  assert.ok(!first.includes('This pass answers the review'), first)

  const strengthened = scripted({}, (it) => [...nominal(it), agent({ work: ({ git }) => git.commit('refactor(checkout): assert the card amount', ['tests/CheckoutTests.cs']) })(it)])
  strengthened.agentRunner.review = lenses({ 'test-integrity': [integrity] })
  assert.equal((await strengthened.start()).status, 'done')
  assert.deepEqual(strengthened.events().filter((event) => event.type === 'step.recorded' && event.step === 'deliver').map(({ visit, outcome }) => [visit, outcome]), [[1, 'done'], [2, 'done']])

  const together = scripted({}, (it) => [...nominal(it), agent({ work: ({ git }) => git.commit('fix(checkout): assert the card amount', ['src/Checkout.cs', 'tests/CheckoutTests.cs']) })(it)])
  together.agentRunner.review = lenses({ 'test-integrity': [integrity] })
  assert.equal((await together.start()).status, 'done')
  assert.deepEqual(together.events().filter((event) => event.type === 'commits.checked' && event.step === 'deliver').at(-1).commits.map(({ kind, verdict }) => [kind, verdict]), [['green', 'ok']])

  const again = scripted({ answers: [{ answer: 'STOP' }] }, (it) => [...nominal(it), agent({ work: ({ git }) => git.commit('fix(checkout): assert the card amount', ['src/Checkout.cs']) })(it), agent()(it)])
  again.agentRunner.review = lenses({ 'test-integrity': [integrity] })
  assert.equal((await again.start()).code, 'repeated-failure')
  assert.deepEqual(again.events().filter((event) => event.type === 'step.recorded' && event.step === 'deliver').map(({ visit, attempt, outcome }) => [visit, attempt, outcome]), [[1, 1, 'done'], [2, 1, 'failed'], [2, 2, 'failed']])
})

test('a lens answer that sits in the journal before its pass started is not taken as that pass\'s answer', async () => {
  const reference = scripted({}, nominal)
  await reference.start()
  const fingerprint = reference.events().find((event) => event.type === 'review.lens' && event.step === 'design_review' && event.lens === 'consistency').fingerprint

  const host = scripted({}, (it) => [
    nominal(it)[0],
    async () => ({ ok: false, unavailable: true, text: '', error: 'the host went away' }),
    ...nominal(it).slice(1),
  ])
  assert.equal((await host.start()).code, 'agent-unavailable')
  const opened = await openJournal(host.deps, SLUG)
  await opened.journal.append('review.lens', { step: 'design_review', visit: 1, lens: 'consistency', agent: 'consistency-lens', fingerprint, verdict: 'pass', findings: [] })

  assert.equal((await host.run()).status, 'done')

  assert.ok(host.agentRunner.reviewed().some((dispatch) => dispatch.label === `skraft ${SLUG} · design_review · consistency · attempt 1`))
  assert.equal(host.events().filter((event) => event.type === 'review.lens' && event.step === 'design_review' && event.lens === 'consistency').length, 2)
})

test('a resumed review asks again a lens whose inputs changed since it answered in that pass', async () => {
  const host = scripted({ files: { 'docs/adr/decisions-index.md': indexFor(1), 'docs/adr/adr-001-card-payment.md': '---\nstatus: Proposed\ndecision: We will pay by card.\n---\n# ADR 001\n**Status:** Proposed\n' } }, nominal)
  host.agentRunner.review = lenses({ fitness: [{ ok: false, text: '', unavailable: true, error: 'fitness-lens is not installed' }] })
  assert.equal((await host.start()).code, 'agent-unavailable')
  await host.deps.workspace.write('docs/adr/adr-001-card-payment.md', '---\nstatus: Proposed\ndecision: We will pay by card.\n---\n# ADR 001\n**Status:** Proposed\nThe payment context owns refunds.\n')

  await host.run()

  assert.deepEqual(host.agentRunner.batches[1].map((dispatch) => dispatch.agent), ['consistency-lens', 'architecture-compliance-lens', 'fitness-lens'])
})

test('a lens reads the skills its descriptor lists before any other input, and so does the refuter of its findings; a skill whose content changes or a rule file that changes makes it read again, a skill moved with the plugin does not', async () => {
  const skill = '/plugin/skills/architecture-review-criteria/SKILL.md'
  const catalog = new InMemoryAgentCatalog({ skills: { 'consistency-lens': ['architecture-review-criteria'], 'architecture-compliance-lens': ['architecture-review-criteria'] }, skillFiles: { 'architecture-review-criteria': '# Criteria\n' } })
  const host = scripted({ catalog, files: { 'AGENTS.md': '# Rules\n' } }, (it) => [
    ...nominal(it).slice(0, 2),
    agent({ fill: false, work: () => {
      it.deps.workspace.write('AGENTS.md', '# Rules\nNo port vocabulary.\n')
    } })(it),
    ...nominal(it).slice(2),
  ])
  host.agentRunner.review = lenses({ consistency: [blocker] })

  await host.start()

  const first = host.agentRunner.reviewed().find((dispatch) => dispatch.label === `skraft ${SLUG} · design_review · consistency · attempt 1`).prompt.split('\n')
  assert.equal(first[3], '- Read these inputs and the files they name; search the repository for nothing else:')
  assert.equal(first.some((line) => line.startsWith('- Skill')), false)
  const check = host.agentRunner.reviewed().find((dispatch) => dispatch.agent === 'finding-refuter').prompt.split('\n')
  assert.equal(check[4], `- Skill (read it before any other input and judge with its criteria): ${skill}`)
  assert.equal(host.agentRunner.reviewed().find((dispatch) => dispatch.agent === 'fitness-lens').prompt.includes('- Skill'), false)
  assert.deepEqual(askedOn(host, 'design_review', 2), ['consistency-lens', 'architecture-compliance-lens', 'fitness-lens'])

  const learning = scripted({ catalog: new InMemoryAgentCatalog({ skillFiles: { 'skraft-quality-bar': '# Quality bar\n' } }) }, (it) => [
    ...nominal(it).slice(0, 2),
    agent({ fill: false, work: () => { it.deps.agentCatalog.skillsByAgent['fitness-lens'] = ['skraft-quality-bar'] } })(it),
    ...nominal(it).slice(2),
  ])
  learning.agentRunner.review = lenses({ consistency: [blocker] })
  await learning.start()
  assert.deepEqual(askedOn(learning, 'design_review', 2), ['consistency-lens', 'fitness-lens'])

  /** A run whose fitness lens reads one skill, `meanwhile` changing the catalog during the rework. @param {(catalog: InMemoryAgentCatalog) => void} meanwhile */
  const withSkill = async (meanwhile) => {
    const reading = scripted({ catalog: new InMemoryAgentCatalog({ skills: { 'fitness-lens': ['skraft-quality-bar'] }, skillFiles: { 'skraft-quality-bar': '# Quality bar\n' } }) }, (it) => [
      ...nominal(it).slice(0, 2),
      agent({ fill: false, work: () => meanwhile(it.deps.agentCatalog) })(it),
      ...nominal(it).slice(2),
    ])
    reading.agentRunner.review = lenses({ consistency: [blocker] })
    await reading.start()
    return reading
  }
  const edited = await withSkill((it) => { it.skillFiles['skraft-quality-bar'] = '# Quality bar\nName the latency budget.\n' })
  assert.deepEqual(askedOn(edited, 'design_review', 2), ['consistency-lens', 'fitness-lens'])
  const moved = await withSkill((it) => { it.skillRoot = '/home/dev/elsewhere/plugin/skills' })
  assert.deepEqual(askedOn(moved, 'design_review', 2), ['consistency-lens'])
})

test('a changed path that is no readable file, such as a nested repository, is reviewed by its name', async () => {
  const host = scripted({}, (it) => [
    ...nominal(it).slice(0, 3),
    agent({ work: ({ git }) => git.commit('feat(checkout): S1 Checkout pays by card with the vendored payments SDK', ['src/Checkout.cs', 'tests/CheckoutTests.cs', 'src/PaymentsSdk']) })(it),
  ])
  const read = host.deps.workspace.read.bind(host.deps.workspace)
  host.deps.workspace.read = async (path) => {
    if (path === 'src/PaymentsSdk') throw Object.assign(new Error('EISDIR: illegal operation on a directory, read'), { code: 'EISDIR' })
    return read(path)
  }

  assert.equal((await host.start()).status, 'done')
  assert.ok((await host.tracking.read(SLUG, 'reviews/deliver_review-1/changed-files.txt')).includes('src/PaymentsSdk\n'))
})

test('an answer in the usual YAML forms is read: comments, single quotes, blocks, a bare dash, an id given as a number, an empty suggestion; a long reason is cut, at most 20 places are kept', async () => {
  const host = scripted({}, (it) => [...nominal(it).slice(0, 2), agent()(it), ...nominal(it).slice(2)])
  const answer = [
    '# my verdict',
    'lens: consistency   # the lens',
    "verdict: 'fail'",
    'findings:',
    '  # the one that blocks',
    '  - id: 7',
    '    gate: G2',
    '    severity: high',
    '    description: |',
    "      The ADR's provider",
    '      is not named.',
    '    suggestion: ~',
    '    severityReason: >',
    '      billing reads',
    '      the provider',
    '    drift: Structural',
    '    occurrences:',
    "      - 'docs/adr/adr-001.md:3'",
    '      - "docs/a, b.md:4"   # a path with a comma',
    '      - docs/adr/adr-001.md:3',
    '    location:',
    '  -',
    '    gate: C1',
    '    severity: low',
    '    description: >',
    '      two names',
    '      for one context',
    '    suggestion: "name it \\"Payments\\"" # a note',
    '    severityReason: "a reader hesitates"',
    '    drift: label',
    '    occurrences: "docs/a.md:1; docs/b.md:2,docs/a.md:1"',
    '  - gate: C2',
    '    severity: low',
    '    description: "a long finding"',
    '    suggestion:',
    `    severityReason: "${'r'.repeat(301)}"`,
    '    drift: label',
    '    occurrences:',
    ...Array.from({ length: 21 }, (_, index) => `    - "docs/c.md:${index + 1}"`),
  ].join('\n')
  host.agentRunner.review = lenses({ consistency: [answer] })

  await host.start()

  const lensed = host.events().find((event) => event.type === 'review.lens' && event.lens === 'consistency')
  assert.deepEqual(lensed.findings, [
    { id: '7', gate: 'G2', severity: 'high', location: '', description: "The ADR's provider is not named.", suggestion: null, severityReason: 'billing reads the provider', drift: 'structural', occurrences: ['docs/adr/adr-001.md:3', 'docs/a, b.md:4'] },
    { id: 'F1', gate: 'C1', severity: 'low', location: '', description: 'two names for one context', suggestion: 'name it "Payments"', severityReason: 'a reader hesitates', drift: 'label', occurrences: ['docs/a.md:1', 'docs/b.md:2'] },
    // At most 20 places, a reason cut at 300 characters.
    { id: 'F2', gate: 'C2', severity: 'low', location: '', description: 'a long finding', suggestion: null, severityReason: `${'r'.repeat(299)}…`, drift: 'label', occurrences: Array.from({ length: 20 }, (_, index) => `docs/c.md:${index + 1}`) },
  ])
})

test('a key wrapped in quotes, backticks or parentheses, or written as a call, is read as that key; the lens is not asked again and the journal names the lines cleaned', async () => {
  const host = scripted({}, nominal)
  const answer = [
    '"lens": consistency',
    'verdict: fail',
    'findings:',
    "  - 'id': F1",
    '    gate: G2',
    '    severity: high',
    '    location: "docs/adr/adr-001.md:3"',
    '    description: "the provider is not named (see the ADR)"',
    '    severityReason"": "billing reads the provider"',
    '    `drift`: structural',
    '    "occurrences":',
    '      - "docs/adr/adr-001.md:3"',
    '  - id: F2',
    '    gate: G3',
    '    severity: low',
    '    location: "docs/a.md:1"',
    '    description: "two names"',
    '    severityReason( "a reader hesitates" )',
    '    (drift): label',
    '    occurrences: "docs/a.md:1"',
  ].join('\n')
  host.agentRunner.review = lenses({ consistency: [answer], refuter: [refutes('refuted'), refutes('refuted')] })

  assert.equal((await host.start()).status, 'done')

  assert.deepEqual(host.agentRunner.reviewed().filter((dispatch) => dispatch.agent === 'consistency-lens').map((dispatch) => dispatch.label), [`skraft ${SLUG} · design_review · consistency · attempt 1`])
  const [consistency, ...others] = host.events().filter((event) => event.type === 'review.lens' && event.step === 'design_review' && event.visit === 1).sort((a, b) => (a.lens === 'consistency' ? -1 : b.lens === 'consistency' ? 1 : 0))
  assert.deepEqual(consistency.findings, [
    { id: 'F1', gate: 'G2', severity: 'high', location: 'docs/adr/adr-001.md:3', description: 'the provider is not named (see the ADR)', suggestion: null, severityReason: 'billing reads the provider', drift: 'structural', occurrences: ['docs/adr/adr-001.md:3'] },
    { id: 'F2', gate: 'G3', severity: 'low', location: 'docs/a.md:1', description: 'two names', suggestion: null, severityReason: 'a reader hesitates', drift: 'label', occurrences: ['docs/a.md:1'] },
  ])
  assert.deepEqual(consistency.cleanedLines, [1, 4, 9, 10, 11, 18, 19])
  assert.deepEqual(others.map((event) => [event.lens, Object.hasOwn(event, 'cleanedLines')]), [['architecture-compliance', false], ['fitness', false]])

  const refuted = scripted({}, nominal)
  refuted.agentRunner.review = lenses({ consistency: [blocker], refuter: ['"verdict": refuted\nreason("the ADR names the provider at line 3")'] })

  assert.equal((await refuted.start()).status, 'done')
  assert.deepEqual(refuted.events().filter((event) => event.type === 'review.refuted').map(({ verdict, reason }) => [verdict, reason]), [['refuted', 'the ADR names the provider at line 3']])
})
