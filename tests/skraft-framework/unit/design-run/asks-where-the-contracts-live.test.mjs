import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, API } from '../support/pipeline-host.mjs'
import { architect, designHost, PUBLISHING } from './support.mjs'

const WEB = { ...API, name: 'web', root: 'web' }
const QUESTION = [
  'AGENTS.md does not say where the contracts between the components live (OpenAPI, AsyncAPI, Arazzo).',
  'BESIDE keeps them in docs/contracts/, beside docs/architecture/; a folder relative to the working copy, such as ../shop-contracts, names another place, a repository of their own cloned beside this one included; STOP ends this run.',
  'The answer is kept in AGENTS.md, and no later run asks again.',
].join('\n')
const RULES = '# Shop\n\nWrite in English.\n'

const asked = (host) => host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'contracts-location')
const settled = (host) => host.events().filter(({ type, step }) => type === 'step.recorded' && step === 'contracts_location').map(({ outcome, answer, reason, next }) => [outcome, answer, reason, next])
const dispatched = (host) => host.agentRunner.dispatches.map(({ agent: name }) => name)
const rules = (host) => host.workspace.files.get('AGENTS.md') ?? null

/** The design of story 42 of two components, run until it stops. @param {Record<string, string>} [files] @param {object} [options] */
const designedForTwo = async (files = {}, options = {}) => {
  const design = designHost({ ...PUBLISHING, components: [API, WEB], ...options, files: { ...PUBLISHING.files, ...files } })
  await design.start({ issue: 42 })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect()(design.host))
  return { ...design, outcome: await design.run() }
}
/** The person's answer to the question, then the run gone on. @param {any} design @param {string} answer */
const answering = async (design, answer) => {
  const decided = await design.decide({ key: asked(design.host)[0].key, answer })
  return { decided, outcome: decided.ok ? await design.run() : null }
}

test('a design of several components whose AGENTS.md names no place for the contracts asks a person before any agent; BESIDE keeps them beside the architecture, in AGENTS.md', async () => {
  const design = await designedForTwo({ 'AGENTS.md': RULES })
  const { host, outcome: waiting } = design

  const [question] = asked(host)
  assert.equal(asked(host).length, 1, 'no question was asked')
  assert.deepEqual([question.text, question.options, question.step], [QUESTION, ['BESIDE', 'STOP'], 'contracts_location'])
  assert.deepEqual([waiting.status, waiting.code], ['waiting', 'contracts-location'])
  assert.deepEqual(dispatched(host), [])

  const { outcome } = await answering(design, 'BESIDE')

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(rules(host), `${RULES}\nContracts: docs/contracts/\n`)
  assert.deepEqual(host.git.engineCommits[0], { dir: '.', paths: ['AGENTS.md'], message: 'docs(issue-42): record where the contracts live\n\nRefs: #42' })
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect', 'pr-writer'])
  assert.equal(asked(host).length, 1)
})

test('a repository of the contracts, cloned beside the working copy, is kept as the person names it, in an AGENTS.md written for it', async () => {
  const design = await designedForTwo()

  const { outcome } = await answering(design, ' ../shop-contracts ')

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(rules(design.host), 'Contracts: ../shop-contracts/\n')
  assert.deepEqual(settled(design.host), [['answered', '../shop-contracts/', null, 'research']])
})

test('a place AGENTS.md already names asks no one, however its line is written', async () => {
  for (const line of ['Contracts: docs/contracts/', '- **Contracts**: `../shop-contracts`', 'contracts: api/contracts']) {
    const { host, outcome } = await designedForTwo({ 'AGENTS.md': `${RULES}\r\n${line}\r\n` })

    assert.equal(outcome.status, 'done', outcome.reason)
    assert.deepEqual(asked(host), [], line)
    assert.equal(rules(host), `${RULES}\r\n${line}\r\n`)
  }
})

test('a line of AGENTS.md that names no folder a run may use is asked about, then rewritten in place', async () => {
  const design = await designedForTwo({ 'AGENTS.md': `# Shop\n\nContracts: https://github.com/shop/contracts\n\nWrite in English.\n` })
  assert.equal(design.outcome.code, 'contracts-location')

  await answering(design, 'beside')

  assert.equal(rules(design.host), '# Shop\n\nContracts: docs/contracts/\n\nWrite in English.\n')
})

test('an answer that names no folder a run may use is refused, and the question stays open', async () => {
  const design = await designedForTwo()
  for (const answer of ['https://github.com/shop/contracts', '/srv/contracts', 'C:\\contracts', '~/contracts', '.', '..', '.git/contracts', '.copilot-tracking/contracts', 'in the shop repository', '']) {
    const { decided } = await answering(design, answer)
    assert.equal(decided.ok, false, answer)
    assert.match(decided.reason, /a folder relative to the working copy, such as docs\/contracts or \.\.\/shop-contracts/)
  }
  assert.equal(rules(design.host), null)
  assert.equal((await design.run()).code, 'contracts-location')
})

test('STOP ends the design before any agent and writes nothing', async () => {
  const design = await designedForTwo()

  const { outcome } = await answering(design, 'STOP')

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['blocked', 'stopped', 'A person stopped the design at the place of its contracts.'])
  assert.deepEqual([dispatched(design.host), rules(design.host)], [[], null])
})

test('a design of a single component asks no one: its contracts live beside the architecture, unless AGENTS.md names another place', async () => {
  const { host, outcome } = await designedForTwo({}, { components: [API] })

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual([asked(host), rules(host)], [[], null])
  assert.deepEqual(settled(host), [['skipped', 'docs/contracts/', 'the working copy holds a single component: its contracts live beside the architecture', 'research']])

  const elsewhere = await designedForTwo({ 'AGENTS.md': 'Contracts: ../shop-contracts\n' }, { components: [API] })
  assert.deepEqual([asked(elsewhere.host), settled(elsewhere.host)[0][1]], [[], '../shop-contracts/'])
})

test('Git refusing the commit of AGENTS.md asks a person to fix the machine, then keeps the answer already given', async () => {
  const design = await designedForTwo()
  design.host.git.commitFails = 'husky refused the commit'

  const { outcome: refused } = await answering(design, 'BESIDE')
  assert.deepEqual([refused.status, refused.code, dispatched(design.host)], ['waiting', 'environment', []])

  design.host.git.commitFails = null
  assert.equal((await design.decide({ answer: 'RETRY' })).ok, true)
  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(asked(design.host).length, 1)
  assert.equal(rules(design.host), 'Contracts: docs/contracts/\n')
})
