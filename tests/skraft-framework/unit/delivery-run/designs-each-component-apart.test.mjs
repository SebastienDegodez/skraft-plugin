import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPrecheck } from '../../../../plugins/skraft-framework/engine/application/pipeline/precheck-usecase.mjs'
import { createObserve } from '../../../../plugins/skraft-framework/engine/application/pipeline/observe-usecase.mjs'
import { currentText } from '../../../../plugins/skraft-framework/engine/drivers/claude-mod/run-view.mjs'
import { agent, finding, lenses, reviews, says } from '../support/pipeline-host.mjs'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { BRIEF, briefText, deliveryHost, headerOf, InMemoryArchitectureForge, InMemoryArchitectureRepository, merged, STORY } from './support.mjs'

const component = (name, root, stack, test) => ({ name, root, stack, mocking: { strategy: 'inprocess' }, paths: { src: ['src'], tests: ['tests'] }, commands: { test } })
const FRONT = component('front', 'front', 'react', 'npx vitest run')
const ORDERS = component('orders', 'services/orders', 'dotnet', 'dotnet test orders')
const BILLING = component('billing', 'services/billing', 'dotnet', 'dotnet test billing')
const SHOP = [FRONT, ORDERS, BILLING]
const PLANS = '/work/.copilot-tracking/skraft-plans/issue-42/details/2026-10-11'

/** A merged brief of story 42 whose criteria are covered by the components given, one criterion per list. @param {string[][]} criteria */
const sharedBy = (...criteria) => merged({ [BRIEF]: briefText(headerOf({ components: [...new Set(criteria.flat())], criteria: criteria.map((components, at) => ({ id: `AC-${at + 1}`, components, adrs: [] })) })) })

/** An acceptance designer that lists scenarios of a component from a number, and commits their tests red there. */
const designs = ({ name, root, stack }, from, titles, files = [`${root}/tests/Acceptance${from}.cs`]) => agent({
  from, plan: titles.map((title, at) => [title, name, at === 0 && stack !== 'react' ? '@walking-skeleton' : '@happy-path']),
  work: ({ git }) => { if (files.length > 0) git.commit(`test(issue-42): acceptance tests of ${name}`, files, 'Refs: #42') },
})
const orders = (files) => designs(ORDERS, 1, ['Customer places an order', 'Customer is refused an empty cart'], files)
const billing = (files) => designs(BILLING, 3, ['Customer is billed once'], files)
const front = (files) => designs(FRONT, 4, ['Customer sees the receipt'], files)
const delivers = agent({ work: ({ git }) => git.commit('feat(issue-42): S1–S4 the order', ['services/orders/src/Order.cs', 'services/billing/src/Bill.cs', 'front/src/Receipt.tsx'], 'Refs: #42') })

/** The delivery of story 42, its agents working in that order, run until it stops. @param {Array<(host: any) => Function>} agents @param {object} [options] */
const shop = async (agents, { base = sharedBy(['front', 'orders', 'billing'], ['orders']), components = SHOP, review, ...options } = {}) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' }, tracked: [] } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: base }), git, components, ...options })
  if (review) delivery.host.agentRunner.review = review
  await delivery.start({ issue: 42 })
  delivery.host.agentRunner.behaviours.push(...agents.map((behaviour) => behaviour(delivery.host, delivery.deps)))
  const observe = createObserve(delivery.deps)
  return { ...delivery, view: () => observe.view(), report: () => observe.report(), outcome: await delivery.run() }
}

const of = (host, type, step) => host.events().filter((event) => event.type === type && event.step === step)
/** Each dispatch of the acceptance designer: the component it is for, its visit and its attempt. */
const designed = (host) => of(host, 'step.started', 'distill').map(({ component: name, visit, attempt }) => [name, visit, attempt])
const prompts = (host, name) => host.agentRunner.dispatches.filter(({ agent: id }) => id === name).map(({ prompt }) => prompt)
const stopped = agent({ fill: false, work: () => {}, trace: false, result: { status: 'blocked', summary: 'stop here' } })

test('a story on three components starts three acceptance designers, one per component, each committing its own red, then one review of them all', async () => {
  const { host, outcome } = await shop([orders(), billing(), front(), delivers])

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designed(host), [['orders', 1, 1], ['billing', 2, 1], ['front', 3, 1]], 'the back ends first')
  assert.deepEqual(of(host, 'commits.checked', 'distill').map(({ commits }) => commits.map(({ subject, kind, verdict }) => [subject, kind, verdict])), [
    [['test(issue-42): acceptance tests of orders', 'red', 'ok']],
    [['test(issue-42): acceptance tests of billing', 'red', 'ok']],
    [['test(issue-42): acceptance tests of front', 'red', 'ok']],
  ])
  assert.deepEqual(of(host, 'step.recorded', 'distill').map(({ component: name, next }) => [name, next]), [['orders', 'distill'], ['billing', 'distill'], ['front', 'distill_review']])
  assert.deepEqual(reviews(host).filter(([step]) => step === 'distill_review' || step === 'scenario_review').map(([step, visit]) => [step, visit]), [['distill_review', 1], ['scenario_review', 1]])
  assert.ok(host.progress.lines.some((line) => line.startsWith('issue-42: acceptance-designer for billing, attempt 1')), host.progress.lines.join('\n'))
})

test('each acceptance designer is told its own component only: what it may write, its plan and its number', async () => {
  const { host } = await shop([orders(), billing(), front(), stopped])

  const [first, second, third] = prompts(host, 'acceptance-designer')
  assert.ok(first.includes('- Attempt: 1 of 3') && !/- Pass:/.test(second), 'a component\'s first pass is no second pass of the story')
  assert.ok(first.includes('- Component: orders, the only one you work in.'), first)
  assert.ok(first.includes('number them from S1'), first)
  assert.ok(second.includes(`- ${PLANS}/test-plan-issue-42-billing.md`) && !second.includes('test-plan-issue-42-orders.md'), second)
  assert.ok(second.includes('- services/billing/src') && !second.includes('services/orders') && !second.includes('front/src'), second)
  assert.ok(second.includes('number them from S3'), second)
  assert.ok(third.includes('- front: front (react)') && !third.includes('dotnet'), third)
  assert.ok(third.includes('git commit -s -m "test(issue-42): acceptance tests of front, S4–S<n>, n the last scenario of your test plan" -m "Refs: #42"'), third)
})

test('each back end gets its own walking skeleton, on its first scenario; a React front end beside them gets none', async () => {
  const { host } = await shop([orders(), billing(), front(), delivers])

  const [first, second, third] = prompts(host, 'acceptance-designer')
  for (const [brief, name, number] of [[first, 'orders', 'S1'], [second, 'billing', 'S3']]) {
    assert.ok(brief.includes(`${number} is the scenario the walking skeleton of ${name} walks, tagged \`@walking-skeleton\``), brief)
    assert.ok(brief.includes(`- Write the failing walking skeleton, a plain test with no Gherkin in the integration tests of ${name}: it enters by the real entry point,`), brief)
    assert.ok(brief.includes(`asserts the response's status, its shape and one value ${number} names`), brief)
    assert.ok(brief.includes(`every scenario once, ${number} in your first group.`), brief)
    assert.ok(brief.includes('every acceptance test and the walking skeleton fail, each on its assertion'), brief)
  }
  assert.ok(third.includes('A React front end has no walking skeleton here: write none, tag no scenario `@walking-skeleton` and declare no exemption.'), third)
  assert.ok(!third.includes('Write the failing walking skeleton') && third.includes('every acceptance test fails on its assertion'), third)
  assert.ok(prompts(host, 'software-engineer')[0].includes('- Every walking skeleton passes in that commit'), prompts(host, 'software-engineer')[0])
})

test('a back end exempt of a walking skeleton exempts no other: the next one still writes its own, and the person is told the story has one', async () => {
  const exempt = (/** @type {any} */ host) => async (/** @type {any} */ dispatch) => {
    const result = await designs(ORDERS, 1, ['Customer places an order'])(host)(dispatch)
    const path = 'issue-42/details/2026-10-11/test-plan-issue-42-orders.md'
    host.tracking.files.set(path, `${host.tracking.files.get(path).replace('@walking-skeleton', '@happy-path')}\nWalking skeleton exemption: library\n`)
    return result
  }
  const { host } = await shop([exempt, designs(BILLING, 2, ['Customer is billed once']), designs(FRONT, 3, ['Customer sees the receipt']), delivers])

  assert.ok(prompts(host, 'acceptance-designer')[1].includes('S2 is the scenario the walking skeleton of billing walks'))
  const [{ facts }] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'scenario-review')
  assert.equal(facts.exemption, null)
})

test('an acceptance designer that writes in another component is sent back, and the next component waits for it', async () => {
  const strays = agent({ plan: [['Customer places an order', 'orders', '@walking-skeleton']], work: ({ git }) => { git.change('front/tests/Receipt.test.tsx') } })
  const rewrites = (/** @type {any} */ host) => (/** @type {any} */ dispatch) => { host.git.revert('front/tests/Receipt.test.tsx'); return orders()(host)(dispatch) }
  const { host } = await shop([strays, rewrites, stopped])

  assert.deepEqual(designed(host), [['orders', 1, 1], ['orders', 1, 2], ['billing', 2, 1]])
  assert.ok(of(host, 'step.recorded', 'distill')[0].failures.includes('out of write scope: front/tests/Receipt.test.tsx'), JSON.stringify(of(host, 'step.recorded', 'distill')[0].failures))
})

test('a pre-check during its attempt holds an acceptance designer to its component', async () => {
  /** @type {any} */
  let found
  const checks = (/** @type {any} */ host, /** @type {any} */ deps) => async () => { host.git.change('front/tests/Receipt.test.tsx'); found = await createPrecheck(deps).precheck(); return stopped(host)() }
  await shop([checks])

  assert.ok(found.failures.some(({ line }) => line === 'out of write scope: front/tests/Receipt.test.tsx'), JSON.stringify(found))
})

test('a test plan that takes the numbers of another component, or lists them out of order, is sent back', async () => {
  const rewritten = (/** @type {any} */ host) => (/** @type {any} */ dispatch) => { host.tracking.files.delete('issue-42/details/2026-10-11/test-plan-issue-42-billing.md'); return billing([])(host)(dispatch) }
  const { host } = await shop([orders(), designs(BILLING, 2, ['Customer is billed once']), rewritten, stopped])

  assert.deepEqual(of(host, 'step.recorded', 'distill')[1].failures, ['details/2026-10-11/test-plan-issue-42-billing.md: S2 is a scenario of another component; number yours from S3'])
  assert.deepEqual(designed(host).slice(1), [['billing', 2, 1], ['billing', 2, 2], ['front', 3, 1]])
})

test('the person reads every scenario, every group and every red of the story once', async () => {
  const { host } = await shop([orders(), billing(), front(), delivers])

  const [{ text, facts }] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'scenario-review')
  assert.match(text, /^Read the 4 scenarios of the story .*S1 "Customer places an order" \(orders; @walking-skeleton\); S2 .*S3 "Customer is billed once" \(billing; .*S4 "Customer sees the receipt" \(front;/)
  assert.ok(text.includes('1. S1; 2. S2; 3. S3; 4. S4.'), text)
  assert.ok(text.includes('commit root-1 "test(issue-42): acceptance tests of orders": services/orders/tests/Acceptance1.cs; commit root-2 "test(issue-42): acceptance tests of billing": services/billing/tests/Acceptance3.cs; commit root-3 "test(issue-42): acceptance tests of front": front/tests/Acceptance4.cs.'), text)
  assert.ok([1, 2, 3].every((visit) => text.includes(`logs/runs/distill-${visit}-1/1.log`)), text)
  assert.deepEqual(facts.reds.map(({ files }) => files), [['services/orders/tests/Acceptance1.cs'], ['services/billing/tests/Acceptance3.cs'], ['front/tests/Acceptance4.cs']])
  assert.equal(facts.logs.length, 3)
})

test('the engineer gets the test plan and the red of every component, and delivers every group', async () => {
  const { host, outcome } = await shop([orders(), billing(), front(), delivers])

  const [prompt] = prompts(host, 'software-engineer')
  assert.ok(['orders', 'billing', 'front'].every((name) => prompt.includes(`- ${PLANS}/test-plan-issue-42-${name}.md`)), prompt)
  assert.ok(['1 of 4 — S1', '2 of 4 — S2', '3 of 4 — S3', '4 of 4 — S4'].every((group) => prompt.includes(group)), prompt)
  assert.ok(['orders/tests/Acceptance1.cs', 'billing/tests/Acceptance3.cs', 'front/tests/Acceptance4.cs'].every((file) => prompt.includes(file)), prompt)
  assert.ok(prompt.includes('dotnet test orders && dotnet test billing && npx vitest run && git add'), prompt)
  assert.deepEqual(of(host, 'step.recorded', 'deliver').map(({ green }) => green), [{ group: 4 }])
  assert.equal(outcome.status, 'done')
})

test('a finding in one component sends back its acceptance designer alone, and keeps the scenarios of the others', async () => {
  const review = lenses({ coverage: [says('coverage', 'fail', [finding('F1', 'blocker', 'the amount is never asserted', { location: 'services/billing/tests/Acceptance3.cs:12' })])] })
  const again = designs(BILLING, 3, ['Customer is billed once'], ['services/billing/tests/Acceptance3.cs'])
  const { host, outcome } = await shop([orders(), billing(), front(), again, delivers], { review })

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designed(host), [['orders', 1, 1], ['billing', 2, 1], ['front', 3, 1], ['billing', 4, 1]])
  const sent = prompts(host, 'acceptance-designer').at(-1)
  assert.ok(sent.includes('- Pass: 2, after the review sent the work back') && sent.includes('the amount is never asserted'), sent)
  assert.ok(sent.includes('keep the numbers of your scenarios'), sent)
  const [{ facts }] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'scenario-review')
  assert.deepEqual(facts.scenarios.map(({ index, component: name }) => [index, name]), [[1, 'orders'], [2, 'orders'], [3, 'billing'], [4, 'front']])
  assert.deepEqual(facts.reds.map(({ sha }) => sha), ['root-1', 'root-4', 'root-3'])
})

test('a finding no component holds goes to every acceptance designer; one with nothing to change commits nothing', async () => {
  const review = lenses({ coverage: [says('coverage', 'fail', [finding('F1', 'blocker', 'the contract names another field', { location: 'docs/contracts/orders/openapi.yaml:12' })])] })
  const { host, outcome } = await shop([orders(), billing(), front(), orders([]), billing(), front([]), delivers], { review })

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designed(host).slice(3), [['orders', 4, 1], ['billing', 5, 1], ['front', 6, 1]])
  assert.ok(prompts(host, 'acceptance-designer').slice(3).every((prompt) => prompt.includes('the contract names another field')))
})

test('the reports count one pass for three components, and name the one at work', async () => {
  const { host, report, outcome } = await shop([orders(), billing(), front(), delivers])

  assert.equal(outcome.status, 'done')
  const step = (await report()).steps.find(({ step: id }) => id === 'distill')
  assert.deepEqual([step.visits, step.attempts, step.retries], [1, 3, 0])
  assert.match(host.tracking.files.get('issue-42/WORKFLOW.md'), /acceptance-designer.*: done(?!, pass)/)
  const qa = host.tracking.files.get('issue-42/qa-report.md')
  assert.ok(['orders', 'billing', 'front'].every((name) => qa.includes(`test-plan-issue-42-${name}.md), written in DISTILL.`)), qa)

  const halfway = await shop([orders(), () => () => ({ ok: false, unavailable: true, text: '' })])
  const { current } = await halfway.view()
  assert.deepEqual([current.agent, current.component, current.visit], ['acceptance-designer', 'billing', 1])
  assert.equal(currentText(current), 'agent: acceptance-designer (distill, billing, attempt 1)')
})

test('a person who sends the scenarios back sends every component back, with the corrections', async () => {
  const { host, outcome } = await shop([orders(), billing(), front(), orders([]), billing([]), front(), delivers], { scenarioReviews: [{ answer: 'REVISE', reason: 'say what the receipt shows' }, { answer: 'APPROVED' }] })

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designed(host).slice(3), [['orders', 4, 1], ['billing', 5, 1], ['front', 6, 1]])
  assert.ok(prompts(host, 'acceptance-designer').slice(3).every((prompt) => prompt.includes('say what the receipt shows')))
})

test('an instruction to a blocked acceptance designer runs its component again, then the components left', async () => {
  const { host, outcome } = await shop([orders(), stopped, billing(), front(), delivers], { answers: [{ answer: 'bill in euros' }] })

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designed(host), [['orders', 1, 1], ['billing', 2, 1], ['billing', 3, 1], ['front', 4, 1]])
  const [, , reopened, last] = prompts(host, 'acceptance-designer')
  assert.ok(reopened.includes('bill in euros') && !last.includes('bill in euros'), last)
})

test('a run stopped in the middle of a component resumes that component', async () => {
  const unavailable = () => () => ({ ok: false, unavailable: true, text: '' })
  const { host, run, outcome } = await shop([orders(), unavailable])
  assert.equal(outcome.code, 'agent-unavailable')

  host.agentRunner.behaviours.push(billing()(host), front()(host), delivers(host))
  assert.equal((await run()).status, 'done')
  assert.deepEqual(designed(host), [['orders', 1, 1], ['billing', 2, 1], ['front', 3, 1]])
})

test('a component no criterion names gets no acceptance designer; a story on one component keeps one for the whole story', async () => {
  const two = await shop([orders(), designs(FRONT, 3, ['Customer sees the receipt']), stopped], { base: sharedBy(['front', 'orders']) })
  assert.deepEqual(designed(two.host), [['orders', 1, 1], ['front', 2, 1]])

  const byRoot = await shop([orders(), stopped], { base: sharedBy(['front', 'services/orders']) })
  assert.deepEqual(designed(byRoot.host), [['orders', 1, 1], ['front', 2, 1]], 'a brief names a component by its name or its root')

  const one = await shop([orders(), stopped], { base: sharedBy(['orders']) })
  assert.deepEqual(designed(one.host), [[undefined, 1, 1]])
  assert.deepEqual(of(one.host, 'step.started', 'distill')[0].outputs, ['details/2026-10-11/test-plan-issue-42.md'])
})

test('a component the configuration dropped since the run bound its brief stops the run', async () => {
  const { host, run } = await shop([orders(), () => () => ({ ok: false, unavailable: true, text: '' })])
  const config = JSON.parse(host.workspace.files.get('skraft-config.json'))
  host.workspace.files.set('skraft-config.json', JSON.stringify({ ...config, components: [FRONT, ORDERS] }))

  const outcome = await run()

  assert.deepEqual([outcome.status, outcome.code], ['blocked', 'component-gone'])
  assert.match(outcome.reason, /billing/)
})
