import { test } from 'node:test'
import assert from 'node:assert/strict'
import { notifyLine, questionComment, questionMarker } from '../../../../plugins/skraft-deliver/engine/domain/architecture/question-comment.mjs'

const QUESTION = { key: 'adr-9-accept', kind: 'adr-accept', text: 'Accept this ADR?', options: ['ACCEPT', 'REJECT'] }

test('notifyLine renders the mention in the language of the question, and nothing without one to mention', () => {
  assert.equal(notifyLine('@alice', 'en'), '@alice a decision awaits your answer below.')
  assert.equal(notifyLine('@alice @bob', 'fr'), '@alice @bob une décision attend votre réponse ci-dessous.')
  assert.equal(notifyLine('', 'en'), '')
})

test('a question comment with a mention keeps the marker first, the mention right after it', () => {
  const body = questionComment(QUESTION, 'en', 'issue', '@alice a decision awaits your answer below.')
  const lines = body.split('\n')
  assert.equal(lines[0], questionMarker(QUESTION.key))
  assert.equal(lines[1], '')
  assert.equal(lines[2], '@alice a decision awaits your answer below.')
  assert.equal(lines[3], '')
  assert.ok(body.startsWith(questionMarker(QUESTION.key)))
})

test('a question comment with no mention looks exactly as it did before the feature', () => {
  const withoutNotify = questionComment(QUESTION, 'en', 'issue')
  const withEmptyNotify = questionComment(QUESTION, 'en', 'issue', '')
  assert.equal(withoutNotify, withEmptyNotify)
  const lines = withoutNotify.split('\n')
  assert.equal(lines[0], questionMarker(QUESTION.key))
  assert.equal(lines[1], '')
  assert.ok(lines[2].startsWith('### '), lines[2])
})
