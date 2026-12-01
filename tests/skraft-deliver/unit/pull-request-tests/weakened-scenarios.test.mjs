import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createWeakenedScenarios } from '../../../../plugins/skraft-deliver/engine/application/review/weakened-scenarios.mjs'

const BASE = 'b'.repeat(40)
const HEAD = 'a'.repeat(40)

/**
 * The git of a pull request on main: files, by path, as the base holds them (`base`) and as the
 * pull request does (`head`), a file absent from one side being added or deleted there: git lists
 * the files that differ, in an order of its own; fails: the git subcommands that fail.
 */
const pullRequest = ({ base = {}, head = {}, fails = [] } = {}) => {
  const deps = inMemoryDeps()
  const git = []
  const said = (stdout, exitCode = 0) => ({ started: true, exitCode, stdout, stderr: exitCode === 0 ? '' : 'fatal: SECRET\n' })
  const statusOf = (path) => (base[path] === undefined ? 'A' : head[path] === undefined ? 'D' : 'M')
  const changed = [...new Set([...Object.keys(base), ...Object.keys(head)])].filter((path) => base[path] !== head[path]).sort()
  const shown = (spec) => {
    const [commit, path] = [spec.slice(0, 40), spec.slice(41)]
    const text = (commit === BASE ? base : head)[path]
    return text === undefined ? said('', 128) : said(text)
  }
  const answers = {
    'merge-base': () => said(`${BASE}\n`),
    'rev-parse': () => said(`${HEAD}\n`),
    'diff': () => said([...changed].reverse().flatMap((path) => [statusOf(path), path]).map((part) => `${part}\0`).join('')),
    'show': (argv) => shown(argv.at(-1)),
  }
  deps.commandRunner = { run: async ({ argv, cwd }) => {
    git.push({ argv, cwd })
    if (fails.includes(argv[1])) return said('', 128)
    return answers[argv[1]](argv)
  } }
  return { git, check: (request = { base: 'main' }) => createWeakenedScenarios(deps).check(request) }
}

const PAY = `# Paying a basket
@checkout
Feature: Pay a basket

  Background:
    Given a signed-in customer
    Then the basket page shows

  Scenario: A customer pays the basket
    Given a basket of 2 items at 10 EUR
    When the customer pays
    Then the card is charged 20 EUR
    And a confirmation e-mail is sent
      """
      Thank you for your order
      """

  Scenario: An empty basket cannot be paid
    Given an empty basket
    When the customer pays
    Then the payment is refused

  Scenario Outline: A discount code lowers the price
    Given a basket at <price> EUR
    When the customer uses the code <code>
    Then the card is charged <charged> EUR

    Examples:
      | price | code   | charged |
      | 100   | TEN    | 90      |
      | 100   | HALF   | 50      |
`

const PAY_WEAKENED = `Feature: Pay a basket

  Background:
    Given a signed-in customer

  Scenario: A customer pays the basket
    Given a basket of 3 items at 10 EUR
    When the customer pays
    Then the card is charged 20 EUR
    And the receipt is shown

  Scenario: A gift card pays part of a basket
    Given a gift card of 5 EUR
    Then the card is charged 15 EUR

  Scenario Outline: A discount code lowers the price
    Given a basket at <price> EUR
    When the customer uses the code <code>
    Then the card is charged <charged> EUR

    Examples:
      | price | code   | charged |
      | 100   | TEN    | 90      |
      | 100   | HALF   | 55      |
      | 200   | TEN    | 180     |
`

test('a scenario removed, a Then removed or changed, a row of examples removed or changed are each shown: what the pull request adds is not', async () => {
  const { git, check } = pullRequest({ base: { 'features/pay.feature': PAY }, head: { 'features/pay.feature': PAY_WEAKENED } })
  const outcome = await check()
  assert.deepEqual({ ...outcome, findings: null, summary: null }, { ok: true, base: { branch: 'main', commit: BASE }, files: ['features/pay.feature'], notExamined: [], findings: null, summary: null })
  assert.deepEqual(outcome.findings, [
    { file: 'features/pay.feature', scenario: 'Background', change: 'then-removed', detail: 'the basket page shows' },
    { file: 'features/pay.feature', scenario: 'A customer pays the basket', change: 'then-removed', detail: 'a confirmation e-mail is sent """ Thank you for your order """' },
    { file: 'features/pay.feature', scenario: 'An empty basket cannot be paid', change: 'scenario-removed', detail: '' },
    { file: 'features/pay.feature', scenario: 'A discount code lowers the price', change: 'example-removed', detail: '100 | HALF | 50' },
  ])
  assert.deepEqual(git.map(({ argv }) => argv.slice(1).join(' ')), [
    'merge-base HEAD refs/remotes/origin/main',
    'rev-parse --verify HEAD^{commit}',
    `diff --name-status --no-renames -z ${BASE} HEAD -- *.feature`,
    `show ${BASE}:features/pay.feature`,
    `show ${HEAD}:features/pay.feature`,
  ])
  assert.equal(outcome.summary, [
    '## skraft: the scenarios the pull request weakens',
    '',
    `Base: main at ${BASE.slice(0, 7)}. Each scenario of a \`.feature\` file the pull request changes or deletes is compared with the pull request: a scenario removed, a \`Then\` removed or changed, a row of \`Examples\` removed or changed. A person decides whether it was meant: the job does not fail on it.`,
    '',
    '| File | Scenario | What the pull request removes or changes |',
    '| --- | --- | --- |',
    '| `features/pay.feature` | Background | a `Then`: the basket page shows |',
    '| `features/pay.feature` | A customer pays the basket | a `Then`: a confirmation e-mail is sent """ Thank you for your order """ |',
    '| `features/pay.feature` | An empty basket cannot be paid | the scenario |',
    '| `features/pay.feature` | A discount code lowers the price | a row of `Examples`: 100 \\| HALF \\| 50 |',
    '',
  ].join('\n'))
})

test('a deleted .feature file loses its scenarios, unless the pull request keeps them under another name of file: a scenario is known by its feature and its title', async () => {
  const EMPTY = 'Feature: Pay a basket\n\n  Scenario: An empty basket cannot be paid\n    Then the payment is refused\n  Scenario: A refund is paid back\n    Then the card is credited\n'
  const { check } = pullRequest({ base: { 'features/pay.feature': PAY, 'features/old/refund.feature': 'Feature: Refund\n  Scenario: A refund is paid back\n    Then the card is credited\n' }, head: { 'features/checkout/pay.feature': PAY, 'features/empty.feature': EMPTY } })
  const outcome = await check()
  assert.deepEqual(outcome.findings, [{ file: 'features/old/refund.feature', scenario: 'A refund is paid back', change: 'scenario-removed', detail: '' }])
  assert.deepEqual(outcome.files, ['features/checkout/pay.feature', 'features/empty.feature', 'features/old/refund.feature', 'features/pay.feature'])
})

test('a pull request that weakens no scenario says so, and one that changes no .feature says that', async () => {
  const kept = await pullRequest({ base: { 'features/pay.feature': PAY }, head: { 'features/pay.feature': `${PAY}\n  Scenario: A new one\n    Then it holds\n` } }).check()
  assert.deepEqual([kept.ok, kept.findings], [true, []])
  assert.match(kept.summary, /\n\nNothing is weakened: every scenario, `Then` and row of `Examples` of the 1 `\.feature` file changed or deleted is still there\.\n$/)
  const two = await pullRequest({ base: { 'a.feature': PAY, 'b.feature': PAY }, head: { 'a.feature': `${PAY}\n`, 'b.feature': `${PAY}\n` } }).check()
  assert.match(two.summary, /of the 2 `\.feature` files changed or deleted is still there\.\n$/)
  const none = await pullRequest().check()
  assert.deepEqual([none.ok, none.files, none.findings], [true, [], []])
  assert.match(none.summary, /\n\nThe pull request changes no `\.feature` file\.\n$/)
})

test('a .feature written in another language than English is not compared, and said so', async () => {
  const FRENCH = '# language: fr\nFonctionnalité: Payer\n  Scénario: Un client paie\n    Alors la carte est débitée\n'
  const outcome = await pullRequest({ base: { 'features/payer.feature': FRENCH }, head: { 'features/payer.feature': '# language: fr\nFonctionnalité: Payer\n' } }).check()
  assert.deepEqual([outcome.ok, outcome.findings, outcome.notExamined], [true, [], ['features/payer.feature']])
  assert.match(outcome.summary, /\nNot compared, written in another language than English: `features\/payer\.feature`\.\n\nNo `\.feature` file of the base was compared\.\n$/)
  const LOOKS_ENGLISH = '# language: de\nFeature: Pay\n  Scenario: Paid\n    Then it is paid\n'
  const declared = await pullRequest({ base: { 'de.feature': LOOKS_ENGLISH, 'en.feature': `# language: en\n${PAY}` }, head: { 'de.feature': 'Feature: Pay\n', 'en.feature': `# language: en\n${PAY_WEAKENED}` } }).check()
  assert.deepEqual([declared.notExamined, [...new Set(declared.findings.map(({ file }) => file))]], [['de.feature'], ['en.feature']])
})

test('a base the working copy does not hold, a base that is no branch name, or a file git does not show is no check', async () => {
  assert.deepEqual(await pullRequest({ fails: ['merge-base'] }).check({ base: 'main' }), { ok: false, code: 'base-unreadable', reason: 'origin/main is not in the working copy: fetch it (actions/checkout with fetch-depth: 0)' })
  for (const base of ['', '-x', 'main..dev', 7]) assert.equal((await pullRequest().check({ base })).code, 'invalid-request', String(base))
  assert.equal((await pullRequest().check({ base: 'main', extra: 1 })).code, 'invalid-request')
  const unshown = await pullRequest({ base: { 'features/pay.feature': PAY }, head: { 'features/pay.feature': PAY_WEAKENED }, fails: ['show'] }).check()
  assert.deepEqual(unshown, { ok: false, code: 'scenarios-unreadable', reason: 'git did not show features/pay.feature' })
})

test('an And or a But after a Then is a Then, and a table under a step is part of it: a Given or a When the pull request changes is not shown', async () => {
  const SHIP = 'Feature: Ship\n  Scenario: A parcel ships\n    Given a parcel\n    And a carrier\n    When it ships\n    Then a label is printed\n    But no invoice is printed\n    And the parcel weighs\n      | kg | 2 |\n'
  const outcome = await pullRequest({ base: { 'ship.feature': SHIP }, head: { 'ship.feature': SHIP.replace('    But no invoice is printed\n', '').replace('| kg | 2 |', '| kg | 3 |').replace('a carrier', 'two carriers') } }).check()
  assert.deepEqual(outcome.findings.map(({ change, detail }) => `${change}: ${detail}`), ['then-removed: no invoice is printed', 'then-removed: the parcel weighs | kg | 2 |'])
})
