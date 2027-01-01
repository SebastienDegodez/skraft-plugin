import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SHIPPED_WORKFLOWS } from '../support/in-memory-host.mjs'
import { edit, host } from '../workflow/support.mjs'

const FIX = { workflow: 'fix' }
const VALID = 'phases DISTILL, DELIVER, PUBLISH'
const FIX_COPY = '.skraft/fix.skraft.dot'
const REVIEW_COPY = '.skraft/regression-review.skraft.dot'

test('check fix validates the fix workflow and the regression review it calls, the plugin\'s or the working copy\'s', async () => {
  assert.equal((await host().commands.check(FIX)).reason, `skraft is valid: ${VALID}`)

  const copies = host({ files: { [FIX_COPY]: SHIPPED_WORKFLOWS.fix, [REVIEW_COPY]: SHIPPED_WORKFLOWS['regression-review'] } })
  assert.deepEqual(await copies.commands.check(FIX), { ok: true, name: FIX_COPY, errors: [], warnings: [], reason: `${FIX_COPY} and ${REVIEW_COPY} are valid: ${VALID}` })
  assert.equal((await copies.commands.check()).name, 'skraft')
})

test('the verdict and the refuter of the regression review, and the call to it, are mandatory; its lenses are the team\'s to change', async () => {
  assert.ok('regression-review' in SHIPPED_WORKFLOWS, 'the plugin ships no workflows/regression-review.skraft.dot')
  const review = SHIPPED_WORKFLOWS['regression-review']
  const errorsOf = async (files) => (await host({ files }).commands.check(FIX)).errors
  const REFUSED = 'this node is mandatory and cannot be removed'

  assert.deepEqual(await errorsOf({ [REVIEW_COPY]: review.replace(/\bverdict\b/g, 'outcome') }), [`mandatory node verdict (the fan-in of regression-review) is missing; ${REFUSED}`])
  assert.deepEqual(await errorsOf({ [REVIEW_COPY]: review.replace(/\brefuter\b/g, 'checker') }), [`mandatory node refuter (the refuter of regression-review) is missing; ${REFUSED}`])
  const unreviewed = edit(SHIPPED_WORKFLOWS.fix, ['  distill -> distill_review\n', '  distill -> scenario_review\n'], [/ {2}distill_review \[.*\n/.exec(SHIPPED_WORKFLOWS.fix)?.[0] ?? '', ''], ['  distill_review -> distill [label="NEEDS_REWORK", max_visits=1]\n', ''], ['  distill_review -> scenario_review [label="APPROVED"]\n', ''])
  assert.deepEqual(await errorsOf({ [FIX_COPY]: unreviewed }), [`mandatory node distill_review is missing as a call (shape=house); ${REFUSED}`])

  // A mandatory call sent to another workflow keeps the mandatory nodes of the one the plugin calls: the review of DELIVER holds them.
  assert.deepEqual(await errorsOf({ [FIX_COPY]: edit(SHIPPED_WORKFLOWS.fix, ['workflow="regression-review"', 'workflow="review"']) }), [])
  assert.deepEqual(await errorsOf({ [REVIEW_COPY]: edit(review, ['lens="testability"', 'lens="coverage"']) }), [])
})
