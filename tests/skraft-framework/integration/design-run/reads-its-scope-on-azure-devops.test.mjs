import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { RESEARCH_MARKER } from '../../../../plugins/skraft-framework/engine/domain/architecture/research.mjs'
import { NO_CRITERIA } from '../../../../plugins/skraft-framework/engine/domain/pipeline/work-item.mjs'
import { createForges } from '../../../../plugins/skraft-framework/engine/infrastructure/code-host/forges.mjs'
import { createNodeCommandRunner } from '../../../../plugins/skraft-framework/engine/infrastructure/process/node-processes.mjs'
import { azFolder, SIGNED_IN } from '../support/fake-az.mjs'
import { commitAll, envWithPath, git, tempFolder, toolFolders } from '../support/workspace.mjs'

const UNREADABLE = 'forge-unreadable'
const ORGANIZATION = 'https://dev.azure.com/acme'
const CHILD = 'System.LinkTypes.Hierarchy-Forward'

/**
 * A work item as `az boards work-item show --expand=relations` prints one: its parent and a
 * commit beside the work items under it, as a real one has.
 */
const item = (id, type, { title = `Item ${id}`, state = 'Active', tags, project = 'Shop Team', children = [] } = {}) => ({
  id,
  url: `${ORGANIZATION}/_apis/wit/workItems/${id}`,
  fields: {
    'System.WorkItemType': type, 'System.TeamProject': project, 'System.Title': title, 'System.State': state,
    'System.Description': '<p>As a shopper, I pay by card.</p>', ...(tags === undefined ? {} : { 'System.Tags': tags }),
  },
  relations: [
    { rel: 'System.LinkTypes.Hierarchy-Reverse', url: `${ORGANIZATION}/_apis/wit/workItems/1` },
    ...children.map((child) => ({ rel: CHILD, url: `${ORGANIZATION}/_apis/wit/workItems/${child}` })),
    { rel: 'ArtifactLink', url: 'vstfs:///Git/Commit/abc' },
  ],
})

/** A work item with some of its fields replaced, a field given undefined taken away. */
const withFields = (base, fields) => ({ ...base, fields: JSON.parse(JSON.stringify({ ...base.fields, ...fields })) })

/** The forge of a design run as the Node hosts build it, on a working copy whose origin is on Azure DevOps and the fake az of the test. */
const azure = (t, { remote = 'https://acme@dev.azure.com/acme/Shop%20Team/_git/payment', ...state } = {}) => {
  const root = tempFolder(t, 'skraft design ')
  const cwd = join(root, 'payment')
  mkdirSync(cwd)
  writeFileSync(join(cwd, 'README.md'), 'hello\n')
  commitAll(cwd)
  git(cwd, 'remote', 'add', 'origin', remote)
  const forge = azFolder(root, { ...SIGNED_IN, ...state })
  const commandRunner = createNodeCommandRunner({ root: cwd, env: { ...envWithPath([forge.path, ...toolFolders()]), ...forge.env } })
  const { architecture } = createForges({ commandRunner })['azure-devops']
  const shown = () => forge.calls().filter((argv) => argv[0] === 'boards').map((argv) => Number(argv.find((arg) => arg.startsWith('--id=')).slice(5)))
  return { root, forge, architecture, shown }
}

/** Why the forge gave no scope, and that nothing az printed is repeated. */
const refusal = (outcome) => {
  assert.doesNotMatch(JSON.stringify(outcome), /SECRET|TF401232/)
  return [outcome.ok, outcome.code, outcome.reason]
}

test('a work item is read with its state, its tags and the repository it belongs to', async (t) => {
  const { forge, architecture } = azure(t, { workItems: {
    42: item(42, 'User Story', { title: 'Pay by card', tags: 'status/ready; area/checkout' }),
    40: item(40, 'Epic', { title: 'Checkout', state: 'New', tags: '' }),
    41: item(41, 'Feature'),
  } })

  assert.deepEqual(await architecture.read(42), { ok: true, issue: {
    number: 42, title: 'Pay by card', url: `${ORGANIZATION}/Shop%20Team/_workitems/edit/42`,
    body: `As a shopper, I pay by card.\n\n## Acceptance criteria\n\n${NO_CRITERIA}`,
    state: 'open', labels: ['status/ready', 'area/checkout'], story: true, forge: 'azure-devops', repository: 'acme/Shop Team/payment',
  } })
  assert.deepEqual(forge.calls().at(-1), ['boards', 'work-item', 'show', '--id=42', '--expand=relations', `--organization=${ORGANIZATION}`, '--detect=false', '--only-show-errors', '--output=json'])

  const epic = (await architecture.read(40)).issue
  assert.deepEqual([epic.title, epic.state, epic.labels, epic.story], ['Checkout', 'open', [], false])
  const feature = (await architecture.read(41)).issue
  assert.deepEqual([feature.labels, feature.story], [[], false])
})

test('a work item is closed once done, completed, closed or removed, whatever the case its process writes the state in', async (t) => {
  const states = ['Closed', 'Done', 'completed', ' Removed ', 'Resolved', 'Active', 'New']
  const { architecture } = azure(t, { workItems: Object.fromEntries(states.map((state, index) => [50 + index, item(50 + index, 'Product Backlog Item', { state })])) })

  const read = []
  for (const index of states.keys()) read.push((await architecture.read(50 + index)).issue.state)

  assert.deepEqual(read, ['closed', 'closed', 'closed', 'closed', 'open', 'open', 'open'])
})

test('a number that names no readable work item gives a reason of the engine\'s own', async (t) => {
  const story = item(42, 'User Story')
  const { forge, architecture } = azure(t, { workItems: {
    7: item(7, 'Task'),
    8: item(8, 'Bug', { project: 'Other' }),
    9: withFields(item(9, 'Issue'), { 'System.State': undefined }),
    10: item(10, 'Requirement', { state: '  ' }),
    11: withFields(item(11, 'User Story'), { 'System.WorkItemType': undefined }),
    12: { ...story, id: 120 },
    13: withFields(item(13, 'User Story'), { 'System.Title': undefined }),
    14: 'not json',
    15: 'null',
  } })
  const unreadable = [false, UNREADABLE, 'Azure DevOps did not return a readable work item.']

  assert.deepEqual(refusal(await architecture.read(404)), [false, UNREADABLE, 'Azure DevOps has no work item of that number, or az may not read it.'])
  assert.deepEqual(refusal(await architecture.read(7)), [false, UNREADABLE, 'The work item is neither a supported story, an Epic nor a Feature.'])
  assert.deepEqual(refusal(await architecture.read(8)), [false, UNREADABLE, 'The work item belongs to another project than the one the Git remote names.'])
  for (const number of [9, 10]) assert.deepEqual(refusal(await architecture.read(number)), [false, UNREADABLE, 'Azure DevOps did not return a readable work item state.'], `work item ${number}`)
  for (const number of [11, 12, 13, 14, 15]) assert.deepEqual(refusal(await architecture.read(number)), unreadable, `work item ${number}`)
  forge.set({ workItemFails: true, workItems: {} })
  assert.deepEqual(refusal(await architecture.read(42)), unreadable)
})

test('a working copy whose remote names no Azure DevOps repository reads no work item', async (t) => {
  const { forge, architecture } = azure(t, { remote: 'https://github.example.com/acme/payment.git', workItems: { 42: item(42, 'User Story') } })

  for (const asked of [architecture.read(42), architecture.descendants(42), architecture.research(42)]) {
    assert.deepEqual(refusal(await asked), [false, UNREADABLE, 'The working copy has no Git remote whose URL names an Azure DevOps organization, project and repository.'])
  }
  assert.deepEqual(forge.calls(), [])
})

test('the stories under an epic are found through its features, closed ones included, and a story is asked for nothing under it', async (t) => {
  const { architecture, shown } = azure(t, { workItems: {
    40: item(40, 'Epic', { children: [41, 44, 45] }),
    41: item(41, 'Feature', { children: [42, 43] }),
    42: item(42, 'User Story', { title: 'Pay by card', children: [90] }),
    43: item(43, 'Product Backlog Item', { title: 'Refund a card', tags: 'status/ready' }),
    44: item(44, 'Issue', { title: 'Pay by transfer', state: 'Closed' }),
    45: item(45, 'Feature', { children: [42, 46] }),
    46: item(46, 'Bug', { title: 'A receipt is sent twice' }),
    90: item(90, 'Task'),
  } })

  const found = await architecture.descendants(40)

  assert.equal(found.ok, true, found.reason)
  assert.deepEqual(found.stories.map(({ number, title, state, labels, story }) => [number, title, state, labels, story]), [
    [44, 'Pay by transfer', 'closed', [], true],
    [42, 'Pay by card', 'open', [], true],
    [43, 'Refund a card', 'open', ['status/ready'], true],
    [46, 'A receipt is sent twice', 'open', [], true],
  ])
  assert.deepEqual(shown(), [40, 41, 44, 45, 42, 43, 46], 'each work item is read once, and the task of a story never')
})

test('an epic or a feature that holds no work item is no story', async (t) => {
  const { architecture } = azure(t, { workItems: {
    40: { ...item(40, 'Epic'), relations: null },
    50: item(50, 'Epic', { children: [51] }), 51: item(51, 'Feature'),
  } })

  assert.deepEqual(await architecture.descendants(40), { ok: true, stories: [] })
  assert.deepEqual(await architecture.descendants(50), { ok: true, stories: [] })
})

test('a hierarchy az does not give, or a work item under the epic that is no story of the project, gives no scope', async (t) => {
  const { architecture } = azure(t, { workItems: {
    40: { ...item(40, 'Epic'), relations: 'none' },
    50: { ...item(50, 'Epic'), relations: [{ rel: CHILD, url: `${ORGANIZATION}/_apis/wit/workItems/abc` }] },
    60: item(60, 'Epic', { children: [61] }), 61: item(61, 'User Story', { project: 'Other' }),
    70: item(70, 'Feature', { children: [71] }), 71: item(71, 'Task'),
    80: item(80, 'Epic', { children: [404] }),
  } })

  for (const epic of [40, 50]) assert.deepEqual(refusal(await architecture.descendants(epic)), [false, UNREADABLE, 'The epic hierarchy could not be read.'], `epic ${epic}`)
  assert.deepEqual(refusal(await architecture.descendants(60)), [false, UNREADABLE, 'The work item belongs to another project than the one the Git remote names.'])
  assert.deepEqual(refusal(await architecture.descendants(70)), [false, UNREADABLE, 'The work item is neither a supported story, an Epic nor a Feature.'])
  assert.deepEqual(refusal(await architecture.descendants(80)), [false, UNREADABLE, 'Azure DevOps has no work item of that number, or az may not read it.'])
})

test('the research an earlier run left is the last comment of the work item that opens with its marker, as written or escaped as HTML', async (t) => {
  const research = (text) => `${RESEARCH_MARKER}\n${text}`
  const escaped = `${RESEARCH_MARKER.replace('<', '&lt;').replace('>', '&gt;')}\nsecond research`
  const comments = [
    { id: 500, text: research('first research') },
    { id: 501, text: 'Thanks.' },
    { id: 502, text: escaped },
    { id: 503, text: `> ${research('quoted in a reply')}` },
  ]

  const paged = azure(t, { pageSize: 2, comments })
  assert.deepEqual(await paged.architecture.research(42), { ok: true, body: escaped })
  const written = azure(t, { comments: comments.slice(0, 2) })
  assert.deepEqual(await written.architecture.research(42), { ok: true, body: research('first research') })

  assert.deepEqual(await azure(t, { comments: [{ id: 500, text: 'Thanks.' }] }).architecture.research(42), { ok: true, body: null })
  assert.deepEqual(await azure(t, {}).architecture.research(42), { ok: true, body: null })

  const unread = [false, UNREADABLE, 'The comments of the work item could not be read.']
  assert.deepEqual(refusal(await azure(t, { comments: [{ text: research('without its id') }] }).architecture.research(42)), unread)
  assert.deepEqual(refusal(await azure(t, { comments, fails: true }).architecture.research(42)), unread)
})

test('the research is kept on the work item through the JSON request az sends, read back at the address az gave, and is the one a later run finds', async (t) => {
  const { root, forge, architecture } = azure(t, { workItems: { 42: item(42, 'User Story') }, comments: [{ id: 500, text: 'Thanks.' }] })
  const body = `${RESEARCH_MARKER}\nA first look.`
  const requestFile = join(root, 'research.json')
  writeFileSync(requestFile, JSON.stringify({ text: body }))
  const url = `${ORGANIZATION}/Shop%20Team/_apis/wit/workItems/42/comments/501`

  assert.equal(architecture.takesRequestFile, true)
  assert.deepEqual(await architecture.keepResearch({ number: 42, marker: RESEARCH_MARKER, url: null, body, bodyFile: join(root, 'research.md'), requestFile }), { ok: true, url })
  assert.deepEqual(forge.writes().map(({ method, text }) => [method, text]), [['POST', body]])
  assert.deepEqual(await architecture.readComment(url), { ok: true, body })
  assert.deepEqual(await architecture.research(42), { ok: true, body })
})
