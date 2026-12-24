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
/** Releases a version, checks nothing. */
const PUBLISHING = ['release.yml']

/** The branches a workflow filters an event by; null when it has no such event or no filter. */
const branchesOf = (source, event) => {
  const block = source.match(new RegExp(`^  ${event}:\\r?\\n((?:    .*\\r?\\n|\\s*\\r?\\n)*)`, 'm'))?.[1] ?? ''
  const inline = block.match(/^ {4}branches: \[(.*)\]/m)
  return inline === null ? null : inline[1].split(',').map((name) => name.trim().replaceAll("'", ''))
}

/** The workflows whose runs on an event are limited to branches, integration/v2-next among them. */
const checksOn = (event) => readdirSync(workflows).filter((name) => name.endsWith('.yml') && !PUBLISHING.includes(name))
  .map((name) => ({ name, branches: branchesOf(read(join(workflows, name)), event) }))
  .filter(({ branches }) => branches?.includes(V2))

for (const event of ['pull_request', 'push']) {
  test(`ci-branches: every check that runs on a ${event} to integration/v2-next also runs on one to integration/v2.1`, () => {
    const checks = checksOn(event)
    assert.ok(checks.length > 0, `no workflow filters its ${event} by branch: this test examines nothing`)
    assert.deepEqual(checks.filter(({ branches }) => !branches.includes(V21)).map(({ name }) => name), [])
  })
}
