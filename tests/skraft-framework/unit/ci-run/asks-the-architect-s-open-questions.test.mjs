import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent } from '../support/pipeline-host.mjs'
import { architect, designAttempts, designHost, PUBLISHING } from '../design-run/support.mjs'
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
  assert.ok(host.codeHost.pullRequests.at(-1).body.includes('- Answered (key `open_questions-1`): ANSWERED — Q1 (#42 AC-1): B — Through the page\n'), host.codeHost.pullRequests.at(-1).body)
})

test('open questions that offer one option, assume none of theirs or ask of a story outside the pass are refused naming the file and the rule', async () => {
  const malformed = [{ ...Q1, options: Q1.options.slice(0, 1) }, { ...Q1, id: 'Q2', assumption: 'MAYBE' }, { ...Q1, id: 'Q3', issue: 43 }, { ...Q1, id: 'Q3' }]
  const design = designHost(PUBLISHING)
  await design.start({ issue: 42, mode: 'ci' })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect({ questions: malformed })(design.host), architect({ questions: [] })(design.host))
  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(designAttempts(design.host)[0], [1, 'failed', 'design-records', [
    'details/open-questions.json: Q1: it offers at least two options.',
    'details/open-questions.json: Q2: its assumption is the id of one of its options.',
    'details/open-questions.json: Q3: its issue is one of this pass\'s stories.',
    'details/open-questions.json: question ids are unique.',
  ]])
})

test('a developer\'s design asks no open question in a batch: its architect is asked to block a story instead', async () => {
  const { host, outcome } = await designed(undefined)

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-questions'), [])
  assert.equal(architects(host).length, 1)
})

test('answers that leave a question out, or name one the run did not ask, are refused naming it, also in a comment, which no interpreter reads then; STOP ends the design', async () => {
  const { host, deps, decide, run } = await designed('ci')
  const [question] = host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-questions')
  host.codeHost.permissions = { maintainer: 'write' }

  assert.match((await decide({ key: question.key, answer: '{"Q2":"A"}' })).reason, /^no open question has the id Q2/)
  assert.match((await decide({ key: question.key, answer: '{}' })).reason, /^Q1 has no answer/)
  for (const body of ['/skraft-answer\nQ1: b\nQ2: A', '/skraft-answer {"Q1":"b","Q2":"A"}']) {
    const refused = await createCommentAnswer(deps).answer({ author: 'maintainer', body })
    assert.deepEqual([refused.ok, refused.code], [false, 'invalid-answer'], body)
    assert.match(refused.reason, /^no open question has the id Q2/, body)
  }
  assert.deepEqual(host.events().filter(({ type }) => type === 'reply.received' || type === 'question.answered'), [])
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

/** An interpreter that answers with that text. @param {string} text */
const interpreter = (text) => () => async () => ({ ok: true, text })

test('a reply in a comment may also answer the open questions as one JSON object, by their ids, its key given or not', async () => {
  for (const body of ['/skraft-answer {"Q1":"b"}', '/skraft-answer {"key":"open_questions-1","answer":{"Q1":"b"}}']) {
    const { host, deps } = await designed('ci')
    host.codeHost.permissions = { maintainer: 'write' }

    assert.equal((await createCommentAnswer(deps).answer({ author: 'maintainer', body })).ok, true, body)
    const [answered] = host.events().filter(({ type }) => type === 'question.answered')
    assert.deepEqual([answered?.answer, answered?.reason], ['ANSWERED', 'Q1 (#42 AC-1): B — Through the page'], body)
  }
})

test('a reply in a writer\'s own words is kept for the reply interpreter, whose reading answers every question once the run resumes', async () => {
  const design = await designed('ci')
  const { host, deps, run } = design
  host.codeHost.permissions = { maintainer: 'write' }

  assert.deepEqual(await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer Prove the receipt on the page itself.' }),
    { ok: true, slug: 'issue-42', key: 'open_questions-1', code: 'reply-to-interpret', reason: 'open_questions-1: the reply interpreter reads the reply when the run resumes' })
  host.agentRunner.behaviours.splice(0, 0, interpreter('Q1 is about the page.\n```json\n{"Q1": "b"}\n```')(host))
  const done = await run()

  assert.equal(done.status, 'done', done.reason)
  const [dispatch] = host.agentRunner.dispatches.filter(({ agent: name }) => name === 'reply-interpreter')
  assert.match(dispatch.prompt, /^> Prove the receipt on the page itself\.$/m)
  assert.match(dispatch.prompt, /^- Q1: How is the receipt proved in this slice\?$/m)
  const [answered] = host.events().filter(({ type }) => type === 'question.answered')
  assert.deepEqual([answered.answer, answered.reason, answered.by, answered.author], ['ANSWERED', 'Q1 (#42 AC-1): B — Through the page', 'interpreted', 'maintainer'])
})

test('a reply the interpreter cannot read, or reads as a STOP, answers nothing: the question still waits on a person', async () => {
  for (const text of ['```json\n{"unclear": "Q1: the reply names no way to prove the receipt"}\n```', '```json\n"STOP"\n```', 'I cannot tell.']) {
    const design = await designed('ci')
    const { host, deps, run } = design
    host.codeHost.permissions = { maintainer: 'write' }
    await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer do what you think is best' })
    host.agentRunner.behaviours.splice(0, 0, interpreter(text)(host))

    const still = await run()

    assert.equal(still.code, 'architecture-questions', text)
    assert.deepEqual(host.events().filter(({ type }) => type === 'question.answered'), [])
    assert.equal(host.events().filter(({ type }) => type === 'reply.uninterpretable').length, 1, text)
    // The same reply is never read twice.
    await run()
    assert.equal(host.agentRunner.dispatches.filter(({ agent: name }) => name === 'reply-interpreter').length, 1)
  }
})

test('the pull request of a CI design tells who answered what, and each reply the interpreter read or could not read', async () => {
  const design = await designed('ci')
  const { host, deps, run } = design
  host.codeHost.permissions = { maintainer: 'write', reviewer: 'write' }
  await createCommentAnswer(deps).answer({ author: 'reviewer', body: '/skraft-answer whatever suits' })
  host.agentRunner.behaviours.splice(0, 0, interpreter('```json\n{"unclear": "Q1: no way to prove the receipt is named"}\n```')(host))
  await run()
  await createCommentAnswer(deps).answer({ author: 'maintainer', body: '/skraft-answer Prove it on the page.' })
  host.agentRunner.behaviours.splice(0, 0, interpreter('```json\n{"Q1": "b"}\n```')(host))

  assert.equal((await run()).status, 'done')

  const decisions = host.codeHost.pullRequests.at(-1).body.split('\n').filter((line) => /^- (Answered|@)/.test(line))
  assert.deepEqual(decisions, [
    '- Answered by maintainer (key `open_questions-1`): ANSWERED — Q1 (#42 AC-1): B — Through the page',
    '- @reviewer\'s reply could not be read: Q1: no way to prove the receipt is named. Reply again with one line per question, such as Q1: B',
    '- @maintainer\'s reply, as the engine read it: Q1: b. The design went on with it; correct it in the review of this pull request if it is not what was meant',
  ])
})
