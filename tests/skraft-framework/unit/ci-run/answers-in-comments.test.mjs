import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, delivered, lightDesigner, MAP, MERGED_MAP } from '../delivery-run/support.mjs'
import { createCommentAnswer } from '../../../../plugins/skraft-framework/engine/application/decisions/comment-answer-usecase.mjs'
import { createQuestionComments } from '../../../../plugins/skraft-framework/engine/application/publish/question-comments-usecase.mjs'
import { runCli } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'

const NEW_ADR = 'docs/adr/adr-002-card-payments.md'
const PROPOSED = '---\nstatus: Proposed\nratified_by: null\ndecision: Charge cards through the payment gateway\n---\n\n# Card payments\n\n**Status:** Proposed\n'
const citing = (header) => ({ ...header, adrs: [NEW_ADR], criteria: [{ id: 'AC-1', components: ['api'], adrs: [NEW_ADR] }] })

/** A CI delivery of story 42 that waits for a design, its question asked on the story; maintainer may write to the repository, reader may not. */
const askedDelivery = async () => {
  const delivery = await delivered({ [MAP]: MERGED_MAP }, { tracked: ['README.md', BRIEF], mode: 'ci', ...PUBLISHING, agents: [lightDesigner({ header: citing, files: { [NEW_ADR]: PROPOSED } })] })
  delivery.host.codeHost.permissions = { maintainer: 'write', owner: 'admin', reader: 'read' }
  assert.equal((await createQuestionComments(delivery.deps).follow()).on, 'issue')
  return { ...delivery, reply: (author, body) => createCommentAnswer(delivery.deps).answer({ author, body }) }
}

const answers = (host) => host.events().filter(({ type }) => type === 'question.answered').map(({ key, answer, reason, by, author }) => [key, answer, reason, by, author])

test('a reply in a comment answers the question the run waits on when its author may write to the repository: the answer is recorded as theirs, and its comment then says so', async () => {
  const delivery = await askedDelivery()

  assert.deepEqual(await delivery.reply('maintainer', '/skraft-answer continue'), { ok: true, slug: 'issue-42', key: 'design_wait-1', code: null, reason: 'issue-42: design_wait-1 answered CONTINUE; run the pipeline again to go on' })

  assert.deepEqual(answers(delivery.host), [['design_wait-1', 'CONTINUE', null, 'pr-comment', 'maintainer']])
  assert.equal((await delivery.run()).code, 'light-design-review')
  await createQuestionComments(delivery.deps).follow()
  assert.match(delivery.host.codeHost.comments[0].body, /^\*\*Recorded answer, from maintainer:\*\* `CONTINUE`$/m)
})

test('a refusal takes its corrections after it, on its line or the next ones, or as the reason of the JSON form; a key names the question a reply answers', async () => {
  for (const body of ['/skraft-answer light_design_review-1 revise\nCharge the card once,\nnot twice.', '/skraft-answer {"key":"light_design_review-1","answer":"revise","reason":"Charge the card once, not twice."}']) {
    const delivery = await askedDelivery()
    await delivery.reply('owner', '/skraft-answer CONTINUE')
    await delivery.run()

    assert.equal((await delivery.reply('maintainer', body)).ok, true, body)

    assert.deepEqual(answers(delivery.host).at(-1), ['light_design_review-1', 'REVISE', 'Charge the card once, not twice.', 'pr-comment', 'maintainer'], body)
  }
})

test('a reply records nothing unless it is one, from someone the forge says may write to the repository, to a question the run waits on', async () => {
  const delivery = await askedDelivery()
  const calls = () => delivery.host.codeHost.calls.filter((call) => call.startsWith('permission '))

  assert.deepEqual(await delivery.reply('maintainer', 'Looks good to me, continue'), { ok: false, slug: null, key: null, code: 'not-an-answer', reason: 'a reply is /skraft-answer, then one option, or one JSON object such as {"key":"…","answer":"…"}' })
  assert.deepEqual(calls(), [])
  assert.deepEqual(await delivery.reply('reader', '/skraft-answer CONTINUE'), { ok: false, slug: 'issue-42', key: 'design_wait-1', code: 'not-a-writer', reason: 'reader has no write access to the repository, so the reply is not recorded' })
  assert.deepEqual(await delivery.reply('stranger', '/skraft-answer CONTINUE'), { ok: false, slug: 'issue-42', key: 'design_wait-1', code: 'writer-unverifiable', reason: 'the forge cannot tell whether stranger has write access, so the reply is not recorded' })
  assert.equal((await delivery.reply('maintainer', '/skraft-answer MAYBE')).code, 'invalid-answer')
  assert.deepEqual(answers(delivery.host), [])
})

/** `skraft ci reply` as a CI job runs it, the comment saved at a path of the runner. @param {any} delivery @param {string[]} args @param {Record<string, string>} saved */
const ciReply = async (delivery, args, saved) => {
  const out = []
  const err = []
  const services = { pluginVersion: () => '2.0.0', workingCopyName: () => 'work', adapters: () => delivery.deps, command: () => 'skraft', confirm: async () => null, readFile: async (path) => saved[path] ?? null }
  const code = await runCli(['ci', 'reply', ...args], /** @type {any} */ (services), { out: (line) => out.push(line), err: (line) => err.push(line) })
  return { code, out: out.join('\n'), err: err.join('\n') }
}

test('skraft ci reply records the comment a CI job saved, as its author\'s, and fails the job on a reply it does not record', async () => {
  const delivery = await askedDelivery()
  const saved = { '/runner/temp/comment.md': '/skraft-answer CONTINUE', '/runner/temp/other.md': '/skraft-answer CONTINUE' }

  assert.deepEqual(await ciReply(delivery, ['--author', 'reader', '--comment-file', '/runner/temp/other.md'], saved), { code: 1, out: 'skraft issue-42: refused (not-a-writer) — reader has no write access to the repository, so the reply is not recorded', err: '' })
  assert.deepEqual(await ciReply(delivery, ['--author', 'maintainer', '--comment-file', '/runner/temp/missing.md'], saved), { code: 1, out: 'skraft: refused (comment-unreadable) — the comment file cannot be read', err: '' })
  assert.equal((await ciReply(delivery, ['--author', 'maintainer'], saved)).code, 2)
  assert.deepEqual(answers(delivery.host), [])

  assert.deepEqual(await ciReply(delivery, ['--author', 'maintainer', '--comment-file', '/runner/temp/comment.md'], saved), { code: 0, out: 'skraft issue-42: answered — issue-42: design_wait-1 answered CONTINUE; run the pipeline again to go on', err: '' })
  assert.deepEqual(answers(delivery.host), [['design_wait-1', 'CONTINUE', null, 'pr-comment', 'maintainer']])
})
