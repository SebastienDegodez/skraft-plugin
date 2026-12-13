// A delivery run started from the command line: `skraft deliver` reads the story on the forge and
// opens its run on its own branch, which the working copy is already on: origin is never read. git
// is real, gh is the fake of the forge.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designRepository as repository, SLUG } from '../support/design-repository.mjs'
import { git, journal, skraft } from '../support/workspace.mjs'

test('skraft deliver starts the delivery of a story on its own branch, and --json prints the outcome of the start', async (t) => {
  const { cwd } = repository(t, { run: 'deliver' })

  const started = await skraft(cwd, ['deliver', '--issue', '42'])

  assert.deepEqual(started, { status: 0, stdout: `skraft ${SLUG}: ready — ${SLUG} is the active delivery run\n`, stderr: '' })
  assert.deepEqual([journal(cwd, SLUG)[0].kind, git(cwd, 'branch', '--show-current')], ['delivery', `deliver/${SLUG}`])

  const again = await skraft(cwd, ['deliver', '--issue', '42', '--json'])
  assert.deepEqual([again.status, JSON.parse(again.stdout), again.stderr], [0, { status: 'ready', slug: SLUG, phase: null, code: null, reason: `${SLUG} is the active delivery run` }, ''])

  const other = repository(t, { issues: {}, run: 'deliver' })
  const refused = await skraft(other.cwd, ['deliver', '--issue', '42'])
  assert.equal(refused.status, 1)
  assert.match(refused.stdout, /^skraft: (refused|blocked) \(\S+\) — .+\n$/)
})

test('skraft deliver takes the number of one story', async (t) => {
  const { cwd } = repository(t, { run: 'deliver' })
  for (const args of [[], ['--epic', '7'], ['--issue', '0'], ['--issue', 'abc'], ['--issue', '4.2'], ['--issue', '42', '--epic', '7'], ['42']]) {
    const run = await skraft(cwd, ['deliver', ...args])
    assert.equal(run.status, 2, args.join(' '))
    assert.match(run.stderr, /skraft deliver --issue <number> \[--mode interactive\|ci\] \[--json\]/, args.join(' '))
    assert.equal(run.stdout, '')
  }
  assert.throws(() => journal(cwd, SLUG), /ENOENT/)
})
