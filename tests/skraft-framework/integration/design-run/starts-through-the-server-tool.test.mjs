// A design run started through the `skraft` server, by any host: no host runs a design by itself.
// skraft_design starts it as `skraft design` does, then skraft_next hands over its first agent, on
// the model of the host that starts it. The server runs in this process on the real adapters; gh
// is the fake of the design forge.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { designRepository, STORY } from '../support/design-repository.mjs'
import { journal } from '../support/workspace.mjs'
import { mcpHost } from '../mcp-server/mcp-host.mjs'

const EPIC = Object.freeze({ 7: { title: 'Checkout', children: [42] }, 42: STORY })
const STORY_SCOPE = [{ issue: 42 }, 'issue-42', {}]
const EPIC_SCOPE = [{ epic: 7 }, 'epic-7', { slug: 'epic-7', issues: EPIC }]

test('skraft_design starts the design of a story, or of the open stories of an epic, on every host, and skraft_next hands over its first agent on the model of that host', async (t) => {
  for (const [client, model, [args, slug, options]] of [
    ['Visual Studio Code', null, STORY_SCOPE], ['Visual Studio Code', null, EPIC_SCOPE], ['claude-code', 'haiku', STORY_SCOPE], ['claude-code', 'haiku', EPIC_SCOPE],
    ['GitHub Copilot CLI', null, STORY_SCOPE], ['Cursor', null, STORY_SCOPE], [null, null, STORY_SCOPE],
  ]) {
    const { cwd } = designRepository(t, options)
    const host = mcpHost({ roots: [cwd], client })
    await host.initialize()

    const started = await host.call('skraft_design', args)
    const step = await host.json('skraft_next')

    assert.deepEqual([started.isError, started.content.length, JSON.parse(started.content[0].text)], [false, 1, { status: 'ready', slug, phase: null, code: null, reason: `${slug} is the active design run` }], String(client))
    assert.equal(journal(cwd, slug)[0].kind, 'design')
    assert.deepEqual([step.status, step.slug, step.dispatches.map(({ agent, model: handed }) => [agent, handed]), step.then], ['dispatch', slug, [['solution-researcher', model]], 'call the skraft_record tool with {}'], String(client))
    await host.close()
  }
})

const PLUGIN_DESIGN = fileURLToPath(new URL('../../../../plugins/skraft-framework/workflows/design.skraft.dot', import.meta.url))
const CLAUDE_AGENT = '.claude/agents/acme-researcher.md'
const COPILOT_AGENT = '.github/agents/acme-researcher.agent.md'

/** The working copy's own design workflow, whose research is its own agent, provided at `path` alone. @param {string} cwd @param {string} path */
const ownResearcher = (cwd, path) => {
  for (const [file, text] of [['.skraft/design.skraft.dot', readFileSync(PLUGIN_DESIGN, 'utf8').replace('agent="solution-researcher"', 'agent="acme-researcher"')], [path, '---\nname: acme-researcher\ndescription: Researches the solution.\n---\nResearch the solution.\n']]) {
    mkdirSync(dirname(join(cwd, ...file.split('/'))), { recursive: true })
    writeFileSync(join(cwd, ...file.split('/')), text)
  }
}

test('an agent of the working copy is handed over where the host that conducts the design reads its agents, Claude Code under .claude/agents/ and any other under .github/agents/, and is not found elsewhere', async (t) => {
  for (const [client, path, found] of [
    ['claude-code', CLAUDE_AGENT, true], ['claude-code', COPILOT_AGENT, false], ['GitHub Copilot CLI', COPILOT_AGENT, true], ['GitHub Copilot CLI', CLAUDE_AGENT, false],
    ['Visual Studio Code', COPILOT_AGENT, true], ['Visual Studio Code', CLAUDE_AGENT, false],
  ]) {
    const { cwd } = designRepository(t)
    ownResearcher(cwd, path)
    const host = mcpHost({ roots: [cwd], client })
    await host.initialize()

    await host.call('skraft_design', { issue: 42 })
    const step = await host.json('skraft_next')

    assert.deepEqual([step.status, step.code, step.dispatches.map(({ agent }) => agent)], found ? ['dispatch', null, ['acme-researcher']] : ['blocked', 'workflow-invalid', []], `${client} ${path}: ${step.reason}`)
    if (!found) assert.equal(step.reason, '.skraft/design.skraft.dot is invalid: node research: agent acme-researcher not found in the plugin, .claude/agents/ or .github/agents/')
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
