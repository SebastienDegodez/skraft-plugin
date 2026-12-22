import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const workflows = join(root, '.github', 'workflows')
const read = (path) => readFileSync(path, 'utf8')
const V2 = 'integration/v2-next'
const V21 = 'integration/v2.1'

/** The branches a workflow filters an event by; null when it has no such event or no filter. */
const branchesOf = (source, event) => {
  const block = source.match(new RegExp(`^  ${event}:\\r?\\n((?:    .*\\r?\\n|\\s*\\r?\\n)*)`, 'm'))?.[1] ?? ''
  const inline = block.match(/^ {4}branches: \[(.*)\]/m)
  return inline === null ? null : inline[1].split(',').map((name) => name.trim().replaceAll("'", ''))
}

const filtering = readdirSync(workflows).filter((name) => name.endsWith('.yml'))
  .map((name) => ({ name, source: read(join(workflows, name)) }))
  .filter(({ source }) => branchesOf(source, 'pull_request')?.includes(V2))

test('ci-branches: every check of a pull request to integration/v2-next also runs on one to integration/v2.1', () => {
  assert.ok(filtering.length > 0, 'no workflow filters its pull requests by branch: this test examines nothing')
  const missing = filtering.filter(({ source }) => !branchesOf(source, 'pull_request').includes(V21)).map(({ name }) => name)
  assert.deepEqual(missing, [])
})

test('ci-branches: a check that runs once a pull request is merged into integration/v2-next also runs on integration/v2.1', () => {
  const pushed = filtering.filter(({ source }) => branchesOf(source, 'push')?.includes(V2))
  assert.ok(pushed.length > 0, 'no such workflow runs on a push: this test examines nothing')
  const missing = pushed.filter(({ source }) => !branchesOf(source, 'push').includes(V21)).map(({ name }) => name)
  assert.deepEqual(missing, [])
})

test('ci-branches: integration/v2.1 publishes no version while 2.0.0 is not released', () => {
  const publishing = ['.releaserc.json', 'cli/.releaserc.json', '.github/workflows/release.yml', '.github/workflows/pages-deploy.yml']
  assert.deepEqual(publishing.filter((path) => read(join(root, path)).includes(V21)), [])
})
