import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { BUILT_IN_DELIVERY } from '../support/in-memory-host.mjs'
import { bound, CONTEXT, contextOf, delivered, dispatched, headerOf, ISSUE_FILE, LIGHT_BRIEF, LIGHT_PLAN, lightDesigner, MAP, merged, readFirst, settled, story, waitQuestion } from './support.mjs'

/** The base branch holds no brief of the story: only its context map. */
const NO_BRIEF = { [MAP]: '# Context map\n' }
const NEW_ADR = 'docs/adr/adr-002-card-payments.md'
const PROPOSED = '---\nstatus: Proposed\nratified_by: null\ndecision: Charge cards through the payment gateway\n---\n\n# Card payments\n\n**Status:** Proposed\n'
const NOTHING_TO_READ = 'The light design wrote no ADR, assumed nothing and stays a light design.'
const OPTIONS = ['APPROVED', 'REVISE', 'DESIGN', 'STOP']

/** Where the run keeps what it binds of a file. @param {string} path */
const snapshot = (path) => `architecture/${path}`

/** What a person reads of a light design. @param {string} wrote @param {string[]} [more] @param {boolean} [adrs] whether it wrote ADRs */
const reviewOf = (wrote, more = [], adrs = false) => [`The light design of #42 wrote ${wrote}.`, ...more,
  `APPROVED ${adrs ? 'ratifies them and goes on' : 'goes on'} to DISTILL; REVISE sends the light design back with your corrections; DESIGN pauses the delivery until a design run merges a brief for the story (skraft design --issue 42); STOP ends the delivery.`].join(' ')

/** A brief whose header cites the new ADR. @param {any} header */
const citing = (header) => ({ ...header, adrs: [NEW_ADR], criteria: [{ id: 'AC-1', components: ['api'], adrs: [NEW_ADR] }] })

/** The questions of the light design review. @param {any} host */
const reviews = (host) => host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'light-design-review')

/** A person answers the last question the delivery asked, and the delivery runs on. @param {any} delivery @param {string} answer @param {string} [reason] */
const answered = async (delivery, answer, reason) => {
  const question = delivery.host.events().findLast(({ type }) => type === 'question.asked')
  assert.equal((await delivery.decide({ key: question.key, answer, ...(reason === undefined ? {} : { reason }) })).ok, true)
  return delivery.run()
}

/** What the engine recorded of the first attempt of the light design. @param {any} host */
const firstAttempt = (host) => host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'light_design').map(({ code, failures }) => [code, failures])[0]

test('a delivery with no brief merged has a light designer write one under the plan the engine gives it, bound when a person has nothing to read of it', async () => {
  const delivery = await delivered(NO_BRIEF, { agents: [lightDesigner()] })
  const { host, outcome } = delivery

  assert.deepEqual(dispatched(host), ['light-designer', 'acceptance-designer'], outcome.reason)
  assert.deepEqual(JSON.parse(await host.tracking.read('issue-42', LIGHT_PLAN)), {
    issue: 42, forge: 'github', repository: 'shop/checkout', bodySha256: headerOf().bodySha256, brief: LIGHT_BRIEF, components: [{ name: 'api', root: '.', stack: 'dotnet' }],
  })
  assert.deepEqual(readFirst(host.agentRunner.dispatches[0].prompt), [ISSUE_FILE, CONTEXT, LIGHT_PLAN])
  assert.deepEqual(settled(host, 'light_design_review'), [['skipped', 'APPROVED', NOTHING_TO_READ, 'distill']])
  assert.deepEqual(host.git.engineCommits.map(({ paths, message }) => [paths, message]), [
    [['docs/architecture/runs/issue-42/.gitkeep'], 'chore: create the folders light-designer writes in\n\nRefs: #42'], [[LIGHT_BRIEF], 'docs(issue-42): light_design issue-42\n\nRefs: #42'],
  ])
  assert.deepEqual(await contextOf(delivery), { version: 1, mode: 'light', sha: null, brief: LIGHT_BRIEF, documents: [LIGHT_BRIEF, MAP].map((source) => ({ source, snapshot: snapshot(source) })) })
  assert.equal(await host.tracking.read('issue-42', snapshot(LIGHT_BRIEF)), await host.workspace.read(LIGHT_BRIEF))
  assert.deepEqual(readFirst(host.agentRunner.dispatches[1].prompt), [ISSUE_FILE, CONTEXT, LIGHT_PLAN, snapshot(LIGHT_BRIEF), snapshot(MAP)])
  // A light design that wrote no ADR has no ADR number to compare with the open design branches.
  assert.deepEqual(delivery.repository.compared, [])
})

test('a story whose title holds no letter nor digit has its light brief named after the word story', async () => {
  const { host } = await delivered(NO_BRIEF, { issue: story(42, { title: '✓ — ?' }) })

  assert.equal(JSON.parse(await host.tracking.read('issue-42', LIGHT_PLAN)).brief, 'docs/architecture/runs/issue-42/42-story.md')
})

test('a light brief the delivery cannot rely on sends the light designer back, saying why', async () => {
  const EARLIER = 'docs/adr/adr-001-proposed-earlier.md'
  const cases = /** @type {Array<[any, object, string[]]>} */ ([
    [agent(), {}, [`${LIGHT_BRIEF}: write the light brief at this path.`]],
    [lightDesigner({ header: (header) => ({ ...header, version: 3 }) }), {}, [`${LIGHT_BRIEF}: the brief is unreadable: invalid version, which must be 1, or 2 with a SHA-256 pin of every document.`]],
    [lightDesigner({ header: (header) => ({ ...header, issue: 43 }) }), {}, [`${LIGHT_BRIEF}: the brief header does not match the engine's identity; copy exactly issue=42 from ${LIGHT_PLAN}.`]],
    [lightDesigner({ header: (header) => ({ ...header, bodySha256: 'a'.repeat(64) }) }), {}, [`${LIGHT_BRIEF}: the brief header does not match the engine's identity; copy exactly bodySha256=${JSON.stringify(headerOf().bodySha256)} from ${LIGHT_PLAN}.`]],
    [lightDesigner({ header: (header) => ({ ...header, components: ['api', 'web'] }) }), {}, [`${LIGHT_BRIEF}: it cites component web, which no component of skraft-config.json names; cite one of api.`]],
    [lightDesigner({ header: (header) => ({ ...header, documents: [MAP, 'docs/architecture/contexts/pay/tactical-design.md'] }) }), {}, [`${LIGHT_BRIEF}: it cites docs/architecture/contexts/pay/tactical-design.md, which the working copy does not hold.`]],
    [lightDesigner({ header: (header) => ({ ...header, documents: [MAP, 'docs/contracts/openapi.yaml'] }) }), { files: { 'docs/contracts/openapi.yaml': 'openapi: 3.1.0\n', 'AGENTS.md': 'Contracts: api/contracts/\n' } }, [`${LIGHT_BRIEF}: it cites docs/contracts/openapi.yaml, a contract out of api/contracts/, where the contracts live.`]],
    [lightDesigner({ header: (header) => ({ ...header, documents: [MAP, 'src/openapi.yaml'] }) }), { files: { 'src/openapi.yaml': 'openapi: 3.1.0\n' } }, [`${LIGHT_BRIEF}: it cites src/openapi.yaml, a contract out of docs/contracts/, where the contracts live.`]],
    [lightDesigner({ header: (header) => ({ ...header, adrs: [EARLIER] }) }), { files: { [EARLIER]: PROPOSED } }, [`${LIGHT_BRIEF}: it cites ${EARLIER}, which is neither Accepted nor a Proposed ADR this light design wrote.`]],
    [lightDesigner({ files: { [NEW_ADR]: PROPOSED } }), {}, [`${NEW_ADR}: cite it in the brief's adrs and in each criterion that relies on it, or delete it.`]],
    [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } }), { others: [{ branch: 'design/epic-7', paths: ['docs/adr/adr-002-refunds.md', 'docs/adr/adr-003-wallets.md'] }] },
      [`${NEW_ADR}: the open design branch design/epic-7 numbers another ADR 002; number yours after the highest ADR of that branch too.`]],
    [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } }), { others: [{ branch: 'design/epic-8', paths: [NEW_ADR] }] },
      [`${NEW_ADR}: the open design branch design/epic-8 numbers another ADR 002; number yours after the highest ADR of that branch too.`]],
    [lightDesigner({ files: { 'docs/architecture/runs/issue-42/notes.md': '# Notes\n', 'docs/architecture/runs/issue-42/42-card-checkout-v2.md': '# Again\n' } }), {}, [
      `docs/architecture/runs/issue-42/42-card-checkout-v2.md: a light design writes its brief at ${LIGHT_BRIEF} and nothing else under docs/architecture/; remove it.`,
      `docs/architecture/runs/issue-42/notes.md: a light design writes its brief at ${LIGHT_BRIEF} and nothing else under docs/architecture/; remove it.`,
    ]],
    // What the gate lets through: an ADR a person accepted earlier, and new ADRs beside open design branches Git cannot list.
    [lightDesigner({ header: (header) => ({ ...header, adrs: [EARLIER], criteria: [{ id: 'AC-1', components: ['api'], adrs: [EARLIER] }] }) }), { files: { [EARLIER]: PROPOSED.replaceAll('Proposed', 'Accepted') } }, []],
    [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } }), { others: { code: 'architecture-repository-unavailable', reason: 'The open design branches of origin could not be listed.' } }, []],
  ])
  for (const [designer, options, failures] of cases) {
    const { host } = await delivered(NO_BRIEF, { agents: [designer], ...options })

    assert.deepEqual(firstAttempt(host), [failures.length === 0 ? null : 'light-brief', failures])
  }
})

test('a light design that wrote an ADR is read by a person: APPROVED ratifies it, binds the brief and goes on to DISTILL', async () => {
  const delivery = await delivered(NO_BRIEF, { agents: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })] })
  const { host, outcome } = delivery

  const [question] = reviews(host)
  const text = reviewOf(`${LIGHT_BRIEF} and one ADR that DISTILL and DELIVER will rely on: ${NEW_ADR}: Charge cards through the payment gateway`, [], true)
  assert.deepEqual([question.step, question.text, question.options], ['light_design_review', text, OPTIONS])
  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['waiting', 'light-design-review', `${text} Answer with skraft decide ${question.key} APPROVED|REVISE|DESIGN|STOP (a refusal with its reason).`])
  assert.deepEqual([bound(host).length, dispatched(host)], [1, ['light-designer']])
  assert.deepEqual(delivery.repository.compared, [{ own: 'feat/checkout', base: 'main' }])

  await answered(delivery, 'APPROVED')

  assert.match(/** @type {string} */ (await host.workspace.read(NEW_ADR)), /^status: Accepted$/m)
  assert.deepEqual(host.git.engineCommits.map(({ message }) => message.split('\n')[0]), ['chore: create the folders light-designer writes in', 'docs(issue-42): light_design issue-42', 'docs(adr): ratify ADR-002'])
  assert.deepEqual((await contextOf(delivery)).documents.map(({ source }) => source), [LIGHT_BRIEF, MAP, NEW_ADR])
  assert.match(/** @type {string} */ (await host.tracking.read('issue-42', snapshot(NEW_ADR))), /^status: Accepted$/m)
  assert.deepEqual(dispatched(host), ['light-designer', 'acceptance-designer'])
})

test('the ADRs a light design wrote are compared with the open design branches of the configured base branch', async () => {
  const { repository } = await delivered(NO_BRIEF, { agents: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })], config: { baseBranch: 'develop' } })

  assert.deepEqual(repository.compared, [{ own: 'feat/checkout', base: 'develop' }])
})

test('a ratification Git refuses to commit asks a person to fix the machine; RETRY ratifies and binds the light brief', async () => {
  const delivery = await delivered(NO_BRIEF, { agents: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })] })
  const { host } = delivery
  host.git.commitFails = 'git commit failed: index.lock exists'

  const refused = await answered(delivery, 'APPROVED')

  const question = host.events().findLast(({ type }) => type === 'question.asked')
  assert.deepEqual([refused.code, question.step, question.text.split('\n')[0]], ['environment', 'light_design_review', 'light_design_review cannot run on this machine: git commit failed: index.lock exists.'])
  assert.deepEqual([bound(host).length, dispatched(host)], [1, ['light-designer']])

  host.git.commitFails = null
  await answered(delivery, 'RETRY')

  assert.deepEqual([host.git.engineCommits.at(-1).message.split('\n')[0], (await contextOf(delivery)).mode, dispatched(host)], ['docs(adr): ratify ADR-002', 'light', ['light-designer', 'acceptance-designer']])
})

test('what a light design assumed is shown to a person, whose REVISE sends it back with their corrections', async () => {
  const assumed = '\n## Assumptions\n\n- A refused card is not charged again\n- The receipt is e-mailed\n'
  const delivery = await delivered(NO_BRIEF, { agents: [lightDesigner({ design: assumed }), lightDesigner({ design: '\n## Assumptions\n\nNone.\n' })] })
  const { host } = delivery

  assert.deepEqual(reviews(host).map(({ text }) => text), [reviewOf(LIGHT_BRIEF, ['Where the story leaves a choice open, it assumed: (1) A refused card is not charged again; (2) The receipt is e-mailed REVISE with your answer when one is wrong.'])])

  // As many whole assumptions as a person reads at once, then how many more the brief holds.
  const many = Array.from({ length: 20 }, (_, index) => `- Assumption ${index + 1}: ${'x'.repeat(100)}\n`).join('')
  const crowded = await delivered(NO_BRIEF, { agents: [lightDesigner({ design: `\n## Assumptions\n\n${many}` })] })

  assert.match(reviews(crowded.host)[0].text, /it assumed: \(1\) Assumption 1: x{100}; .*; \(12\) Assumption 12: x{100}; and 8 more in the brief REVISE/)
  // Each item counts with the two characters that join it to the next; the first is shown whatever its length; a paragraph is one assumption.
  const fits = /** @type {Array<[string, string[]]>} */ ([
    [Array.from({ length: 10 }, (_, index) => `- ${'y'.repeat(index < 9 ? 145 : 144)}\n`).join(''), [...Array.from({ length: 9 }, (_, index) => `(${index + 1}) ${'y'.repeat(145)}`), 'and 1 more in the brief']],
    [`- ${'z'.repeat(744)}\n- ${'z'.repeat(744)}\n`, [`(1) ${'z'.repeat(744)}`, `(2) ${'z'.repeat(744)}`]],
    [`- ${'w'.repeat(1600)}\n- w\n`, [`(1) ${'w'.repeat(1600)}`, 'and 1 more in the brief']],
    ['Cards are charged in euros.\n', ['(1) Cards are charged in euros.']],
  ])
  for (const [items, shown] of fits) {
    const fitted = await delivered(NO_BRIEF, { agents: [lightDesigner({ design: `\n## Assumptions\n\n${items}` })] })

    assert.deepEqual(/it assumed: (.*) REVISE with your answer/.exec(reviews(fitted.host)[0].text)?.[1].split('; '), shown)
  }

  await answered(delivery, 'REVISE', 'Charge a refused card once more.')

  assert.deepEqual(settled(host, 'light_design_review').map(([outcome, answer, , next]) => [outcome, answer, next]), [['answered', 'REVISE', 'light_design'], ['skipped', 'APPROVED', 'distill']])
  assert.ok(host.agentRunner.dispatches[1].prompt.includes('A person read the light design and asks for these corrections: Charge a refused card once more.'))
  assert.deepEqual(dispatched(host), ['light-designer', 'light-designer', 'acceptance-designer'])
})

test('a light design that goes beyond one advises a design: DESIGN has the delivery wait for it, and STOP ends the delivery', async () => {
  const criteria = Array.from({ length: 9 }, (_, index) => ({ id: `AC-${index + 1}`, components: ['api'], adrs: [] }))
  const wide = lightDesigner({ header: (header) => ({ ...header, criteria }), design: '\n## Context\n\n- Checkout\n- Payments (new)\n' })
  const delivery = await delivered(NO_BRIEF, { agents: [wide] })
  const { host } = delivery

  assert.deepEqual(reviews(host).map(({ text }) => text), [reviewOf(LIGHT_BRIEF, ['It goes beyond a light design: the brief names a bounded context the context map does not hold; the story has 9 acceptance criteria, more than 8; DESIGN is advised.'])])

  const waiting = await answered(delivery, 'DESIGN')

  assert.deepEqual([waiting.code, host.events().findLast(({ type }) => type === 'question.asked').text], ['architecture-wait', waitQuestion('A person asked for a design of the story before its delivery.')])

  const stopped = await answered(delivery, 'STOP')

  assert.deepEqual([stopped.status, bound(host).length, dispatched(host)], ['blocked', 1, ['light-designer']])
})

test('a delivery that waits for the design a person asked at its light design binds the brief merged since, and drops its light brief and the ADRs no one ratified from its branch', async () => {
  const delivery = await delivered(NO_BRIEF, { agents: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })] })
  const { host, repository } = delivery
  assert.equal((await answered(delivery, 'DESIGN')).code, 'architecture-wait')

  // No design is merged yet: the delivery's own light brief is no design waiting to merge.
  const still = await answered(delivery, 'RESUME')

  assert.equal(still.code, 'architecture-wait')
  assert.deepEqual(settled(host, 'architecture_mode').at(-1).slice(1, 3), ['WAIT', 'No architecture brief is merged for this story.'])

  repository.merged = merged()
  await answered(delivery, 'RESUME')

  const dropped = host.git.engineCommits.find(({ message }) => message.startsWith('docs(issue-42): drop the light design'))
  assert.deepEqual([dropped?.message, dropped?.paths], ['docs(issue-42): drop the light design the merged brief replaces\n\nRefs: #42', [LIGHT_BRIEF, NEW_ADR]])
  assert.deepEqual(settled(host, 'architecture_mode').at(-1).slice(1), ['BRIEF', 'The engine bound the architecture brief merged for this story.', 'distill'])
  assert.equal((await contextOf(delivery)).mode, 'merged')
  assert.deepEqual(dispatched(host), ['light-designer', 'acceptance-designer'])
})

test('each thing that takes a light design beyond one is named to the person who reads it', async () => {
  const adr = (/** @type {number} */ number, /** @type {string} */ links = '') => [`docs/adr/adr-00${number}-choice-${number}.md`, PROPOSED.replace('# Card payments\n', `# Choice ${number}\n${links}`)]
  const written = [adr(2, '\n**Supersedes:** ADR-001 — the gateway changed\n**Amends:** ADR-001\n'), adr(3, '\n**Amends:** ADR-001\n'), adr(4)]
  const paths = written.map(([path]) => path)
  const four = ['api', 'web', 'worker', 'mobile']
  const cases = /** @type {Array<[any, object, string, string[]?]>} */ ([
    [lightDesigner({ design: '\n## Context\n\n- Checkout\n* Payments\n- Shipping\n\n## Use cases\n\n' + Array.from({ length: 7 }, (_, index) => `- Use case ${index + 1}\n`).join('') }), {},
      'it touches 3 bounded contexts, more than 2; it adds or changes 7 use cases, more than 6'],
    // A component is cited by its name or its root.
    [lightDesigner({ header: (header) => ({ ...header, components: ['services/api', ...four.slice(1)], criteria: [{ id: 'AC-1', components: four.slice(1), adrs: [] }] }) }),
      { components: four.map((name) => ({ name, root: `services/${name}`, stack: 'dotnet' })) },
      'it changes 4 components, more than 3'],
    [lightDesigner({ header: (header) => ({ ...header, adrs: paths, criteria: [{ id: 'AC-1', components: ['api'], adrs: paths }] }), files: Object.fromEntries(written) }), {},
      `${paths[0]} replaces or amends ADR-001, a decision already taken; ${paths[1]} replaces or amends ADR-001, a decision already taken; it wrote 3 ADRs, more than 2`,
      [`The light design of #42 wrote ${LIGHT_BRIEF} and 3 ADRs that DISTILL and DELIVER will rely on: ${paths[0]}: Charge cards through the payment gateway; ${paths[1]}: Charge cards through the payment gateway; ${paths[2]}: Charge cards through the payment gateway.`,
        'docs(adr): ratify ADR-002, ADR-003, ADR-004']],
  ])
  for (const [designer, options, reasons, [wrote, ratified] = [`The light design of #42 wrote ${LIGHT_BRIEF}.`]] of cases) {
    const delivery = await delivered(NO_BRIEF, { agents: [designer], ...options })
    const [{ text }] = reviews(delivery.host)

    assert.deepEqual([text.startsWith(`${wrote} It goes beyond a light design: `), /It goes beyond a light design: (.*); DESIGN is advised\./.exec(text)?.[1]], [true, reasons])

    // A person goes on with it all the same: the ADRs it wrote, and none other, are ratified.
    await answered(delivery, 'APPROVED')

    const subjects = delivery.host.git.engineCommits.map(({ message }) => message.split('\n')[0])
    assert.deepEqual([subjects.filter((subject) => subject.startsWith('docs(adr)')), dispatched(delivery.host).at(-1)], [ratified === undefined ? [] : [ratified], 'acceptance-designer'])
  }
})

test('STOP at the light design review ends the delivery', async () => {
  const delivery = await delivered(NO_BRIEF, { agents: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })] })

  const outcome = await answered(delivery, 'STOP')

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['blocked', 'stopped', 'A person stopped the delivery at its light design.'])
  assert.match(/** @type {string} */ (await delivery.host.workspace.read(NEW_ADR)), /^status: Proposed$/m)
})

test('an ejected delivery whose light design comes before the engine wrote its plan says so', async () => {
  const first = BUILT_IN_DELIVERY.replace('start -> architecture_mode', 'start -> light_design')
  const { host } = await delivered(NO_BRIEF, { agents: [agent()], files: { '.skraft/delivery.skraft.dot': first } })

  assert.deepEqual(firstAttempt(host), ['light-brief', [`${LIGHT_PLAN} is missing: the light design runs after the delivery read the base branch.`]])

  const review = BUILT_IN_DELIVERY.replace('start -> architecture_mode', 'start -> light_design_review').replace('question="light-design-review"', 'question="light-design-review", phase="DESIGN"')
  const asked = await delivered(NO_BRIEF, { files: { '.skraft/delivery.skraft.dot': review } })
  const question = asked.host.events().findLast(({ type }) => type === 'question.asked')

  assert.deepEqual([question.step, question.text.split('\n')[0]], ['light_design_review', `light_design_review cannot run on this machine: ${LIGHT_PLAN} is missing: the light design runs after the delivery read the base branch.`])

  const withoutDesigner = BUILT_IN_DELIVERY.replace('  light_design [shape=box, agent="light-designer", phase="DESIGN"]\n', '').replace('  light_design -> light_design_review\n', '')
    .replace('architecture_mode -> light_design [', 'architecture_mode -> light_design_review [').replace('design_wait -> light_design [', 'design_wait -> light_design_review [')
    .replace('light_design_review -> light_design [label="REVISE"', 'light_design_review -> design_wait [label="REVISE"')
  const unwritten = await delivered(NO_BRIEF, { files: { '.skraft/delivery.skraft.dot': withoutDesigner } })
  const unread = unwritten.host.events().findLast(({ type }) => type === 'question.asked')

  assert.deepEqual([unread.step, unread.text.split('\n')[0]], ['light_design_review', `light_design_review cannot run on this machine: ${LIGHT_BRIEF} holds no light brief to read; put the light design review after the light design.`])
})
