import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createCiScope } from '../../../../plugins/skraft-deliver/engine/application/architecture/ci-scope.mjs'

const DESIGN_QUESTION = '<!-- skraft-design:question:v1 key=design_wait-1 -->\n\n### The run needs your decision'
const DELIVERY_QUESTION = '<!-- skraft-deliver:question:v1 key=light_design_review-1 -->\n\n### The delivery needs your decision'

/** A repository where design and delivery both run, one maintainer, and the delivery's scope of a reply. */
const repository = () => {
  const deps = inMemoryDeps()
  const { codeHost } = deps.forges.github
  codeHost.permissions = { maintainer: 'maintain' }
  Object.assign(codeHost.remote, { 'deliver/issue-42': 'a1', 'deliver/issue-42-run-2': 'a2', 'design/issue-42-run-9': 'a3' })
  const reply = (request) => createCiScope(deps).scope({ event: 'issue_comment', author: 'maintainer', body: '/skraft-answer CONTINUE', ...request })
  const pullRequest = (number, head) => codeHost.pullRequests.push({ number, head, state: 'open', body: '', url: `https://github.com/acme/shop/pull/${number}` })
  const said = (number, body) => codeHost.comments.push({ number, body, bodies: [body], edits: 0, url: `https://github.com/acme/shop/issues/${number}#issuecomment-${codeHost.comments.length + 1}` })
  return { codeHost, reply, pullRequest, said }
}

const routed = ({ ok, run, kind, branch, code }) => ({ ok, run, kind, branch, code })

test('a reply on a delivery pull request resumes that delivery, and one on a design pull request is left to design', async () => {
  const { reply, pullRequest } = repository()
  pullRequest(51, 'deliver/issue-42-run-2')
  pullRequest(52, 'design/issue-42')
  assert.deepEqual(routed(await reply({ number: 51, pullRequest: true })), { ok: true, run: true, kind: 'resume', branch: 'deliver/issue-42-run-2', code: null })
  const design = await reply({ number: 52, pullRequest: true })
  assert.deepEqual(routed(design), { ok: true, run: false, kind: null, branch: null, code: 'other-workflow' })
  assert.equal(design.reason, 'pull request #52 is no skraft-deliver run: this reply is not for skraft-deliver')
})

test('a reply on a story goes to whichever plugin asked last there: the latest delivery when it is the delivery', async () => {
  const { reply, said } = repository()
  said(42, DESIGN_QUESTION)
  assert.deepEqual(routed(await reply({ number: 42, pullRequest: false })), { ok: true, run: false, kind: null, branch: null, code: 'other-workflow' })
  said(42, DELIVERY_QUESTION)
  assert.deepEqual(routed(await reply({ number: 42, pullRequest: false })), { ok: true, run: true, kind: 'resume', branch: 'deliver/issue-42-run-2', code: null })
})
