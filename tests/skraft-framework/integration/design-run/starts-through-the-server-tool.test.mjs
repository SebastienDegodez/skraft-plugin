// A design run started by the host that conducts the agent loop through the `skraft` server:
// skraft_design starts it as `skraft design` does, then skraft_next hands over its first agent.
// The server runs in this process on the real adapters; gh is the fake of the design forge.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { designRepository, STORY } from '../support/design-repository.mjs'
import { journal } from '../support/workspace.mjs'
import { mcpHost } from '../mcp-server/mcp-host.mjs'

const EPIC = Object.freeze({ 7: { title: 'Checkout', children: [42] }, 42: STORY })

test('skraft_design starts the design of a story, or of the open stories of an epic, and skraft_next hands over its first agent', async (t) => {
  for (const [args, slug, options] of [[{ issue: 42 }, 'issue-42', {}], [{ epic: 7 }, 'epic-7', { slug: 'epic-7', issues: EPIC }]]) {
    const { cwd } = designRepository(t, options)
    const host = mcpHost({ roots: [cwd] })
    await host.initialize()

    const started = await host.call('skraft_design', args)
    const step = await host.json('skraft_next')

    assert.deepEqual([started.isError, started.content.length, JSON.parse(started.content[0].text)], [false, 1, { status: 'ready', slug, phase: null, code: null, reason: `${slug} is the active design run` }])
    assert.equal(journal(cwd, slug)[0].kind, 'design')
    assert.deepEqual([step.status, step.slug, step.dispatches.map(({ agent }) => agent), step.then], ['dispatch', slug, ['solution-researcher'], 'call the skraft_record tool with {}'])
    await host.close()
  }
})

test('skraft_design answers a start that is not ready with its code and the engine\'s reason, as a result the host reads', async (t) => {
  const { cwd } = designRepository(t, { issues: {} })
  const host = mcpHost({ roots: [cwd] })
  await host.initialize()

  const refused = await host.call('skraft_design', { issue: 42 })

  const { status, slug, code, reason } = JSON.parse(refused.content[0].text)
  assert.deepEqual([refused.isError, status, slug, code], [false, 'refused', null, 'forge-unreadable'])
  assert.doesNotMatch(reason, /Could not resolve|GraphQL/)
  await host.close()
})
