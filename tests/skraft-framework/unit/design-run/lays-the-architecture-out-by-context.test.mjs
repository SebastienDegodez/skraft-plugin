import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, nominal, scripted, SLUG } from '../support/pipeline-host.mjs'
import { architect, briefText, designAttempts, designed, designHost, PUBLISHING } from './support.mjs'

const SENT_BACK = (/** @type {string[][]} */ ...failures) => [...failures.map((lines, index) => [index + 1, 'failed', 'design-records', lines]), [failures.length + 1, 'done', null, []]]
const MAP = 'docs/architecture/context-map.md'
const GLOSSARY = '# Context map\n\n## Glossary\n\n| Term | Context | Meaning |\n| --- | --- | --- |\n| Receipt | Checkout | What the customer keeps of a payment |\n'
const misplaced = (/** @type {string} */ path) => `${path}: a design run keeps an architecture document under docs/architecture/contexts/<context>/, as tactical-design.md or event-model/<slice>.md, each name in kebab-case; write it there.`

test('an architecture document a design run creates outside its bounded context is refused; one an earlier run left keeps its path', async () => {
  const kept = 'docs/domain/event-model/payment.md'
  const refused = ['docs/architecture/contract.md', 'docs/domain/event-model/contract.md', 'docs/architecture/contexts/Contract_Governance/tactical-design.md', 'docs/architecture/contexts/checkout/notes.md', 'docs/architecture/contexts/checkout/event-model/pay/card.md']
  const laidOut = ['docs/architecture/contexts/contract-governance/tactical-design.md', 'docs/architecture/contexts/contract-governance/event-model/register-api.md']
  const design = designHost(PUBLISHING)
  const { host } = design
  host.git.published.add(kept)
  await design.start({ issue: 42 })
  const written = (/** @type {string[]} */ paths) => Object.fromEntries(paths.map((path) => [path, '# Contract\n']))
  host.agentRunner.behaviours.push(
    agent()(host),
    // A diagram is no document of the architecture: where it sits is the architect's.
    architect({ also: { ...written([...refused, kept, ...laidOut]), 'docs/architecture/checkout.png': 'PNG' } })(host),
    architect({ also: Object.fromEntries(refused.map((path) => [path, null])) })(host),
  )

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host), SENT_BACK(refused.map(misplaced)))
})

test('a pass that changes the context map names the terms its documents share in a glossary table', async () => {
  const absent = `${MAP}: name every term the documents share once, in a ## Glossary table (term, context, meaning), and use it verbatim everywhere.`
  for (const map of ['# Context map\n\n## Contexts\n- Checkout\n', '# Context map\n\n## Glossary\n\nReceipt: what the customer keeps of a payment.\n', '# Context map\n\n### Glossary\n\n| Term |\n| --- |\n']) {
    const { host, outcome } = await designed([architect({ also: { [MAP]: map } }), architect({ also: { [MAP]: GLOSSARY } })])

    assert.equal(outcome.status, 'done', outcome.reason)
    assert.deepEqual(designAttempts(host), SENT_BACK([absent]), map)
  }
})

test('a shared document that names a story or an acceptance criterion is refused, token by token; a brief names them freely', async () => {
  const tactical = 'docs/architecture/contexts/checkout/tactical-design.md'
  const slice = 'docs/architecture/contexts/checkout/event-model/pay-by-card.md'
  const naming = (/** @type {object} */ header) => `${briefText(header)}\nCovers AC-1 of #42.\n`
  const reference = (/** @type {string} */ path, /** @type {string} */ token) => `${path}: keep the story and criterion references (${token}) in the story's brief; a shared document states the architecture as it is.`
  const { host, outcome } = await designed([
    architect({ text: naming, also: { [tactical]: '# Checkout\n\nAC-2 and AC-2 again ask for a receipt, see #42.\n', [slice]: '# Pay by card\n\nFrom https://github.com/shop/checkout/issues/42 and AB#7.\n', [MAP]: `${GLOSSARY}\nAdded for ac 3.\n` } }),
    architect({ text: naming, also: { [tactical]: '# Checkout\n\nThe aggregate keeps the receipt.\n', [slice]: '# Pay by card\n', [MAP]: GLOSSARY } }),
  ])

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host), SENT_BACK([
    reference(tactical, 'AC-2'), reference(tactical, '#42'),
    reference(slice, 'https://github.com/shop/checkout/issues/42'), reference(slice, 'AB#7'),
    reference(MAP, 'ac 3'),
  ]))
})

test('a pipeline run keeps the documents its architect writes where they are, whatever they name and however long', async () => {
  const documents = { 'docs/architecture/checkout.md': `# Checkout\n\nAC-1 of #42.\n${'x'.repeat(16_000)}\n`, 'docs/domain/event-model/checkout.md': '# Checkout events\n', [MAP]: '# Context map\n\n## Contexts\n- Checkout\n' }
  const host = scripted({}, (it) => [
    agent()(it),
    agent({ work: async ({ workspace, git }) => {
      for (const [path, text] of Object.entries(documents)) await workspace.write(path, text)
      git.change('docs/adr/adr-001-card-payment.md', ...Object.keys(documents))
    } })(it),
    ...nominal(it).slice(2),
  ])

  assert.equal((await host.start()).status, 'done')

  assert.deepEqual(designAttempts(host), [[1, 'done', null, []]])
  assert.doesNotMatch(await host.tracking.read(SLUG, 'pull-request-body.md'), /shared document/)
})
