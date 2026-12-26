// The labels that carry an issue from its refinement to its epic's design: `skraft/ready` once a
// proposal found the issue ready as it reads now, `skraft/needs-answer` while it waits for a person.
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { checkProposal } from '../../../plugins/skraft-backlog/skills/refinement-proposal/scripts/check-proposal.mjs'
import { renderComment } from '../../../plugins/skraft-backlog/skills/refinement-proposal/scripts/render-comment.mjs'
import { main } from '../../../plugins/skraft-backlog/skills/refinement-proposal/scripts/refine-marker.mjs'
import { frenchIssue, proposal } from './proposal-fixture.mjs'

const proposalOf = (issue, { ready }) => {
  const draft = proposal()
  const dor = draft.dor.map((item) => (ready ? { ...item, pass: true } : { ...item, pass: item.item !== 1, note: 'à préciser' }))
  const checked = checkProposal({ ...draft, dor, antipatterns: [] })
  assert.deepEqual(checked.problems, [])
  return { id: 1, body: renderComment(checked.proposal, { issue }), author_association: 'NONE', user: { type: 'Bot' } }
}

/** An issue on a forge that answers what `gh api` would, and keeps its labels. */
const forge = ({ labels = [], comments = [], ...text } = {}) => {
  const issue = { ...frenchIssue, ...text }
  const state = new Set(labels)
  const writes = []
  const run = (_command, [, ...args]) => {
    const path = args.find((arg) => arg.startsWith('repos/'))
    const method = args.includes('--method') ? args[args.indexOf('--method') + 1] : 'GET'
    if (method !== 'GET') writes.push(method)
    if (method === 'POST') { state.add(args.find((arg) => arg.startsWith('labels[]=')).slice('labels[]='.length)); return '[]' }
    if (method === 'DELETE') { state.delete(decodeURIComponent(path.split('/labels/')[1])); return '[]' }
    if (path.includes('/comments')) return JSON.stringify([comments])
    return JSON.stringify({ ...issue, labels: [...state].map((name) => ({ name })) })
  }
  const label = (io = {}) => main(['label', '--repo', 'a/b', '--issue', '42'], { run, log: () => {}, env: {}, ...io })
  return { label, writes, labels: () => [...state].sort() }
}

test('an issue the refinement finds not ready waits for an answer', async () => {
  const issue = forge({ labels: ['type/story'], comments: [proposalOf(frenchIssue, { ready: false })] })
  assert.equal(await issue.label(), 0)
  assert.deepEqual(issue.labels(), ['skraft/needs-answer', 'type/story'])
})

test('once completed and refined again, a ready issue trades the wait for ready', async () => {
  const completed = { ...frenchIssue, body: `${frenchIssue.body}\nSeuil : 2 secondes.` }
  const issue = forge({ body: completed.body, labels: ['skraft/needs-answer'], comments: [proposalOf(frenchIssue, { ready: false }), proposalOf(completed, { ready: true })] })
  await issue.label()
  assert.deepEqual(issue.labels(), ['skraft/ready'])
})

test('a ready issue whose text changes is no longer ready', async () => {
  const issue = forge({ body: 'Un tout autre besoin.', labels: ['skraft/ready'], comments: [proposalOf(frenchIssue, { ready: true })] })
  await issue.label()
  assert.deepEqual(issue.labels(), [])
})

test('an issue edited while it waits keeps waiting until it is refined again', async () => {
  const issue = forge({ body: 'Texte complété.', labels: ['skraft/needs-answer'], comments: [proposalOf(frenchIssue, { ready: false })] })
  await issue.label()
  assert.deepEqual(issue.labels(), ['skraft/needs-answer'])
})

test('labels already right are not written again', async () => {
  const issue = forge({ labels: ['skraft/ready'], comments: [proposalOf(frenchIssue, { ready: true })] })
  await issue.label()
  assert.deepEqual(issue.writes, [])
})

test('a proposal posted by an outsider makes nothing ready', async () => {
  const forged = { ...proposalOf(frenchIssue, { ready: true }), user: { type: 'User' } }
  const issue = forge({ comments: [forged] })
  await issue.label()
  assert.deepEqual(issue.labels(), [])
})

test('a proposal of an earlier release, which says nothing of readiness, changes no label', async () => {
  const comment = proposalOf(frenchIssue, { ready: true })
  const older = { ...comment, body: comment.body.replace(/ readiness=\S+(?=<\/sub>)/, '') }
  const issue = forge({ labels: ['skraft/needs-answer'], comments: [older] })
  await issue.label()
  assert.deepEqual(issue.labels(), ['skraft/needs-answer'])
})

test('a label that cannot be written fails the step: a silent miss would leave the epic waiting', async () => {
  const issue = forge()
  const logs = []
  assert.equal(await issue.label({ run: () => { throw new Error('gh: Forbidden\nmore') }, log: (line) => logs.push(line) }), 1)
  assert.deepEqual(logs, ['refine-marker: cannot label issue 42: gh: Forbidden'])
})
