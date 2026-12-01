import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ADR, brief, markdown, repository } from '../support/designed-repository.mjs'

const BRIEF_42 = 'docs/architecture/runs/epic-7/42-check-out.md'

test('a story whose merged brief reads the issue as it is now is designed, in the bounded contexts of the documents it cites', async () => {
  const documents = ['docs/architecture/context-map.md', 'docs/architecture/contexts/checkout/tactical-design.md', 'docs/architecture/contexts/payment/event-model/pay.md', 'docs/architecture/contexts/checkout/event-model/pay.md']
  const cited = Object.fromEntries(documents.map((path) => [path, '# Design\n']))
  const { of } = repository({ merged: { [BRIEF_42]: markdown(brief(42, { documents })), 'docs/architecture/runs/epic-7/43-pay.md': markdown(brief(43)), ...cited } })
  assert.deepEqual(await of(42), { ok: true, issue: 42, state: 'designed', branch: null, contexts: ['checkout', 'payment'], stories: [],
    reason: 'docs/architecture/runs/epic-7/42-check-out.md is merged and reads #42 as it is now' })
})

test('a closed story is delivered, whatever was designed, and nothing else is read', async () => {
  const { of, read, codeHost } = repository({ issues: { 42: { state: 'closed' } }, remote: ['design/issue-42'] })
  assert.deepEqual(await of(42), { ok: true, issue: 42, state: 'delivered', branch: null, contexts: [], stories: [], reason: '#42 is closed' })
  assert.deepEqual([read.snapshots, read.ancestors, codeHost.reads], [0, [], []])
})

test('a story with no merged brief and no design on the way has none: its design is absent', async () => {
  const { of } = repository({ merged: { 'docs/architecture/runs/epic-7/43-pay.md': markdown(brief(43)) }, remote: ['design/issue-43', 'deliver/issue-42', 'main'], parents: { 42: 7 } })
  assert.deepEqual(await of(42), { ok: true, issue: 42, state: 'absent', branch: null, contexts: [], stories: [],
    reason: 'no brief of #42 is merged, and no design of #42 or of its parents #7 is on the way' })
})

test('a story whose brief sits on an architecture branch that is not merged is being designed', async () => {
  const { of } = repository({ unmerged: [42] })
  assert.deepEqual(await of(42), { ok: true, issue: 42, state: 'in-progress', branch: null, contexts: [], stories: [],
    reason: 'a brief of #42 is on an architecture branch that is not merged' })
})

test('a story whose own design run is on the remote is being designed, whether its pull request is open or not opened yet', async () => {
  const waiting = repository({ remote: ['design/issue-42', 'design/issue-42-run-2'], pulls: [{ number: 50, head: 'design/issue-42', state: 'merged' }, { number: 51, head: 'design/issue-42-run-2', state: 'open' }] })
  assert.deepEqual(await waiting.of(42), { ok: true, issue: 42, state: 'in-progress', branch: 'design/issue-42-run-2', contexts: [], stories: [],
    reason: 'the design run on design/issue-42-run-2 is on the way: its pull request #51 is open' })
  const starting = repository({ remote: ['design/issue-42'] })
  assert.deepEqual(await starting.of(42), { ok: true, issue: 42, state: 'in-progress', branch: 'design/issue-42', contexts: [], stories: [],
    reason: 'the design run on design/issue-42 is on the way: it has no pull request yet' })
})

test('a story is being designed while the design run of a parent, however far above, is on the remote', async () => {
  const { of, read } = repository({ parents: { 42: 7, 7: 3 }, remote: ['design/epic-3'], pulls: [{ number: 60, head: 'design/epic-3', state: 'open' }],
    merged: { [BRIEF_42]: markdown(brief(42)) } })
  assert.deepEqual(await of(42), { ok: true, issue: 42, state: 'in-progress', branch: 'design/epic-3', contexts: [], stories: [],
    reason: 'the design run on design/epic-3 is on the way: its pull request #60 is open' })
  assert.equal(read.snapshots, 0)
})

test('a design run whose pull request was closed without a merge holds the story until its branch is deleted', async () => {
  const { of } = repository({ remote: ['design/issue-42'], pulls: [{ number: 51, head: 'design/issue-42', state: 'closed' }] })
  assert.deepEqual(await of(42), { ok: true, issue: 42, state: 'in-progress', branch: 'design/issue-42', contexts: [], stories: [],
    reason: 'the design run on design/issue-42 is on the way: its pull request #51 was closed without a merge, delete the branch on the remote to design again' })
})

test('a run branch left on the remote once its pull request is merged is no design on the way', async () => {
  const pulls = [{ number: 51, head: 'design/issue-42', state: 'merged' }, { number: 60, head: 'design/epic-7', state: 'merged' }]
  const designed = repository({ parents: { 42: 7 }, remote: ['design/issue-42', 'design/epic-7'], pulls, merged: { [BRIEF_42]: markdown(brief(42)) } })
  assert.equal((await designed.of(42)).state, 'designed')
  const absent = repository({ parents: { 42: 7 }, remote: ['design/issue-42', 'design/epic-7'], pulls })
  assert.equal((await absent.of(42)).state, 'absent')
})

test('a story edited since its merged brief has a stale design', async () => {
  const { of } = repository({ issues: { 42: { body: 'Acceptance criteria (edited).' } }, merged: { [BRIEF_42]: markdown(brief(42)) } })
  assert.deepEqual(await of(42), { ok: true, issue: 42, state: 'stale', branch: null, contexts: [], stories: [],
    reason: 'docs/architecture/runs/epic-7/42-check-out.md is merged, and #42 was edited since' })
})

test('a merged brief delivery cannot rely on is a stale design, for the reason delivery would give', async () => {
  const cited = brief(42, { adrs: [ADR], criteria: [{ id: 'AC-1', components: ['api'], adrs: [ADR] }] })
  const superseded = repository({ merged: { [BRIEF_42]: markdown(cited), [ADR]: '---\nstatus: Superseded\n---\n' } })
  assert.deepEqual(await superseded.of(42), { ok: true, issue: 42, state: 'stale', branch: null, contexts: [], stories: [],
    reason: 'ADR docs/adr/adr-001-checkout.md is not Accepted on the merged base; refresh and merge the architecture before delivery.' })
  const foreign = repository({ merged: { [BRIEF_42]: markdown(brief(42, { repository: 'acme/other' })) } })
  assert.deepEqual(await foreign.of(42), { ok: true, issue: 42, state: 'stale', branch: null, contexts: [], stories: [],
    reason: 'The architecture brief belongs to another issue, repository or forge.' })
})

test('a stale design that is being designed again is in progress', async () => {
  const { of } = repository({ issues: { 42: { body: 'Acceptance criteria (edited).' } }, merged: { [BRIEF_42]: markdown(brief(42)) }, remote: ['design/issue-42'] })
  assert.equal((await of(42)).state, 'in-progress')
})

const EPIC = { 7: { stories: [42, 43, 44] }, 42: {}, 43: {}, 44: { state: 'closed' } }
const UNDER_7 = { 42: 7, 43: 7, 44: 7 }

test('an epic is as designed as the least designed of its open stories, each one named', async () => {
  const one = repository({ issues: EPIC, parents: UNDER_7, merged: { [BRIEF_42]: markdown(brief(42)) } })
  assert.deepEqual(await one.of(7), { ok: true, issue: 7, state: 'absent', branch: null, contexts: [],
    stories: [{ issue: 42, state: 'designed' }, { issue: 43, state: 'absent' }],
    reason: 'open stories of #7: #42 designed, #43 absent' })
  assert.equal(one.read.snapshots, 1)
  const both = repository({ issues: EPIC, parents: UNDER_7, merged: { [BRIEF_42]: markdown(brief(42)), 'docs/architecture/runs/epic-7/43-pay.md': markdown(brief(43)) } })
  assert.deepEqual(await both.of(7), { ok: true, issue: 7, state: 'designed', branch: null, contexts: [],
    stories: [{ issue: 42, state: 'designed' }, { issue: 43, state: 'designed' }],
    reason: 'open stories of #7: #42 designed, #43 designed' })
})

test('an epic one story of which was edited since its brief is stale, and absent as soon as another has no brief', async () => {
  const edited = { ...EPIC, 43: { body: 'Acceptance criteria (edited).' } }
  const merged = { [BRIEF_42]: markdown(brief(42)), 'docs/architecture/runs/epic-7/43-pay.md': markdown(brief(43)) }
  const stale = repository({ issues: edited, parents: UNDER_7, merged })
  assert.deepEqual([(await stale.of(7)).state, (await stale.of(7)).reason], ['stale', 'open stories of #7: #42 designed, #43 stale'])
  const absent = repository({ issues: { ...edited, 44: {} }, parents: UNDER_7, merged })
  assert.deepEqual([(await absent.of(7)).state, (await absent.of(7)).reason], ['absent', 'open stories of #7: #42 designed, #43 stale, #44 absent'])
})

test('an epic is being designed while its own run, or the run of one of its stories, is on the remote', async () => {
  const whole = repository({ issues: EPIC, parents: UNDER_7, remote: ['design/epic-7'], merged: { [BRIEF_42]: markdown(brief(42)) } })
  assert.deepEqual(await whole.of(7), { ok: true, issue: 7, state: 'in-progress', branch: 'design/epic-7', contexts: [],
    stories: [{ issue: 42, state: 'in-progress' }, { issue: 43, state: 'in-progress' }],
    reason: 'open stories of #7: #42 in-progress, #43 in-progress' })
  assert.deepEqual(whole.codeHost.calls, ['find design/epic-7'])
  const one = repository({ issues: EPIC, parents: UNDER_7, remote: ['design/issue-43'], unmerged: [42] })
  assert.deepEqual([(await one.of(7)).state, (await one.of(7)).branch], ['in-progress', 'design/issue-43'])
})

test('an open epic whose stories are all closed is delivered', async () => {
  const { of } = repository({ issues: { 7: { stories: [42, 43] }, 42: { state: 'closed' }, 43: { state: 'closed' } } })
  assert.deepEqual(await of(7), { ok: true, issue: 7, state: 'delivered', branch: null, contexts: [], stories: [], reason: 'every story of #7 is closed' })
})

test('a state that cannot be read is no state: the command says what it could not read', async () => {
  const told = async (given, issue = 42) => { const { ok, code, reason, state } = await repository(given).of(issue); return { ok, code, reason, state } }
  assert.deepEqual(await told({ fails: { issue: 'GitHub did not return a readable issue.' } }), { ok: false, code: 'forge-unreadable', reason: 'GitHub did not return a readable issue.', state: undefined })
  assert.deepEqual(await told({ issues: EPIC, fails: { stories: 'The epic hierarchy could not be read.' } }, 7), { ok: false, code: 'forge-unreadable', reason: 'The epic hierarchy could not be read.', state: undefined })
  assert.deepEqual(await told({ fails: { ancestors: 'GitHub did not return the parents of the issue.' } }), { ok: false, code: 'hierarchy-unreadable', reason: 'GitHub did not return the parents of the issue.', state: undefined })
  assert.deepEqual(await told({ fails: { branches: 'git ls-remote failed' } }), { ok: false, code: 'branches-unreadable', reason: 'git ls-remote failed', state: undefined })
  assert.deepEqual(await told({ remote: ['design/issue-42'], fails: { pullRequest: 'gh pr list failed' } }), { ok: false, code: 'pull-request-unreadable', reason: 'gh pr list failed', state: undefined })
  assert.deepEqual(await told({ fails: { base: 'The merged base could not be fetched.' } }), { ok: false, code: 'architecture-unreadable', reason: 'The merged base could not be fetched.', state: undefined })
  assert.deepEqual(await told({ issues: EPIC, parents: UNDER_7, fails: { base: 'The merged base could not be fetched.' } }, 7), { ok: false, code: 'architecture-unreadable', reason: 'The merged base could not be fetched.', state: undefined })
})

test('a state is asked for one issue, by its number, and of a forge the working copy reaches', async () => {
  const { of, codeHost, read } = repository()
  for (const issue of [undefined, 0, -3, '42', 4.2]) assert.deepEqual(await of(issue), { ok: false, code: 'invalid-request', reason: 'a design state is asked for one issue, by its number' })
  codeHost.missing = 'gh is not signed in to github.com; run gh auth login --hostname github.com'
  assert.deepEqual(await of(42), { ok: false, code: 'forge-unavailable', reason: 'gh is not signed in to github.com; run gh auth login --hostname github.com' })
  assert.deepEqual(read.issues, [])
})
