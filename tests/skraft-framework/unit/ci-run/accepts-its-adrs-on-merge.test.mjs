import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { section } from '../support/description.mjs'
import { architect, designHost, PUBLISHING } from '../design-run/support.mjs'
import { deliveredToReview, deliveryHost, lightDesigner, MAP } from '../delivery-run/support.mjs'
import { createCiConsent } from '../../../../plugins/skraft-framework/engine/application/config/ci-consent-usecase.mjs'

const NEW_ADR = 'docs/adr/adr-002-card-payments.md'
const PROPOSED = '<!-- markdownlint-disable-file -->\n---\nstatus: Proposed\nratified_by: null\ntitle: Card payments\ndecision: Charge cards through the payment gateway\n---\n\n# Card payments\n\n**Status:** Proposed\n'
const INDEX = 'docs/adr/decisions-index.md'
const INDEX_TEXT = '# Decisions\n\n| ADR | Status | Ratified by |\n| --- | --- | --- |\n| ADR-002 | Proposed | |\n'

/**
 * The design of story 42, started in the given mode, whose architect writes a Proposed ADR and
 * cites it; in CI, after the job's consent, as the workflow gives it before every run.
 * @param {object} request @param {object} [options]
 */
const designed = async (request, options = {}) => {
  const design = designHost({ ...PUBLISHING, ...options })
  if (request.mode === 'ci') assert.equal((await createCiConsent(design.deps).consent()).ok, true)
  const started = await design.start({ issue: 42, ...request })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect({ adrs: [NEW_ADR], also: { [NEW_ADR]: PROPOSED, [INDEX]: INDEX_TEXT } })(design.host))
  return { ...design, started, outcome: await design.run() }
}

const ratifications = (host) => host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'adr-ratification')

test('a design run started in CI asks no one to ratify the ADRs it wrote: each is accepted on its branch, to take effect when its pull request merges, which says so and is ready for review', async () => {
  const { host, started, outcome } = await designed({ mode: 'ci' })

  assert.deepEqual([started.status, outcome.status], ['ready', 'done'], outcome.reason)
  assert.equal(host.events()[0].mode, 'ci')
  assert.deepEqual(ratifications(host), [])
  assert.match(/** @type {string} */ (await host.workspace.read(NEW_ADR)), /^status: Accepted\nratified_by: "architecture PR merge"$/m)
  assert.match(/** @type {string} */ (await host.workspace.read(NEW_ADR)), /^\*\*Status:\*\* Accepted$/m)
  assert.match(/** @type {string} */ (await host.workspace.read(INDEX)), /^\| ADR-002 \| Accepted \| architecture PR merge \|$/m)
  assert.ok(host.git.engineCommits.some(({ message }) => message.split('\n')[0] === 'docs(adr): accept on PR merge ADR-002'))
  const [recorded] = host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'adr')
  assert.deepEqual([recorded.outcome, recorded.answer, recorded.subjects, recorded.reason], ['skipped', 'RATIFIED', [NEW_ADR], `accepted when the pull request merges: ${NEW_ADR}`])
  const [pullRequest] = host.codeHost.pullRequests
  assert.equal(section(pullRequest.body, 'Decisions applied'), `- ADR-002 Card payments (\`${NEW_ADR}\`), accepted only if this pull request merges`)
  // Its merge accepts the ADRs: a draft could not be merged.
  assert.equal(pullRequest.draft, false)
})

test('a design run a developer started still asks them to ratify, and names no mode', async () => {
  const { host, outcome } = await designed({})

  assert.equal(outcome.code, 'adr-ratification', outcome.reason)
  assert.equal('mode' in host.events()[0], false)
  assert.deepEqual(ratifications(host).map(({ subjects }) => subjects), [[NEW_ADR]])
  assert.match(/** @type {string} */ (await host.workspace.read(NEW_ADR)), /^status: Proposed$/m)
})

test('in CI a Proposed ADR the run did not write is no one\'s to accept on merge: a person is asked to ratify every Proposed ADR', async () => {
  const { host, outcome } = await designed({ mode: 'ci' }, { files: { ...PUBLISHING.files, 'docs/adr/adr-001-ledger.md': PROPOSED.replace('Card payments', 'Ledger') } })

  assert.equal(outcome.code, 'adr-ratification', outcome.reason)
  assert.deepEqual(ratifications(host).map(({ subjects }) => subjects), [['docs/adr/adr-001-ledger.md', NEW_ADR]])
  assert.match(/** @type {string} */ (await host.workspace.read(NEW_ADR)), /^status: Proposed$/m)
})

test('a run is started by a developer or in CI, and in no other mode', async () => {
  const refusal = { status: 'refused', slug: null, phase: null, code: 'invalid-mode', reason: 'Choose the mode interactive, or ci for a CI workflow.' }
  const design = designHost(PUBLISHING)
  const delivery = deliveryHost(PUBLISHING)

  assert.deepEqual([await design.start({ issue: 42, mode: 'batch' }), await delivery.start({ issue: 42, mode: 'CI' })], [refusal, refusal])
  for (const run of [design, delivery]) assert.deepEqual([run.host.events(), run.repository.branches], [[], []])
})

test('a delivery has the ADRs of its light design ratified by the person who approves it, or in CI accepted for the merge of its pull request, which says which', async () => {
  const answered = '\n- Answered (key `light_design_review-1`): APPROVED\n- Answered (key `scenario_review-1`): APPROVED'
  for (const [mode, approves, commit, decided, people] of [
    [undefined, 'ratifies them and goes on', 'docs(adr): ratify ADR-002', 'ratified in this run', ''],
    ['ci', 'has them accepted when the pull request merges and goes on', 'docs(adr): accept on PR merge ADR-002', 'accepted only if this pull request merges', answered],
  ]) {
    const citing = (header) => ({ ...header, adrs: [NEW_ADR], criteria: [{ id: 'AC-1', components: ['api'], adrs: [NEW_ADR] }] })
    const delivery = await deliveredToReview({ mode, base: { [MAP]: '# Context map\n' }, before: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED, [INDEX]: INDEX_TEXT } })] })
    const { host } = delivery
    const [review] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'light-design-review')
    assert.match(review.text, new RegExp(`APPROVED ${approves} to DISTILL;`), String(mode))

    assert.equal((await delivery.decide({ key: review.key, answer: 'APPROVED' })).ok, true)
    const outcome = await delivery.run()

    assert.equal(outcome.status, 'done', outcome.reason)
    assert.ok(host.git.engineCommits.some(({ message }) => message.split('\n')[0] === commit), String(mode))
    assert.match(/** @type {string} */ (await host.workspace.read(NEW_ADR)), /^status: Accepted$/m)
    assert.equal(section(host.codeHost.pullRequests[0].body, 'Decisions applied'), `- ADR-002 Card payments (\`${NEW_ADR}\`), ${decided}${people}`, String(mode))
  }
})

test('an acceptance Git refuses to commit asks a person to fix the machine; RETRY accepts the ADRs and the design goes on, its pull request telling no decision of it', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42, mode: 'ci' })
  // Git refuses the engine's commits once the run reaches the ratification node.
  const append = host.tracking.append.bind(host.tracking)
  host.tracking.append = async (/** @type {string} */ slug, /** @type {string} */ line) => {
    await append(slug, line)
    const { type, step } = JSON.parse(line)
    if (type === 'step.started' && step === 'adr') host.git.commitFails = 'git commit failed: index.lock exists'
  }
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [NEW_ADR], also: { [NEW_ADR]: PROPOSED, [INDEX]: INDEX_TEXT } })(host))

  const refused = await design.run()

  const question = host.events().findLast(({ type }) => type === 'question.asked')
  assert.deepEqual([refused.code, question.step, question.text.split('\n')[0]], ['environment', 'adr', 'adr cannot run on this machine: git commit failed: index.lock exists.'])
  assert.equal(host.git.engineCommits.some(({ message }) => message.startsWith('docs(adr)')), false)

  host.tracking.append = append
  host.git.commitFails = null
  assert.equal((await design.decide({ key: question.key, answer: 'RETRY' })).ok, true)
  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual([ratifications(host), host.git.engineCommits.filter(({ message }) => message.startsWith('docs(adr)')).map(({ message }) => message.split('\n')[0])], [[], ['docs(adr): accept on PR merge ADR-002']])
  // Fixing the machine is no decision of the design: the pull request lists none.
  assert.deepEqual(host.codeHost.pullRequests.at(-1).body.split('\n').filter((line) => line.startsWith('- Answered')), [])
})
