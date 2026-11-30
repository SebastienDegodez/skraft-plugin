import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createDesignState } from '../../../../plugins/skraft-design/engine/application/architecture/design-state.mjs'
import { createIssueHierarchy } from '../../../../plugins/skraft-design/engine/infrastructure/architecture/issue-hierarchy.mjs'

const UNDER_7_UNDER_3 = { data: { repository: { issue: { number: 42, parent: { number: 7, parent: { number: 3, parent: null } } } } } }

/**
 * The state of the open story #42, its parents read by the real adapter through a gh that answers
 * `answer` (an object printed as JSON, a text printed as it is), and fails when `failing`.
 * remote: the branches of the remote; repository: what the remote names, null for nothing.
 */
const story = ({ answer = UNDER_7_UNDER_3, failing = false, forge = 'github', remote = [], repository = { host: 'github.com', repository: 'acme/shop' } } = {}) => {
  const deps = inMemoryDeps()
  const { codeHost } = deps.forges.github
  for (const branch of remote) codeHost.remote[branch] = 'tip'
  const calls = []
  const commandRunner = { run: async ({ argv, timeoutMs }) => {
    calls.push(argv)
    assert.ok(timeoutMs > 0)
    return { started: true, exitCode: failing ? 1 : 0, stdout: typeof answer === 'string' ? answer : JSON.stringify(answer), stderr: failing ? 'gh: SECRET' : '' }
  } }
  const state = createDesignState({
    ...deps,
    architectureForge: {
      read: async (number) => ({ ok: true, issue: { number, title: 'Check out', body: 'Acceptance criteria.', state: 'open', labels: [], story: true, forge: 'github', repository: 'acme/shop' } }),
      descendants: async () => ({ ok: true, stories: [] }),
    },
    issueHierarchy: createIssueHierarchy({ commandRunner, codeHost: { repository: async () => repository }, forge }),
    architectureRepository: {
      snapshot: async () => ({ ok: true, sha: 'merged-sha', paths: [], read: async () => null }),
      unmerged: async () => ({ ok: true, found: false }),
    },
  })
  return { calls, of: () => state.of({ issue: 42 }) }
}

test('the parents of a story are asked of the forge of the remote in one call, the number as a number, and read however far above', async () => {
  const { calls, of } = story({ repository: { host: 'git.acme.test', repository: 'acme/shop' }, remote: ['design/epic-3'] })
  const state = await of()
  assert.deepEqual([state.state, state.branch], ['in-progress', 'design/epic-3'])
  assert.equal(calls.length, 1)
  const [program, ...args] = calls[0]
  assert.deepEqual([program, ...args.slice(0, 3)], ['gh', 'api', 'graphql', '--hostname=git.acme.test'])
  const fields = Object.fromEntries(args.slice(3).filter((arg) => !arg.startsWith('-')).map((field) => [field.slice(0, field.indexOf('=')), field.slice(field.indexOf('=') + 1)]))
  assert.deepEqual([fields.owner, fields.name, fields.number], ['acme', 'shop', '42'])
  assert.equal(args[args.indexOf('number=42') - 1], '-F')
  assert.equal(args[args.indexOf('owner=acme') - 1], '-f')
  assert.equal(fields.query.split('parent { number').length - 1, 8)
})

test('a story at the top has no parent: only its own run would hold it', async () => {
  const { of } = story({ answer: { data: { repository: { issue: { number: 42, parent: null } } } }, remote: ['design/epic-3'] })
  assert.deepEqual([(await of()).state, (await of()).reason], ['absent', 'no brief of #42 is merged, and no design of #42 is on the way'])
})

test('parents the forge does not give are no parents read: the state is refused, with none of what gh printed', async () => {
  const refused = { ok: false, code: 'hierarchy-unreadable', reason: 'GitHub did not return the parents of issue #42.' }
  const another = { data: { repository: { issue: { number: 43, parent: { number: 7, parent: null } } } } }
  for (const answer of ['not JSON', another, { data: { repository: { issue: null } } }, {}]) assert.deepEqual(await story({ answer }).of(), refused)
  // A gh that fails is not believed, even when what it printed reads as parents.
  assert.deepEqual(await story({ failing: true, remote: ['design/epic-3'] }).of(), refused)
})

test('parents are read on GitHub only, and of a remote that names a repository: no gh call otherwise', async () => {
  const azure = story({ forge: 'azure-devops' })
  assert.deepEqual(await azure.of(), { ok: false, code: 'hierarchy-unreadable', reason: 'The parents of an issue are read on GitHub only.' })
  const nowhere = story({ repository: null })
  assert.deepEqual(await nowhere.of(), { ok: false, code: 'hierarchy-unreadable', reason: 'The configured forge names no repository.' })
  assert.deepEqual([azure.calls, nowhere.calls], [[], []])
})
