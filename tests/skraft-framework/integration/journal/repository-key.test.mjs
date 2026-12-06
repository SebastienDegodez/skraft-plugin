import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { designRepository as repository, SLUG } from '../support/design-repository.mjs'
import { journal, skraft } from '../support/workspace.mjs'

const SECRET = 'AB'.repeat(32)

/** A runner of a CI job: its own HOME, and the environment the workflow gives it. @param {string} cwd @param {string} name @param {Record<string, string>} [secret] */
const runner = (cwd, name, secret = {}) => ({ home: `${cwd}-${name}`, env: { ...process.env, ...secret } })

test('with the repository\'s journal key, the job that resumes a CI run on another runner verifies what the pausing job signed, and keeps no key of its own', async (t) => {
  const { cwd } = repository(t)
  const pausing = runner(cwd, 'runner-1', { SKRAFT_JOURNAL_KEY: SECRET })

  assert.equal((await skraft(cwd, ['design', '--issue', '42', '--mode', 'ci'], pausing)).status, 0)

  assert.equal(journal(cwd, SLUG)[0].keyId, 'repository-secret')
  assert.equal(existsSync(join(pausing.home, '.skraft', 'journal-keys')), false)
  const resumed = await skraft(cwd, ['status', '--json'], runner(cwd, 'runner-2', { SKRAFT_JOURNAL_KEY: SECRET.toLowerCase() }))
  assert.equal(JSON.parse(resumed.stdout).slug, SLUG, resumed.stdout)

  const unkeyed = await skraft(cwd, ['status', '--json'], runner(cwd, 'runner-3'))
  assert.match(JSON.parse(unkeyed.stdout).reason, /^journal unverifiable: events.jsonl is signed with the repository's key, which this job was not given \(unverified: lines 1-3: .*\); give it the secret SKRAFT_JOURNAL_KEY the job that started the run had$/)
})

test('without the repository\'s key a run keeps its key in the home folder, as on a developer\'s machine; a key that is not 64 hexadecimal characters starts no run', async (t) => {
  const { cwd } = repository(t)
  const developer = runner(cwd, 'home')
  assert.equal((await skraft(cwd, ['design', '--issue', '42'], developer)).status, 0)
  assert.match(journal(cwd, SLUG)[0].keyId, /^[0-9a-f]{32}$/)

  const other = repository(t)
  const broken = skraft(other.cwd, ['design', '--issue', '42', '--mode', 'ci'], runner(other.cwd, 'runner', { SKRAFT_JOURNAL_KEY: 'not-a-key' }))
  await assert.rejects(broken, (error) => error.message === 'SKRAFT_JOURNAL_KEY must be 64 hexadecimal characters (openssl rand -hex 32)')
  assert.equal(existsSync(join(other.cwd, '.copilot-tracking', 'skraft-plans', SLUG, 'events.jsonl')), false)
})
