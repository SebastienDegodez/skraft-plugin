import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { architect, designHost, PUBLISHING } from '../design-run/support.mjs'
import { createCommentAnswer } from '../../../../plugins/skraft-framework/engine/application/decisions/comment-answer-usecase.mjs'
import { createQuestionComments } from '../../../../plugins/skraft-framework/engine/application/publish/question-comments-usecase.mjs'

const Q1 = { id: 'Q1', issue: 42, criterion: 'AC-1', question: 'How is the receipt proved in this slice?',
  options: [{ id: 'A', label: 'Through the HTTP entry point', consequence: 'The browser proof waits for the UI story.' }, { id: 'B', label: 'Through the page', consequence: 'The slice holds the page.' }], assumption: 'A' }
const ASKED = ['The solution architect left 1 question(s) for a person; answer each by its id with one of its options, or with your own words; STOP ends the run.',
  'Q1 (#42 AC-1): How is the receipt proved in this slice?', '  A: Through the HTTP entry point — The browser proof waits for the UI story.', '  B: Through the page — The slice holds the page.', '  Assumed meanwhile: A'].join('\n')

/** A design of story 42 whose architect leaves one open question, then none once answered. @param {string | undefined} mode */
const designed = async (mode) => {
  const design = designHost(PUBLISHING)
  await design.start({ issue: 42, ...(mode ? { mode } : {}) })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect({ questions: [Q1] })(design.host), architect({ questions: [] })(design.host))
  return { ...design, outcome: await design.run() }
}

const architects = (host) => host.agentRunner.dispatches.filter(({ agent: name }) => name === 'solution-architect')

test('in CI the open questions the architect left wait on a person before the review; the answers run the design again, then the review reads it', async () => {
  const { host, outcome, decide, run } = await designed('ci')

  assert.deepEqual([outcome.status, outcome.code], ['waiting', 'architecture-questions'])
  const [question] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-questions')
  assert.deepEqual([question.step, question.text, question.questions], ['open_questions', ASKED, [Q1]])
  assert.deepEqual(host.agentRunner.reviewed(), [])

  assert.equal((await decide({ key: question.key, answer: 'ANSWERED' })).code, 'invalid-answer')
  assert.equal((await decide({ key: question.key, answer: '{"Q1":"b"}' })).ok, true)
  const done = await run()

  assert.equal(done.status, 'done', done.reason)
  assert.equal(architects(host).length, 2)
  assert.match(architects(host)[1].prompt, /Q1 \(#42 AC-1\): B — Through the page/)
  assert.equal(await host.tracking.read('issue-42', 'details/open-questions.json'), '[]')
})

test('a developer\'s design asks no open question in a batch: its architect is asked to block a story instead', async () => {
  const { host, outcome } = await designed(undefined)

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-questions'), [])
  assert.equal(architects(host).length, 1)
})

test('answers that leave a question out, or name one the run did not ask, are refused naming it; STOP ends the design', async () => {
  const { host, decide, run } = await designed('ci')
  const [question] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-questions')

  assert.match((await decide({ key: question.key, answer: '{"Q2":"A"}' })).reason, /^no open question has the id Q2/)
  assert.match((await decide({ key: question.key, answer: '{}' })).reason, /^Q1 has no answer/)
  assert.equal((await decide({ key: question.key, answer: 'stop' })).ok, true)
  assert.equal((await run()).code, 'stopped')
})

test('in a comment the open questions read as a table of options, the assumed one marked, and a reply of one line per question answers them', async () => {
  const design = await designed('ci')
  const { host, deps } = design
  host.codeHost.permissions = { maintainer: 'write' }

  await createQuestionComments(deps).follow()

  const [comment] = host.codeHost.pullRequestComments.length > 0 ? host.codeHost.pullRequestComments : host.codeHost.comments
  assert.ok(comment.body.includes(['#### Q1 · #42 · AC-1', '', 'How is the receipt proved in this slice?', '', '| Option | Choice | Consequence |', '| --- | --- | --- |',
    '| `A` *(assumed meanwhile)* | Through the HTTP entry point | The browser proof waits for the UI story. |', '| `B` | Through the page | The slice holds the page. |'].join('\n')), comment.body)
  assert.ok(comment.body.includes('**Reply in one comment, one line per question:**\n```text\n/skraft-answer\nQ1: <option or your words>\n```'), comment.body)

  assert.equal((await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer\nQ1: b' })).ok, true)
  const [answered] = host.events().filter(({ type }) => type === 'question.answered')
  assert.deepEqual([answered.answer, answered.reason, answered.author], ['ANSWERED', 'Q1 (#42 AC-1): B — Through the page', 'maintainer'])
})
