import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designHost, PUBLISHING } from '../design-run/support.mjs'
import { createCiInstall } from '../../../../plugins/skraft-framework/engine/application/config/ci-install-usecase.mjs'

const SHIPPED = { 'skraft-design.yml': 'name: skraft-design\non: workflow_dispatch\n', 'skraft-deliver.yml': 'name: skraft-deliver\non: workflow_dispatch\n' }
const SECRETS = ['SKRAFT_JOURNAL_KEY', 'ANTHROPIC_API_KEY', 'SKRAFT_FORGE_TOKEN']
const VARIABLES = ['SKRAFT_HOST', 'SKRAFT_PLUGIN_REF', 'SKRAFT_PLUGIN_REPOSITORY']

/** A project, and the workflows the plugin ships. @param {Record<string, string | null>} [shipped] */
const project = (shipped = SHIPPED) => {
  const { host, deps } = designHost(PUBLISHING)
  const ciWorkflows = { read: async (name) => shipped[name] ?? null }
  return { host, install: (request) => createCiInstall({ ...deps, ciWorkflows }).install(request) }
}

const summary = ({ ok, code, files, secrets, variables }) => ({ ok, code, files, secrets: secrets.map(({ name }) => name), variables: variables.map(({ name }) => name) })

test('a project with no workflow gets the plugin\'s two, word for word, and is told the secrets and the variables they read', async () => {
  const { host, install } = project()

  assert.deepEqual(summary(await install({})), { ok: true, code: null, files: [{ file: '.github/workflows/skraft-design.yml', state: 'written' }, { file: '.github/workflows/skraft-deliver.yml', state: 'written' }], secrets: SECRETS, variables: VARIABLES })
  assert.equal(await host.workspace.read('.github/workflows/skraft-design.yml'), SHIPPED['skraft-design.yml'])
  assert.equal(await host.workspace.read('.github/workflows/skraft-deliver.yml'), SHIPPED['skraft-deliver.yml'])
})

test('a workflow the project holds as the plugin ships it is left alone, whatever its line endings; one it changed is replaced only when forced', async () => {
  const { host, install } = project()
  await host.workspace.write('.github/workflows/skraft-design.yml', SHIPPED['skraft-design.yml'].replaceAll('\n', '\r\n'))
  await host.workspace.write('.github/workflows/skraft-deliver.yml', 'name: mine\n')

  const kept = await install({})
  assert.deepEqual([kept.ok, kept.code, kept.files], [false, 'workflow-changed', [{ file: '.github/workflows/skraft-design.yml', state: 'kept' }, { file: '.github/workflows/skraft-deliver.yml', state: 'changed' }]])
  assert.equal(await host.workspace.read('.github/workflows/skraft-deliver.yml'), 'name: mine\n')

  const forced = await install({ force: true })
  assert.deepEqual([forced.ok, forced.files.map(({ state }) => state)], [true, ['kept', 'written']])
  assert.equal(await host.workspace.read('.github/workflows/skraft-deliver.yml'), SHIPPED['skraft-deliver.yml'])
})

test('a workflow of another set the project changed, or does not hold, is named with the command that writes it', async () => {
  const conductor = project({ ...SHIPPED, 'skraft-conductor.yml': 'name: skraft-conductor\non: workflow_dispatch\n' })
  const missing = await conductor.install({ set: 'conductor', check: true })
  assert.deepEqual([missing.code, missing.reason], ['workflow-missing', 'a skraft CI workflow is missing: run skraft ci install conductor'])
  await conductor.host.workspace.write('.github/workflows/skraft-conductor.yml', 'name: mine\n')
  const changed = await conductor.install({ set: 'conductor' })
  assert.deepEqual([changed.code, changed.reason], ['workflow-changed', 'a skraft CI workflow is not the plugin\'s: it is left as it is; skraft ci install conductor --force replaces it'])

  const checks = await project({ 'skraft-pr-tests.yml': 'name: skraft-pr-tests\n', 'skraft-pr-messages.yml': 'name: skraft-pr-messages\n' }).install({ set: 'pr-checks', check: true })
  assert.deepEqual([checks.code, checks.reason, checks.files.map(({ file }) => file)], ['workflow-missing', 'a skraft CI workflow is missing: run skraft ci install pr-checks', ['.github/workflows/skraft-pr-tests.yml', '.github/workflows/skraft-pr-messages.yml']])
  const runs = await project().install({ check: true })
  assert.equal(runs.reason, 'a skraft CI workflow is missing: run skraft ci install')
})

test('a check writes nothing: it passes on the plugin\'s workflows and fails on a missing or a changed one', async () => {
  const { host, install } = project()
  await host.workspace.write('.github/workflows/skraft-design.yml', SHIPPED['skraft-design.yml'])

  const checked = await install({ check: true })
  assert.deepEqual([checked.ok, checked.code, checked.files], [false, 'workflow-missing', [{ file: '.github/workflows/skraft-design.yml', state: 'kept' }, { file: '.github/workflows/skraft-deliver.yml', state: 'missing' }]])
  assert.equal(await host.workspace.read('.github/workflows/skraft-deliver.yml'), null)

  await host.workspace.write('.github/workflows/skraft-deliver.yml', SHIPPED['skraft-deliver.yml'])
  assert.deepEqual((await install({ check: true })).ok, true)
  assert.equal((await project({}).install({})).code, 'no-workflow')
})
