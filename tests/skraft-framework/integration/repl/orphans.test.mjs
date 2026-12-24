import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readdir, readFile } from 'node:fs/promises'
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

test('a server that starts while another records its processes reads a whole entry each time, never one half written', { timeout: 60_000 }, async (t) => {
  const folder = tempFolder(t)
  const orphans = createOrphanJournal({ folder })
  const runs = Array.from({ length: 4_000 }, (_, index) => ({ pid: index + 1, created: 'Thu Dec 24 11:09:26 2026' }))
  const entry = { server: { pid: process.pid, created: null }, kernel: null, runs }
  await orphans.keep(entry)

  let writing = true
  const torn = []
  const reader = (async () => {
    while (writing) {
      const text = await readFile(join(folder, `${process.pid}.json`), 'utf8')
      try { JSON.parse(text) } catch { torn.push(text.length) }
      await new Promise((done) => setTimeout(done, 20)) // Windows refuses a rename while the file is read; a real server reads it once
    }
  })()
  for (let turn = 0; turn < 150; turn++) await orphans.keep(entry)
  writing = false
  await reader

  assert.deepEqual(torn, [])
  assert.deepEqual(await readdir(folder), [`${process.pid}.json`])
})
