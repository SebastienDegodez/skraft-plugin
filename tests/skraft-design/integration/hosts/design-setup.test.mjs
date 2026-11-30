import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdtemp, mkdir, realpath, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'

const server = fileURLToPath(new URL('../../../../plugins/skraft-design/engine/drivers/cli/server.mjs', import.meta.url))
const ciConsent = fileURLToPath(new URL('../../../../plugins/skraft-design/engine/drivers/cli/ci-consent.mjs', import.meta.url))

/** A working copy whose remote names acme/shop, and a home of its own, both under a folder with a space. */
const projectWith = async (t) => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'skraft design setup ')))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const workspace = join(directory, 'project with spaces')
  const home = join(directory, 'home')
  await mkdir(workspace)
  await mkdir(home)
  for (const args of [['init', '--quiet', '--initial-branch=main'], ['remote', 'add', 'origin', 'https://github.com/acme/shop.git']]) {
    const result = spawnSync('git', args, { cwd: workspace, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
  }
  return { workspace, home }
}

/** What setup leaves in the working copy: the consent in the developer's file, that file ignored, and no team file. */
const assertConsentKept = ({ workspace, home }) => {
  assert.equal(existsSync(join(workspace, 'skraft-config.local.json')), true)
  const local = JSON.parse(readFileSync(join(workspace, 'skraft-config.local.json'), 'utf8'))
  assert.deepEqual(local, { publish: { pullRequest: true, questionVersions: { pullRequest: 2 } } })
  assert.equal(readFileSync(join(workspace, '.gitignore'), 'utf8'), 'skraft-config.local.json\n')
  assert.equal(existsSync(join(workspace, 'skraft-config.json')), false)
  assert.equal(existsSync(join(home, '.skraft-design')), false)
  assert.equal(spawnSync('git', ['status', '--porcelain'], { cwd: workspace, encoding: 'utf8' }).stdout, '?? .gitignore\n')
}

test('setup keeps the publication consent in the developer\'s file of the working copy, never committed, and writes no team file', async (t) => {
  const { workspace, home } = await projectWith(t)
  const client = connect(t, workspace, home)
  await client.call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'Claude Code', version: 'test' } })
  const asked = await client.tool('skraft_design_setup', { workspace })
  assert.deepEqual(asked.questions.map(({ key }) => key), ['pullRequest'])
  const answered = await client.tool('skraft_design_setup', { workspace, pullRequest: true })
  assert.deepEqual(answered.questions, [])
  assertConsentKept({ workspace, home })
})

test('the CI workflow that a team commits gives the publication consent in the job\'s working copy, as a developer\'s setup does', async (t) => {
  const { workspace, home } = await projectWith(t)
  const result = spawnSync(process.execPath, [ciConsent], { cwd: workspace, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.deepEqual(JSON.parse(result.stdout.trim().split('\n').at(-1)).questions, [])
  assertConsentKept({ workspace, home })
})

test('setup refuses a working copy that still holds the consent under the file\'s former name, and writes nothing beside it', async (t) => {
  const { workspace, home } = await projectWith(t)
  writeFileSync(join(workspace, 'skraft-design-config.local.json'), '{"publish":{"pullRequest":false}}\n')
  const result = spawnSync(process.execPath, [ciConsent], { cwd: workspace, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home } })
  const outcome = JSON.parse(result.stdout.trim().split('\n').at(-1))
  assert.deepEqual([result.status, outcome.ok, outcome.reason], [1, false, 'skraft-design-config.local.json is now named skraft-config.local.json: rename it, then run again'])
  assert.deepEqual(readdirSync(workspace).sort(), ['.git', 'skraft-design-config.local.json'])
})

const connect = (t, workspace, home) => {
  const child = spawn(process.execPath, [server], { cwd: workspace, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, HOME: home, USERPROFILE: home } })
  const pending = new Map()
  let serial = 0
  const lines = createInterface({ input: child.stdout })
  lines.on('line', (text) => {
    const message = JSON.parse(text)
    if (pending.has(message.id)) pending.get(message.id)(message)
  })
  t.after(() => {
    lines.close()
    child.stdin.end()
    if (child.exitCode === null) child.kill()
  })
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++serial
    const timeout = setTimeout(() => reject(new Error(`MCP ${method} timed out`)), 15_000)
    pending.set(id, (message) => { clearTimeout(timeout); pending.delete(id); resolve(message) })
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
  })
  const tool = async (name, args) => {
    const answer = await call('tools/call', { name, arguments: args })
    assert.equal(answer.result.isError, false, JSON.stringify(answer))
    return JSON.parse(answer.result.content[0].text)
  }
  return { call, tool }
}
