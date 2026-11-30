import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changedFilesForRanges, includeLocalCiTest, parseLocalCiRanges, selectLocalCiGates } from '../../../eng/lib/local-ci-plan.mjs'

const gates = [
  { name: 'engine integration', watches: ['tests/skraft-framework/integration', 'plugins/skraft-framework/engine'] },
  { name: 'dashboard', watches: ['tests/dashboard', 'eng'] },
  { name: 'tooling', watches: ['tests/tooling', 'scripts', 'eng'] },
]

test('a pushed integration-test change runs only the gates that own that path', () => {
  assert.deepEqual(
    selectLocalCiGates(gates, ['tests/skraft-framework/integration/repl/kernel.test.mjs']).map(({ name }) => name),
    ['engine integration'],
  )
})

test('a shared eng change runs every dependent gate', () => {
  assert.deepEqual(
    selectLocalCiGates(gates, ['eng/lib/model-family-policy.mjs']).map(({ name }) => name),
    ['dashboard', 'tooling'],
  )
})

test('a path the plan does not know keeps the complete gate set', () => {
  assert.deepEqual(selectLocalCiGates(gates, ['new-root-file']), gates)
})

test('an empty push diff runs no gates; an unavailable diff falls back to all gates', () => {
  assert.deepEqual(selectLocalCiGates(gates, []), [])
  assert.deepEqual(selectLocalCiGates(gates, null), gates)
})

test('a legacy dotnet-only path does not run unrelated fast gates', () => {
  assert.deepEqual(selectLocalCiGates(gates, ['tests/CheckoutPricing.UnitTest/Features/LoyaltyDiscount/LoyaltyDiscountAcceptanceTests.cs']), [])
})

test('git diff paths are combined and deduplicated across pushed refs', () => {
  const results = [
    { status: 0, stdout: 'one.mjs\0shared.mjs\0' },
    { status: 0, stdout: 'shared.mjs\0two.mjs\0' },
  ]
  const run = () => results.shift()
  assert.deepEqual(changedFilesForRanges([['base1', 'head1'], ['base2', 'head2']], run), {
    ok: true,
    files: ['one.mjs', 'shared.mjs', 'two.mjs'],
  })
})

test('a failed git diff is reported so the caller can run the full suite', () => {
  const result = changedFilesForRanges([['base', 'head']], () => ({
    status: 128,
    stdout: '',
    stderr: 'unknown revision',
  }))
  assert.deepEqual(result, { ok: false, error: 'unknown revision' })
})

test('push ranges are parsed only when both commit ids are valid', () => {
  const base = '1'.repeat(40)
  const head = '2'.repeat(40)
  assert.deepEqual(parseLocalCiRanges(`${base}:${head}`), [[base, head]])
  assert.equal(parseLocalCiRanges('not-a-range'), null)
  assert.equal(parseLocalCiRanges(`${base}:${head}:extra`), null)
})

test('a Copilot probe test is excluded from local CI, other host-probe tests remain', () => {
  assert.equal(includeLocalCiTest('tests/tooling', 'host-probe/copilot-probe.test.mjs'), false)
  assert.equal(includeLocalCiTest('tests/tooling', 'host-probe/claude-probe.test.mjs'), true)
  assert.equal(includeLocalCiTest('tests/dashboard', 'host-probe/copilot-probe.test.mjs'), true)
})
