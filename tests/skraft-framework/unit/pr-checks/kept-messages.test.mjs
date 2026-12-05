import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkDeps } from './support.mjs'
import { createKeptMessages } from '../../../../plugins/skraft-framework/engine/application/review/kept-messages-usecase.mjs'

const SQUASH_TITLE = { squash: true, merge: false, rebase: false, squashTitle: 'PR_TITLE', squashMessage: 'BLANK', mergeTitle: 'MERGE_MESSAGE', mergeMessage: 'PR_TITLE' }
const FORK = { squash: true, merge: true, rebase: true, squashTitle: 'COMMIT_OR_PR_TITLE', squashMessage: 'COMMIT_MESSAGES', mergeTitle: 'MERGE_MESSAGE', mergeMessage: 'PR_TITLE' }
const commit = (n, subject, body = '', parents = 1) => ({ sha: `${n}`.repeat(40).slice(0, 40), subject, body, parents })

/** A pull request as the forge gives it, with its repository's merge settings; or a text, the reason it cannot be read. */
const pullRequest = (given) => {
  const deps = checkDeps()
  const asked = []
  deps.forges.github.codeHost = { mergeMessages: async (number) => {
    asked.push(number)
    return typeof given === 'string' ? { ok: false, reason: given } : { ok: true, title: '', body: '', commits: [], ...given }
  } }
  return { asked, check: (request = { pullRequest: 57 }) => createKeptMessages(deps).check(request) }
}

const judged = (outcome) => outcome.messages.map(({ from, subject, verdict }) => `${from} | ${subject} | ${verdict}`)

test('a repository that squashes with the title of the pull request keeps that title alone: a feat that cites no issue fails, its commits are not read', async () => {
  const { asked, check } = pullRequest({ settings: SQUASH_TITLE, title: 'feat(cart): pay a basket', commits: [commit(1, 'wip'), commit(2, 'more wip')] })
  const outcome = await check()
  assert.deepEqual([outcome.ok, outcome.code, outcome.reason, asked], [false, 'messages-not-kept-right', 'a message the merge keeps does not follow the convention: see the summary', [57]])
  assert.deepEqual(judged(outcome), ['the title of the pull request | feat(cart): pay a basket | issue-reference-missing'])
  assert.equal(outcome.summary, [
    '## skraft: the messages the merge keeps',
    '',
    'The repository merges by squash, titled by the pull request. Each message the merge keeps follows `type(scope): subject`, and a `feat` or a `fix` cites its issue (`#12`, `GH-12` or its URL).',
    '',
    '| Kept from | Message | Verdict |',
    '| --- | --- | --- |',
    '| the title of the pull request | feat(cart): pay a basket | cites no issue |',
    '',
  ].join('\n'))
  const cited = await pullRequest({ settings: SQUASH_TITLE, title: 'feat(cart)!: pay a basket (#42)' }).check()
  assert.deepEqual([cited.ok, judged(cited)], [true, ['the title of the pull request | feat(cart)!: pay a basket (#42) | ok']])
})

test('a squash keeps the body the repository chooses: the issue may be cited there', async () => {
  const body = { ...SQUASH_TITLE, squashMessage: 'PR_BODY' }
  assert.equal((await pullRequest({ settings: body, title: 'fix: refuse an empty basket', body: 'Closes https://github.com/acme/shop/issues/7' }).check()).ok, true)
  assert.equal((await pullRequest({ settings: SQUASH_TITLE, title: 'fix: refuse an empty basket', body: 'Closes #7' }).check()).ok, false)
  const commits = { ...SQUASH_TITLE, squashMessage: 'COMMIT_MESSAGES' }
  assert.equal((await pullRequest({ settings: commits, title: 'fix: refuse an empty basket', commits: [commit(1, 'test: an empty basket', 'Refs: GH-7')] }).check()).ok, true)
})

test('a squash titled by the commit or the pull request keeps the commit\'s message when there is one commit, the title of the pull request otherwise', async () => {
  const squashOnly = { ...FORK, merge: false, rebase: false }
  const one = await pullRequest({ settings: squashOnly, title: '[EP-001] Design the examples', commits: [commit(1, 'docs(epic-1): design epic-1')] }).check()
  assert.deepEqual([one.ok, judged(one)], [true, [`commit 1111111 | docs(epic-1): design epic-1 | ok`]])
  const two = await pullRequest({ settings: squashOnly, title: '[EP-001] Design the examples', commits: [commit(1, 'chore: create the folders'), commit(2, 'docs(epic-1): design epic-1')] }).check()
  assert.deepEqual([two.ok, judged(two)], [false, ['the title of the pull request | [EP-001] Design the examples | not-conventional']])
  assert.match(two.summary, /\nThe repository merges by squash, titled by its commit when the pull request has one, by the pull request otherwise\. /)
  assert.match(two.summary, /\| the title of the pull request \| \[EP-001\] Design the examples \| does not follow `type\(scope\): subject` \|/)
})

test('a repository that rebases, or merges with a merge commit, keeps every commit: each one is judged, a merge of the branch is not, and a merge titled by the pull request judges its title', async () => {
  const commits = [commit(1, 'test(cart): a basket is paid', 'Refs #42'), commit(2, 'Merge branch \'main\' into cart', '', 2), commit(3, 'feat: pay a basket'), commit(4, 'update stuff')]
  const rebased = await pullRequest({ settings: { ...FORK, squash: false, merge: false }, title: 'whatever', commits }).check()
  assert.deepEqual(judged(rebased), ['commit 1111111 | test(cart): a basket is paid | ok', 'commit 3333333 | feat: pay a basket | issue-reference-missing', 'commit 4444444 | update stuff | not-conventional'])
  assert.match(rebased.summary, /\nThe repository merges by rebase\. /)
  const merged = await pullRequest({ settings: { ...FORK, squash: false, rebase: false, mergeTitle: 'PR_TITLE' }, title: 'whatever', commits: commits.slice(0, 1) }).check()
  assert.deepEqual(judged(merged), ['the title of the pull request | whatever | not-conventional', 'commit 1111111 | test(cart): a basket is paid | ok'])
  const byGitHub = await pullRequest({ settings: { ...FORK, squash: false, rebase: false }, title: 'whatever', commits: commits.slice(0, 1) }).check()
  assert.deepEqual(judged(byGitHub), ['commit 1111111 | test(cart): a basket is paid | ok'])
  const mergeBody = (mergeMessage) => pullRequest({ settings: { ...FORK, squash: false, rebase: false, mergeTitle: 'PR_TITLE', mergeMessage }, title: 'feat: pay', body: 'Closes #4' }).check()
  assert.deepEqual([(await mergeBody('PR_BODY')).ok, (await mergeBody('BLANK')).ok, (await mergeBody('PR_TITLE')).ok], [true, false, false])
  const all = await pullRequest({ settings: FORK, title: 'feat: pay (#42)', commits }).check()
  assert.deepEqual(judged(all), ['the title of the pull request | feat: pay (#42) | ok', 'commit 1111111 | test(cart): a basket is paid | ok', 'commit 3333333 | feat: pay a basket | issue-reference-missing', 'commit 4444444 | update stuff | not-conventional'])
  assert.match(all.summary, /\nThe repository merges by squash, titled by its commit when the pull request has one, by the pull request otherwise; by a merge commit, titled by GitHub; by rebase\. /)
  // A title two ways keep is judged once, and comes first, before the commit a squash keeps.
  const twice = await pullRequest({ settings: { ...SQUASH_TITLE, merge: true, mergeTitle: 'PR_TITLE' }, title: 'docs: pay | refund', commits: commits.slice(0, 1) }).check()
  assert.deepEqual(judged(twice), ['the title of the pull request | docs: pay | refund | ok', 'commit 1111111 | test(cart): a basket is paid | ok'])
  assert.match(twice.summary, /\n\| the title of the pull request \| docs: pay \\\| refund \| ok \|\n/)
  const first = await pullRequest({ settings: { ...FORK, rebase: false, mergeTitle: 'PR_TITLE' }, title: 'docs: pay', commits: commits.slice(0, 1) }).check()
  assert.deepEqual(judged(first).map((row) => row.split(' | ')[0]), ['the title of the pull request', 'commit 1111111'])
})

test('every type of the convention is known; a docs, a chore or a test cites no issue; an HTML entity is no issue', async () => {
  const titles = ['docs: explain the basket', 'chore(deps): bump', 'build: x', 'ci: x', 'style: x', 'perf: x', 'refactor: x', 'revert: x', 'test: x', 'fix(api): x GH-3', 'feature: pay', 'feat:pay', 'Feat: pay', 'fix: escape &#39; quotes']
  const verdicts = []
  for (const title of titles) verdicts.push(judged(await pullRequest({ settings: SQUASH_TITLE, title }).check())[0].split(' | ')[2])
  assert.deepEqual(verdicts, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'not-conventional', 'not-conventional', 'not-conventional', 'issue-reference-missing'])
})

test('a pull request the forge does not give, or that is no number, is no check', async () => {
  assert.deepEqual(await pullRequest('GitHub did not return pull request #57.').check(), { ok: false, code: 'pull-request-unreadable', reason: 'GitHub did not return pull request #57.' })
  for (const pullRequestNumber of [0, -1, 1.5, '57', null]) {
    const { asked, check } = pullRequest({ settings: SQUASH_TITLE })
    assert.deepEqual(await check({ pullRequest: pullRequestNumber }), { ok: false, code: 'invalid-request', reason: 'a check takes the number of the pull request' }, String(pullRequestNumber))
    assert.deepEqual(asked, [])
  }
  assert.equal((await pullRequest({ settings: SQUASH_TITLE }).check({ pullRequest: 57, title: 'x' })).code, 'invalid-request')
})
