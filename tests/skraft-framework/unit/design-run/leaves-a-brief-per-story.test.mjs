import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { architect, briefText, designAttempts, designed, PUBLISHING } from './support.mjs'

const FOLDER = 'docs/architecture/runs/issue-42'
const BRIEF = `${FOLDER}/42-card-checkout.md`
const SENT_BACK = (/** @type {string[][]} */ ...failures) => [...failures.map((lines, index) => [index + 1, 'failed', 'design-records', lines]), [failures.length + 1, 'done', null, []]]

test('a pass that leaves a story with no brief, or with two, is sent back naming the story and where its brief goes, and goes on once it has one', async () => {
  const { host, outcome } = await designed([
    agent(),
    architect({ also: { [`${FOLDER}/42-card.md`]: '# A second brief\n', [`${FOLDER}/420-card-checkout.md`]: '# The brief of another story\n' } }),
    architect({ also: { [`${FOLDER}/42-card.md`]: null } }),
  ])

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host), SENT_BACK(
    [`Story #42 has no architecture brief: write it in ${FOLDER}/, named 42-<title in kebab-case>.md.`],
    [`Story #42 has 2 architecture briefs in ${FOLDER}/ (42-card-checkout.md, 42-card.md): keep one.`],
  ))
})

test('a brief the engine cannot read is refused naming the rule it breaks', async () => {
  const map = 'docs/architecture/context-map.md'
  const version = 'invalid version, which must be 1, or 2 with a SHA-256 pin of every document'
  const pin = 'e'.repeat(64)
  const unreadable = [
    [() => 'not JSON', 'the header is not a JSON object'],
    [() => '[]', 'the header is not a JSON object'],
    [() => 'null', 'the header is not a JSON object'],
    [(brief) => ({ ...brief, version: 2 }), version],
    [(brief) => ({ ...brief, version: 3, pins: { [map]: pin } }), version],
    [(brief) => ({ ...brief, pins: { [map]: pin } }), version],
    [(brief) => ({ ...brief, version: 2, pins: null }), version],
    [(brief) => ({ ...brief, version: 2, pins: {} }), version],
    [(brief) => ({ ...brief, version: 2, pins: { [map]: pin, [brief.adrs[0]]: pin } }), version],
    [(brief) => ({ ...brief, version: 2, pins: { 'docs/architecture/glossary.md': pin } }), version],
    [(brief) => ({ ...brief, version: 2, pins: { [map]: 'abc' } }), version],
    [(brief) => ({ ...brief, version: 2, pins: { [map]: [pin] } }), version],
    [(brief) => ({ ...brief, version: 2, documents: [map, brief.adrs[0]], pins: { [map]: pin, [brief.adrs[0]]: 'abc' } }), version],
    [(brief) => ({ ...brief, version: 2, pins: {}, documents: [] }), version],
    [(brief) => ({ ...brief, version: 2, pins: {}, documents: undefined }), version],
    [(brief) => ({ ...brief, issue: 0 }), 'invalid issue, forge, repository or bodySha256'],
    [(brief) => ({ ...brief, forge: 'gitlab' }), 'invalid issue, forge, repository or bodySha256'],
    [(brief) => ({ ...brief, repository: ' ' }), 'invalid issue, forge, repository or bodySha256'],
    [(brief) => ({ ...brief, bodySha256: 'abc' }), 'invalid issue, forge, repository or bodySha256'],
    [(brief) => ({ ...brief, components: [] }), 'invalid components (at least one, each once), adrs (only docs/adr/adr-<number>-*.md files) or documents (files of docs/architecture, docs/adr or docs/domain/event-model, or contracts in .yaml, .yml or .json)'],
    [(brief) => ({ ...brief, adrs: [...brief.adrs, 'docs/adr/decisions-index.md'] }), 'invalid components (at least one, each once), adrs (only docs/adr/adr-<number>-*.md files) or documents (files of docs/architecture, docs/adr or docs/domain/event-model, or contracts in .yaml, .yml or .json)'],
    [(brief) => ({ ...brief, documents: ['docs/architecture/../../secrets.md'] }), 'invalid components (at least one, each once), adrs (only docs/adr/adr-<number>-*.md files) or documents (files of docs/architecture, docs/adr or docs/domain/event-model, or contracts in .yaml, .yml or .json)'],
    [(brief) => ({ ...brief, documents: ['README.md'] }), 'invalid components (at least one, each once), adrs (only docs/adr/adr-<number>-*.md files) or documents (files of docs/architecture, docs/adr or docs/domain/event-model, or contracts in .yaml, .yml or .json)'],
    [(brief) => ({ ...brief, criteria: [] }), 'invalid criteria (at least one, unique ids, each with components listed in components and adrs listed in the brief adrs)'],
    [(brief) => ({ ...brief, criteria: [...brief.criteria, ...brief.criteria] }), 'invalid criteria (at least one, unique ids, each with components listed in components and adrs listed in the brief adrs)'],
    [(brief) => ({ ...brief, criteria: [{ id: 'AC-1', components: ['web'], adrs: [] }] }), 'invalid criteria (at least one, unique ids, each with components listed in components and adrs listed in the brief adrs)'],
    [(brief) => ({ ...brief, adrs: [] }), 'invalid criteria (at least one, unique ids, each with components listed in components and adrs listed in the brief adrs)'],
  ]
  for (const [header, problem] of unreadable) {
    const { host, outcome } = await designed([architect({ header }), architect()])
    assert.equal(outcome.status, 'done', outcome.reason)
    assert.deepEqual(designAttempts(host), SENT_BACK([`${BRIEF}: the brief is unreadable: ${problem}.`]), problem)
  }
})

test('a file that does not begin as a brief is refused telling how one begins; one an editor gave Windows line ends reads the same', async () => {
  const windows = (/** @type {object} */ header) => briefText(header).replaceAll('\n', '\r\n')
  for (const unopened of [{ text: (/** @type {object} */ header) => `# Checkout\n\n${briefText(header)}` }, { text: (/** @type {object} */ header) => briefText(header).replace('\n-->', '') }]) {
    const { host, outcome } = await designed([architect(unopened), architect({ text: windows })])

    assert.equal(outcome.status, 'done', outcome.reason)
    assert.deepEqual(designAttempts(host), SENT_BACK([`${BRIEF}: the brief is unreadable: the file must begin with the line <!-- skraft-architecture-brief:v1, then the JSON header, then a line -->.`]))
  }
})

test('a brief whose identity differs from the one the engine gave is refused naming each field and the value to copy', async () => {
  const other = 'f'.repeat(64)
  const { host, outcome, plan } = await designed([architect({ header: (brief) => ({ ...brief, repository: 'checkout', bodySha256: other }) }), architect({ header: (brief) => ({ ...brief, issue: 43 }) }), architect()])

  assert.equal(outcome.status, 'done', outcome.reason)
  const [story] = (await plan('plans/architecture-scope.json')).stories
  assert.notEqual(story.bodySha256, other)
  assert.deepEqual(designAttempts(host), SENT_BACK(
    [`${BRIEF}: the brief header does not match the engine's identity; copy exactly repository="shop/checkout", bodySha256="${story.bodySha256}".`],
    [`${BRIEF}: the brief header does not match the engine's identity; copy exactly issue=42.`],
  ))
})

test('a brief that cites a component the run does not list is refused naming the roots it may cite', async () => {
  const citing = (/** @type {string[]} */ components) => architect({ header: (brief) => ({ ...brief, components, criteria: [{ id: 'AC-1', components, adrs: brief.adrs }] }) })
  const { host, outcome } = await designed([citing(['billing']), citing(['.'])])

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host), SENT_BACK([`${BRIEF}: it cites component billing, which plans/components.json does not list; cite the root of one of its components: ".".`]))
})

test('a brief that cites a document the working copy does not hold, or an ADR no person accepted or will be asked to ratify, is refused naming it', async () => {
  const absent = 'docs/architecture/contexts/checkout/tactical-design.md'
  const adrs = { missing: 'docs/adr/adr-009-absent.md', rejected: 'docs/adr/adr-002-cash-only.md', proposed: 'docs/adr/adr-003-card-payment.md', untold: 'docs/adr/adr-004-refunds.md' }
  const adr = (/** @type {string} */ status) => `<!-- markdownlint-disable-file -->\n---\nstatus: ${status}\n---\n`
  const files = { ...PUBLISHING.files, [adrs.rejected]: adr('Rejected'), [adrs.proposed]: adr('Proposed'), [adrs.untold]: '# Refunds\n' }
  const citing = (/** @type {string[]} */ cited, /** @type {string[]} */ documents) => architect({ adrs: cited, header: (brief) => ({ ...brief, documents }) })
  const { host, outcome } = await designed([citing([adrs.missing, adrs.rejected, adrs.proposed, adrs.untold], [absent]), citing([adrs.proposed], [])], { ...PUBLISHING, files })

  assert.deepEqual(designAttempts(host), SENT_BACK([
    `${BRIEF}: it cites ${absent}, which the working copy does not hold.`,
    `${BRIEF}: it cites ${adrs.missing}, which the working copy does not hold.`,
    `${BRIEF}: it cites ${adrs.rejected}, whose status is Rejected; cite an Accepted ADR, or a Proposed one, which a person ratifies before the pull request.`,
    `${BRIEF}: it cites ${adrs.untold}, whose status is not written; cite an Accepted ADR, or a Proposed one, which a person ratifies before the pull request.`,
  ]))
  // The Proposed ADR the brief cites is the person's to ratify before the pull request.
  assert.deepEqual([outcome.status, outcome.code, host.events().findLast(({ type }) => type === 'question.asked').subjects], ['waiting', 'adr-ratification', [adrs.proposed]])
})
