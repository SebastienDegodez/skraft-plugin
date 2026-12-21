import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createOrphanJournal, processExists } from '../../../../plugins/skraft-framework/engine/infrastructure/repl/orphans.mjs'
import { tempFolder } from '../support/workspace.mjs'

// Real processes: whether the server that holds a lease or left programs behind is gone.

/** The pid of a process that has run and ended. */
const endedPid = () => spawnSync(process.execPath, ['-e', 'process.exit(0)']).pid

test('a process is gone when none runs under its pid, read without the system tool that gives start times; one that runs is never gone while its start time cannot be read', async (t) => {
  const unreadable = createOrphanJournal({ folder: join(tempFolder(t), 'skraft-repl'), creationOf: () => null })
  const readable = createOrphanJournal({ folder: join(tempFolder(t), 'skraft-repl'), creationOf: () => 'started now' })

  assert.equal(await unreadable.gone({ pid: endedPid(), created: 'then' }), true)
  assert.equal(await unreadable.gone({ pid: process.pid, created: 'another time' }), false)
  assert.equal(await readable.gone({ pid: process.pid, created: 'another time' }), true, 'a pid the system reused for another process')
  assert.equal(await readable.gone({ pid: process.pid, created: 'started now' }), false)
})

const notRoot = process.platform === 'win32' || process.getuid?.() === 0 ? 'needs a POSIX user who may not signal pid 1' : false

test('a process this user may not signal runs all the same: a refusal (EPERM) never says it is gone', { skip: notRoot }, async (t) => {
  const unreadable = createOrphanJournal({ folder: join(tempFolder(t), 'skraft-repl'), creationOf: () => null })

  assert.equal(processExists(1), true)
  assert.equal(await unreadable.gone({ pid: 1, created: 'then' }), false)
})

test('an entry written again is never read half-written: a server starting then would drop it and lose what it must end', async (t) => {
  const folder = join(tempFolder(t), 'skraft-repl')
  const journal = createOrphanJournal({ folder, creationOf: () => 'started now' })
  const entry = (count) => ({ server: { pid: process.pid, created: 'started now' }, kernel: null, runs: Array.from({ length: count }, () => ({ pid: 1, created: 'x'.repeat(200) })) })
  await journal.keep(entry(1))

  let writing = true
  const writes = (async () => { for (let count = 0; count < 300; count += 1) await journal.keep(entry(count % 50)); writing = false })()
  let torn = 0
  while (writing) {
    try { JSON.parse(readFileSync(join(folder, `${process.pid}.json`), 'utf8')) } catch { torn += 1 }
    await new Promise((done) => setImmediate(done))
  }
  await writes

  assert.equal(torn, 0)
  assert.deepEqual(readdirSync(folder), [`${process.pid}.json`])
})
