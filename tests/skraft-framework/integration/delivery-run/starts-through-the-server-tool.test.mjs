// A delivery run started through the `skraft` server, by any host: no host delivers a story through
// a workflow of its own yet. skraft_deliver starts it as `skraft deliver` does, then skraft_next
// conducts it; origin is out of reach here, so the delivery stops on the base branch it cannot read,
// asking a person to fix the machine. The server runs in this process on the real adapters; gh is
// the fake of the forge.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designRepository } from '../support/design-repository.mjs'
import { journal } from '../support/workspace.mjs'
import { mcpHost } from '../mcp-server/mcp-host.mjs'

const SLUG = 'issue-42'

test('skraft_deliver starts the delivery of a story on every host, and skraft_next conducts it there', async (t) => {
  for (const client of ['Visual Studio Code', 'claude-code', 'GitHub Copilot CLI', 'Cursor', null]) {
    const { cwd } = designRepository(t, { run: 'deliver' })
    const host = mcpHost({ roots: [cwd], client })
    await host.initialize()

    const started = await host.call('skraft_deliver', { issue: 42 })
    const step = await host.json('skraft_next')

    assert.deepEqual([started.isError, JSON.parse(started.content[0].text)], [false, { status: 'ready', slug: SLUG, phase: null, code: null, reason: `${SLUG} is the active delivery run` }], String(client))
    assert.equal(journal(cwd, SLUG)[0].kind, 'delivery')
    assert.deepEqual([step.status, step.code, step.slug], ['waiting', 'environment', SLUG], `${client}: ${step.reason}`)
    assert.match(step.reason, /^architecture_mode cannot run on this machine: /)
    await host.close()
  }
})

test('skraft_deliver answers a start that is not ready with its code and the engine\'s reason, and takes the number of one story', async (t) => {
  const { cwd } = designRepository(t, { issues: {}, run: 'deliver' })
  const host = mcpHost({ roots: [cwd] })
  await host.initialize()

  const refused = await host.call('skraft_deliver', { issue: 42 })
  const unnamed = await host.request('tools/call', { name: 'skraft_deliver', arguments: {} })
  const epic = await host.request('tools/call', { name: 'skraft_deliver', arguments: { issue: 42, epic: 7 } })

  const { status, slug, code } = JSON.parse(refused.content[0].text)
  assert.deepEqual([refused.isError, status, slug, code], [false, 'refused', null, 'forge-unreadable'])
  assert.deepEqual([unnamed.result?.isError ?? unnamed.error, epic.result?.isError ?? epic.error].map(Boolean), [true, true])
  await host.close()
})
