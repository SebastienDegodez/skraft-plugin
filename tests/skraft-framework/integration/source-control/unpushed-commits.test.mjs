import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createGitSourceControl } from '../../../../plugins/skraft-framework/engine/infrastructure/source-control/git-source-control.mjs'
import { createNodeCommandRunner } from '../../../../plugins/skraft-framework/engine/infrastructure/process/node-processes.mjs'
import { commitAll, git, tempFolder } from '../support/workspace.mjs'

test('the commits of a branch no remote holds are bundled into one file another clone fetches them from', async (t) => {
  const root = tempFolder(t, 'skraft-bundle-')
  const cwd = join(root, 'work')
  git(root, 'init', '-q', '--bare', 'remote.git')
  git(root, 'init', '-q', 'work')
  writeFileSync(join(cwd, 'README.md'), '# shop\n')
  commitAll(cwd)
  git(cwd, 'remote', 'add', 'origin', join(root, 'remote.git'))
  git(cwd, 'push', '-q', 'origin', 'HEAD:main')
  git(cwd, 'fetch', '-q', 'origin')
  git(cwd, 'switch', '-q', '-c', 'deliver/issue-42')
  writeFileSync(join(cwd, 'pay.mjs'), 'export const pay = () => true\n')
  commitAll(cwd, 'feat: pay')
  const sourceControl = createGitSourceControl({ commandRunner: createNodeCommandRunner({ root: cwd }) })
  const path = join(root, 'ci-commits.bundle')

  assert.deepEqual(await sourceControl.bundle('.', path, 'deliver/issue-42'), { ok: true })

  assert.match(git(cwd, 'bundle', 'list-heads', path), /refs\/heads\/deliver\/issue-42/)
  assert.deepEqual(await sourceControl.bundle('.', join(root, 'none.bundle'), 'no-such-branch'), { ok: false })
  assert.equal(existsSync(join(root, 'none.bundle')), false)
})
