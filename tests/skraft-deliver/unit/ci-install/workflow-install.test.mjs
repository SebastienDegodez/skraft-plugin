import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createCiInstall } from '../../../../plugins/skraft-deliver/engine/application/architecture/ci-install.mjs'
import { createPullRequestTests } from '../../../../plugins/skraft-deliver/engine/application/review/pull-request-tests.mjs'
import { createKeptMessages } from '../../../../plugins/skraft-deliver/engine/application/review/kept-messages.mjs'

const FILE = '.github/workflows/skraft-deliver.yml'
const SHIPPED = '# skraft-deliver in CI\nname: skraft-deliver\n'

test('a delivery\'s workflow is installed under its own name, beside a design\'s, and asks for its own journal key', async () => {
  const deps = { ...inMemoryDeps(), ciWorkflows: { read: async (name) => ({ 'skraft-deliver.yml': SHIPPED })[name] ?? null } }
  deps.workspace.files.set('.github/workflows/skraft-design.yml', '# skraft-design in CI\n')
  const installed = await createCiInstall(deps).install()
  assert.deepEqual({ ok: installed.ok, file: installed.file, written: installed.written, reason: installed.reason }, { ok: true, file: FILE, written: true, reason: '.github/workflows/skraft-deliver.yml written' })
  assert.equal(deps.workspace.files.get(FILE), SHIPPED)
  assert.equal(deps.workspace.files.get('.github/workflows/skraft-design.yml'), '# skraft-design in CI\n')
  assert.deepEqual(installed.secrets.map(({ name, required }) => [name, required]), [['SKRAFT_DELIVER_JOURNAL_KEY', true], ['ANTHROPIC_API_KEY', true], ['SKRAFT_FORGE_TOKEN', false]])
})

test('the workflow that runs a pull request\'s tests on its base is installed under its own name, and reads no secret', async () => {
  const shipped = { 'skraft-deliver.yml': SHIPPED, 'skraft-pr-tests.yml': '# skraft: the tests of a pull request\nname: skraft-pr-tests\n' }
  const deps = { ...inMemoryDeps(), ciWorkflows: { read: async (name) => shipped[name] ?? null } }
  const pullRequestTests = createPullRequestTests(deps)
  const installed = await pullRequestTests.install()
  assert.deepEqual({ ok: installed.ok, file: installed.file, written: installed.written, reason: installed.reason }, { ok: true, file: '.github/workflows/skraft-pr-tests.yml', written: true, reason: '.github/workflows/skraft-pr-tests.yml written' })
  assert.deepEqual([deps.workspace.files.get('.github/workflows/skraft-pr-tests.yml'), deps.workspace.files.has(FILE)], [shipped['skraft-pr-tests.yml'], false])
  assert.deepEqual([installed.secrets, installed.variables.map(({ name }) => name)], [[], ['SKRAFT_PLUGIN_REF', 'SKRAFT_PLUGIN_REPOSITORY']])
  deps.workspace.files.set('.github/workflows/skraft-pr-tests.yml', 'changed\n')
  assert.deepEqual((({ code, reason }) => ({ code, reason }))(await pullRequestTests.install({ check: true })), { code: 'workflow-changed', reason: '.github/workflows/skraft-pr-tests.yml differs from the plugin\'s: ci-pr-tests-install --force replaces it' })
})

test('the workflow that judges the messages a merge keeps is installed under its own name, and reads no secret', async () => {
  const shipped = { 'skraft-pr-messages.yml': '# skraft: the messages a merge keeps\nname: skraft-pr-messages\n' }
  const deps = { ...inMemoryDeps(), ciWorkflows: { read: async (name) => shipped[name] ?? null } }
  const installed = await createKeptMessages(deps).install()
  assert.deepEqual({ ok: installed.ok, file: installed.file, written: installed.written }, { ok: true, file: '.github/workflows/skraft-pr-messages.yml', written: true })
  assert.deepEqual([deps.workspace.files.get('.github/workflows/skraft-pr-messages.yml'), installed.secrets, installed.variables.map(({ name }) => name)], [shipped['skraft-pr-messages.yml'], [], ['SKRAFT_PLUGIN_REF', 'SKRAFT_PLUGIN_REPOSITORY']])
  deps.workspace.files.set('.github/workflows/skraft-pr-messages.yml', 'changed\n')
  assert.equal((await createKeptMessages(deps).install({ check: true })).reason, '.github/workflows/skraft-pr-messages.yml differs from the plugin\'s: ci-pr-messages-install --force replaces it')
})
