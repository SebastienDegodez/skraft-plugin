import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { RESEARCH_MARKER } from '../../../../plugins/skraft-framework/engine/domain/architecture/research.mjs'
import { createForges } from '../../../../plugins/skraft-framework/engine/infrastructure/code-host/forges.mjs'
import { createNodeCommandRunner } from '../../../../plugins/skraft-framework/engine/infrastructure/process/node-processes.mjs'
import { designForge, HOST, LOGIN, REPOSITORY } from '../support/design-forge.mjs'

const UNREADABLE = 'forge-unreadable'

/** The forge of a design run as the Node hosts build it, on the working copy and the fake gh of the test. */
const github = (t, options) => {
  const forge = designForge(t, options)
  const { architecture } = createForges({ commandRunner: createNodeCommandRunner({ root: forge.cwd, env: forge.env }) }).github
  return { ...forge, architecture, viewed: () => forge.calls().filter((argv) => argv[1] === 'view').map((argv) => Number(argv[2])) }
}

/** Why the forge gave no scope, and that nothing gh printed is repeated. */
const refusal = (outcome) => {
  assert.doesNotMatch(JSON.stringify(outcome), /SECRET|GraphQL/)
  return [outcome.ok, outcome.code, outcome.reason]
}

test('a story is read with its state, its labels and the repository it belongs to', async (t) => {
  const { architecture } = github(t, { issues: {
    42: { title: 'Pay by card', body: 'AC-1: the receipt is visible.', labels: ['status/ready', 'area/checkout'] },
    43: { state: 'CLOSED' },
  } })

  assert.deepEqual(await architecture.read(42), { ok: true, issue: {
    number: 42, title: 'Pay by card', url: `https://${HOST}/${REPOSITORY}/issues/42`, body: 'AC-1: the receipt is visible.',
    state: 'open', labels: ['status/ready', 'area/checkout'], story: true, forge: 'github', repository: `${HOST}/${REPOSITORY}`,
  } })
  const { issue: closed } = await architecture.read(43)
  assert.deepEqual([closed.state, closed.labels, closed.body], ['closed', [], ''])
})

test('the repository of a story is named without its host on github.com, and is the upstream one in a clone of a fork', async (t) => {
  const hosted = github(t, { origin: 'git@GitHub.com:Acme/Payment.git' })
  hosted.also('GitHub.com/Acme/Payment', { 42: {} })
  assert.equal((await hosted.architecture.read(42)).issue.repository, 'Acme/Payment')

  const fork = github(t, { origin: `https://${HOST}/sebastien/payment.git`, upstream: `https://${HOST}/${REPOSITORY}.git`, issues: { 42: {} } })
  assert.equal((await fork.architecture.read(42)).issue.repository, `${HOST}/${REPOSITORY}`)
})

test('a number that names no readable issue of the repository gives a reason of the engine\'s own', async (t) => {
  const printed = (number, labels) => JSON.stringify({ title: 'Card checkout', url: `https://${HOST}/${REPOSITORY}/issues/${number}`, body: '', state: 'OPEN', labels })
  const { architecture, set } = github(t, { issues: {
    7: { pull: true }, 8: { state: 'MERGED' }, 9: { number: 90 }, 10: 'not json', 11: { title: null },
    12: printed(12, null), 13: printed(13, [{ id: 'L_1' }]), 14: 'null', 15: { body: null }, 16: printed(16, []),
  } })
  const unreadable = [false, UNREADABLE, 'GitHub did not return a readable issue.']

  assert.deepEqual(refusal(await architecture.read(404)), [false, UNREADABLE, 'GitHub has no issue of that number in the repository.'])
  assert.deepEqual(refusal(await architecture.read(7)), [false, UNREADABLE, 'The number names a pull request, not an issue.'])
  for (const number of [8, 9, 10, 11, 12, 13, 14, 15]) assert.deepEqual(refusal(await architecture.read(number)), unreadable, `issue ${number}`)
  assert.equal((await architecture.read(16)).ok, true)
  set({ fails: ['view'] })
  assert.deepEqual(refusal(await architecture.read(7)), unreadable)
})

test('a working copy whose remote names no repository reads no issue', async (t) => {
  const { architecture, calls } = github(t, { origin: '/srv/git/payment.git', issues: { 42: {} } })

  for (const asked of [architecture.read(42), architecture.descendants(42), architecture.research(42)]) {
    assert.deepEqual(refusal(await asked), [false, UNREADABLE, 'The working copy has no Git remote whose URL names a host and a repository.'])
  }
  assert.deepEqual(calls().filter((argv) => argv[0] !== 'repo'), [])
})

test('the stories under an epic are found however deep, closed ones included, each issue read once', async (t) => {
  const { architecture, viewed } = github(t, { issues: {
    40: { title: 'Checkout', children: [41, 44, 45] },
    41: { title: 'Card', children: [42, 43] },
    42: { title: 'Pay by card' },
    43: { title: 'Refund a card', labels: ['status/ready'] },
    44: { title: 'Pay by transfer', state: 'CLOSED' },
    45: { title: 'Receipts', children: [42, 46] },
    46: { title: 'Send a receipt' },
  } })

  const found = await architecture.descendants(40)

  assert.equal(found.ok, true, found.reason)
  assert.deepEqual(found.stories.map(({ number, title, state, labels, story }) => [number, title, state, labels, story]), [
    [44, 'Pay by transfer', 'closed', [], true],
    [42, 'Pay by card', 'open', [], true],
    [43, 'Refund a card', 'open', ['status/ready'], true],
    [46, 'Send a receipt', 'open', [], true],
  ])
  assert.deepEqual(viewed(), [40, 41, 44, 45, 42, 43, 46])
})

test('a sub-issue is of the repository whatever the case the Git remote and the forge write its name in', async (t) => {
  const numbers = async (found) => (await found).stories?.map((story) => story.number)
  const lower = github(t, { issues: { 40: { children: [{ number: 42, repository_url: `https://${HOST}/api/v3/repos/Acme/Payment` }] }, 42: {} } })
  assert.deepEqual(await numbers(lower.architecture.descendants(40)), [42])

  const upper = github(t, { origin: 'git@github.com:Acme/Payment.git' })
  upper.also('github.com/Acme/Payment', { 40: { children: [{ number: 42, repository_url: 'https://api.github.com/repos/acme/payment' }] }, 42: {} })
  assert.deepEqual(await numbers(upper.architecture.descendants(40)), [42])
})

test('an issue that has no sub-issue has no story under it', async (t) => {
  const { architecture } = github(t, { issues: { 40: {} } })

  assert.deepEqual(await architecture.descendants(40), { ok: true, stories: [] })
})

test('an epic too wide, an issue of another repository under it or a hierarchy gh does not list give no scope', async (t) => {
  const elsewhere = { number: 43, repository_url: `https://${HOST}/api/v3/repos/acme/billing` }
  const { architecture, set, viewed } = github(t, { issues: {
    40: { children: [41, 404] }, 41: {},
    50: { children: [51, elsewhere] }, 51: {}, 43: {},
    60: { children: Array.from({ length: 1000 }, (_, index) => 1001 + index) },
    70: { children: [{ repository_url: `https://${HOST}/api/v3/repos/${REPOSITORY}` }] },
  } })

  assert.deepEqual(refusal(await architecture.descendants(40)), [false, UNREADABLE, 'GitHub has no issue of that number in the repository.'])
  assert.deepEqual(refusal(await architecture.descendants(50)), [false, UNREADABLE, 'An issue under the epic belongs to another repository than the one the Git remote names; a design run reads one repository.'])
  assert.deepEqual(refusal(await architecture.descendants(60)), [false, UNREADABLE, 'The epic exceeds the 1000-item discovery limit.'])
  assert.deepEqual(viewed().filter((number) => number > 1000), [], 'no issue of an epic too wide is read')
  assert.deepEqual(refusal(await architecture.descendants(70)), [false, UNREADABLE, 'The epic hierarchy could not be read.'])
  set({ fails: ['sub_issues'] })
  assert.deepEqual(refusal(await architecture.descendants(40)), [false, UNREADABLE, 'The epic hierarchy could not be read.'])
})

test('the research an earlier run left is the last comment of the signed-in user that opens with its marker', async (t) => {
  const research = (text) => `${RESEARCH_MARKER}\n${text}`
  const { architecture, set } = github(t, { issues: {
    42: { comments: [
      { by: 'renovate[bot]', body: research('someone else\'s') },
      { by: LOGIN, body: research('first research') },
      { by: LOGIN, body: research('second research') },
      { by: LOGIN, body: `> ${research('quoted in a reply')}` },
      { by: 'camille', body: research('a later comment of someone else') },
    ] },
    43: { comments: [{ by: LOGIN, body: 'Thanks.' }, { by: 'camille', body: research('not ours') }] },
    44: {},
  } })

  assert.deepEqual(await architecture.research(42), { ok: true, body: research('second research') })
  assert.deepEqual(await architecture.research(43), { ok: true, body: null })
  assert.deepEqual(await architecture.research(44), { ok: true, body: null })

  const unread = [false, UNREADABLE, 'The comments of the issue could not be read.']
  set({ fails: ['comments'] })
  assert.deepEqual(refusal(await architecture.research(42)), unread)
  set({ fails: [], login: null })
  assert.deepEqual(refusal(await architecture.research(42)), unread)
})

test('in a clone of a fork, the research is kept, rewritten and found again on the repository the issue is read on, never on the fork', async (t) => {
  const FORK = `${HOST}/sebastien/payment`
  const onTheFork = `${RESEARCH_MARKER}\nleft on the fork`
  const fork = github(t, { origin: `https://${FORK}.git`, upstream: `https://${HOST}/${REPOSITORY}.git`, issues: { 42: {} } })
  fork.also(FORK, { 42: { comments: [{ by: LOGIN, body: onTheFork }] } })
  /** Keeps a research on the issue, from the file a run writes it in. @param {string} text @param {string | null} url */
  const keep = (text, url) => {
    const body = `${RESEARCH_MARKER}\n${text}`
    writeFileSync(join(fork.root, 'research.md'), body)
    return fork.architecture.keepResearch({ number: 42, marker: RESEARCH_MARKER, url, body, bodyFile: join(fork.root, 'research.md'), requestFile: '' })
  }

  assert.deepEqual(await fork.architecture.research(42), { ok: true, body: null })

  const kept = await keep('a first look', null)
  assert.deepEqual(kept, { ok: true, url: `https://${HOST}/${REPOSITORY}/issues/42#issuecomment-42001` })
  assert.deepEqual(await fork.architecture.readComment(kept.url), { ok: true, body: `${RESEARCH_MARKER}\na first look` })
  assert.deepEqual(await keep('a second look', kept.url), kept)
  // A reply that quotes the research is no research: the comment that opens with the marker is the one rewritten.
  const reply = { by: LOGIN, body: `> ${RESEARCH_MARKER}\n> a second look\n\nAgreed.` }
  fork.also(`${HOST}/${REPOSITORY}`, { 42: { comments: [...fork.comments(42), reply] } })
  assert.deepEqual(await keep('a third look', null), kept)

  assert.deepEqual(fork.comments(42), [{ by: LOGIN, body: `${RESEARCH_MARKER}\na third look` }, reply])
  assert.deepEqual(fork.comments(42, FORK), [{ by: LOGIN, body: onTheFork }])
  assert.deepEqual(await fork.architecture.research(42), { ok: true, body: `${RESEARCH_MARKER}\na third look` })
  assert.equal(fork.architecture.takesRequestFile, false)
})
