import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { BUILT_IN_DESIGN } from '../support/in-memory-host.mjs'
import { agent } from '../support/pipeline-host.mjs'
import { architect, designAttempts, designed, PUBLISHING } from './support.mjs'

const BRIEF = 'docs/architecture/runs/issue-42/42-card-checkout.md'
const MAP = 'docs/architecture/context-map.md'
const OPENAPI = 'openapi: 3.1.0\n'
const sha256 = (/** @type {string} */ text) => createHash('sha256').update(text).digest('hex')

/** A working copy whose AGENTS.md says that. @param {string} rules @param {Record<string, string>} [files] */
const ruled = (rules, files = {}) => ({ ...PUBLISHING, files: { ...PUBLISHING.files, 'AGENTS.md': rules, ...files } })
/** An architect that leaves those contracts, its brief citing some. @param {Record<string, string | null>} also @param {string[]} cited */
const contracting = (also, cited = []) => architect({ also, header: (brief) => ({ ...brief, documents: [...brief.documents, ...cited] }) })
/** The paths the architect's brief says it may write. @param {any} host */
const architectPrompt = (host) => host.agentRunner.dispatches.find(({ agent: name }) => name === 'solution-architect').prompt
const pinsOf = async (/** @type {any} */ host) => JSON.parse((await host.workspace.read(BRIEF)).split('\n-->')[0].split('v1\n')[1]).pins

test('the architect writes the contracts beside the architecture when the project names no folder, and the brief that cites them pins each', async () => {
  const [backend, events, journey] = ['docs/contracts/backend-a/openapi.yaml', 'docs/contracts/backend-b/asyncapi.yml', 'docs/contracts/checkout.arazzo.json']
  const { host, outcome } = await designed([contracting({ [backend]: OPENAPI, [events]: 'asyncapi: 3.0.0\n', [journey]: '{}\n' }, [backend, events, journey])])

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host), [[1, 'done', null, []]])
  assert.deepEqual(await pinsOf(host), { [MAP]: sha256('# Context map\n'), [backend]: sha256(OPENAPI), [events]: sha256('asyncapi: 3.0.0\n'), [journey]: sha256('{}\n') })
  const designCommit = host.git.engineCommits.find(({ message }) => message.startsWith('docs(issue-42): design'))
  assert.deepEqual(designCommit.paths.filter((/** @type {string} */ path) => path.startsWith('docs/contracts/')).sort(), [backend, events, journey])
})

test('the architect writes them in the folder AGENTS.md names, created when it is missing, and nowhere else: not where they would go by default, nor in the code', async () => {
  const [stray, code] = ['docs/contracts/backend-a/openapi.yaml', 'src/openapi.yaml']
  const contract = 'api/contracts/backend-a/openapi.yaml'
  const { host, outcome } = await designed([
    contracting({ [stray]: OPENAPI, [code]: OPENAPI, [contract]: OPENAPI }, [contract]),
    contracting({ [stray]: null, [code]: null }, [contract]),
  ], ruled('Contracts: api/contracts/\n'))

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host), [[1, 'failed', 'write-scope', [`out of write scope: ${stray}`, `out of write scope: ${code}`]], [2, 'done', null, []]])
  assert.equal(host.workspace.files.get('api/contracts/.gitkeep'), '')
  assert.match(architectPrompt(host), /^- .*(?:api\/contracts)\b/m)
})

test('a folder the architect names in AGENTS.md during its own run opens nothing to it', async () => {
  const { host } = await designed([contracting({ 'AGENTS.md': 'Contracts: src/\n', 'src/checkout.js': 'export {}\n' }), contracting({ 'src/checkout.js': null })], ruled('Contracts: docs/contracts/\n'))

  assert.deepEqual(designAttempts(host)[0], [1, 'failed', 'write-scope', ['out of write scope: src/checkout.js']])
})

test('a brief that cites a contract out of their folder, or one the working copy does not hold, is sent back', async () => {
  const files = { 'src/openapi.yaml': OPENAPI, 'docs/architecture/openapi.yaml': OPENAPI, 'docs/contracts-old/openapi.yaml': OPENAPI }
  for (const [cited, problem] of [
    ...Object.keys(files).map((path) => [path, 'a contract out of docs/contracts/, where the contracts live']),
    ['docs/contracts/backend-a/openapi.yaml', 'which the working copy does not hold'],
  ]) {
    const { host, outcome } = await designed([contracting({}, [cited]), architect()], ruled('Contracts: docs/contracts/\n', files))

    assert.equal(outcome.status, 'done', outcome.reason)
    assert.deepEqual(designAttempts(host), [[1, 'failed', 'design-records', [`${BRIEF}: it cites ${cited}, ${problem}.`]], [2, 'done', null, []]])
  }
})

test('contracts kept out of the working copy are written and cited by no design run, which says so to its architect', async () => {
  const { host, outcome } = await designed([contracting({ 'docs/contracts/openapi.yaml': OPENAPI }), contracting({ 'docs/contracts/openapi.yaml': null })], ruled('Contracts: ../shop-contracts/\n'))

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host)[0], [1, 'failed', 'write-scope', ['out of write scope: docs/contracts/openapi.yaml']])
  assert.ok(architectPrompt(host).includes('- The contracts between the components live in ../shop-contracts/, out of this working copy: write none, here or there, and cite none in a header.\n'))
  assert.equal([...host.workspace.files.keys()].some((path) => path.includes('shop-contracts')), false)
})

test('an ejected workflow that never settles their folder gives the architect no right to write one, nor to cite one', async () => {
  const ejected = BUILT_IN_DESIGN.replace('start -> contracts_location', 'start -> research').replace(/^\s*contracts_location -> .*$/gm, '').replace(/^\s*contracts_location \[.*$/gm, '')
  const contract = 'docs/contracts/openapi.yaml'
  const { host, outcome } = await designed([contracting({ [contract]: OPENAPI }, [contract]), contracting({ [contract]: null })], ruled('', { '.skraft/design.skraft.dot': ejected }))

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(host)[0].slice(1), ['failed', 'design-records', [`out of write scope: ${contract}`, `${BRIEF}: it cites ${contract}, a contract, while this run settled no folder for them.`].reverse()])
  assert.doesNotMatch(architectPrompt(host), /contracts between the components/)
})

test('a contract the run changed that no brief cites is sent back: nothing would pin it, and no delivery would read it', async () => {
  const [backend, orphan, journey, kept, removed] = ['docs/contracts/backend-a/orders-api.yaml', 'docs/contracts/backend-b/invoices-api.yaml', 'docs/contracts/order-to-invoice.arazzo.yaml', 'docs/contracts/legacy-api.yaml', 'docs/contracts/old-api.yaml']
  const { host, outcome } = await designed([
    contracting({ [backend]: OPENAPI, [orphan]: OPENAPI, [journey]: 'arazzo: 1.1.0\n', [removed]: OPENAPI, 'docs/contracts/README.md': '# Contracts\n' }, [backend]),
    contracting({ [removed]: null }, [backend, orphan, journey]),
  ], ruled('Contracts: docs/contracts/\n', { [kept]: OPENAPI }))

  assert.equal(outcome.status, 'done', outcome.reason)
  const uncited = (/** @type {string} */ path) => `${path}: no brief of this run cites this contract; list it in the documents of the brief of each story that relies on it, or undo the change.`
  assert.deepEqual(designAttempts(host), [[1, 'failed', 'design-records', [orphan, journey, removed].map(uncited)], [2, 'done', null, []]])
})
