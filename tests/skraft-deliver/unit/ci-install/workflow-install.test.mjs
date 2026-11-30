import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createCiInstall } from '../../../../plugins/skraft-deliver/engine/application/architecture/ci-install.mjs'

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
