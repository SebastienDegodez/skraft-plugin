import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createNodeAdapters } from '../../../../plugins/skraft-framework/engine/infrastructure/node-adapters.mjs'
import { PLUGIN_ROOT, tempFolder } from '../support/workspace.mjs'

/** @param {string} root @param {string[]} parts */
const agentFile = (root, ...parts) => {
  mkdirSync(join(root, ...parts.slice(0, -1)), { recursive: true })
  writeFileSync(join(root, ...parts), '---\nname: agent\n---\n')
}

test('an agent skraft ships comes from the plugin; one the working copy defines comes from the repository; its descriptor is the file found', async (t) => {
  const cwd = tempFolder(t)
  agentFile(cwd, '.claude', 'agents', 'acme-security-reviewer.md')
  agentFile(cwd, '.github', 'agents', 'acme-copilot-reviewer.agent.md')
  agentFile(cwd, '.github', 'agents', 'acme-plain-reviewer.md')
  agentFile(cwd, '.claude', 'agents', 'solution-researcher.md')
  const { agentCatalog } = createNodeAdapters({ cwd, pluginRoot: PLUGIN_ROOT })

  assert.equal(await agentCatalog.locate('solution-researcher'), 'plugin')
  assert.equal(await agentCatalog.locate('acme-security-reviewer'), 'repository')
  assert.equal(await agentCatalog.locate('acme-copilot-reviewer'), 'repository')
  assert.equal(await agentCatalog.locate('acme-plain-reviewer'), 'repository')
  assert.equal(await agentCatalog.locate('acme-unknown'), null)
  assert.equal(await agentCatalog.descriptor('solution-researcher'), join(PLUGIN_ROOT, 'com.anthropic.claude-code', 'agents', 'solution-researcher.md'))
  assert.equal(await agentCatalog.descriptor('acme-copilot-reviewer'), join(cwd, '.github', 'agents', 'acme-copilot-reviewer.agent.md'))
  assert.equal(await agentCatalog.descriptor('acme-unknown'), null)
})

test('a lens names its gates in the Name column of its gate table, read up to the table\'s end, CRLF lines too; a descriptor without that column, or nobody\'s, names none', async (t) => {
  const cwd = tempFolder(t)
  mkdirSync(join(cwd, '.claude', 'agents'), { recursive: true })
  writeFileSync(join(cwd, '.claude', 'agents', 'acme-lens.md'), [
    '---', 'name: acme-lens', '---', '', '| Gate | Name | Criterion | Severity |', '|---|---|---|---|',
    '| A1 |  Prices in cents  | Every price is in cents. | high |', '| A2 | Rounding | Rounding is half-even. | low |', '',
    '| Other | Table |', '|---|---|', '| X9 | not a gate |', '',
  ].join('\n'))
  writeFileSync(join(cwd, '.claude', 'agents', 'acme-old-lens.md'), ['| Gate | Criterion | Severity |', '|---|---|---|', '| A1 | Every price is in cents. | high |'].join('\n'))
  writeFileSync(join(cwd, '.claude', 'agents', 'acme-windows-lens.md'), ['---', 'name: acme-windows-lens', '---', '', '| Gate | Name | Criterion | Severity |', '|---|---|---|---|', '| A1 | Cents | Every price is in cents. | high |', '| A2 | Rounding | Rounding is half-even. | low |', ''].join('\r\n'))
  writeFileSync(join(cwd, '.claude', 'agents', 'acme-last-lens.md'), ['| Gate | Name | Criterion | Severity |', '|---|---|---|---|', '| A1 | Cents | Every price is in cents. | high |'].join('\n'))
  const { agentCatalog } = createNodeAdapters({ cwd, pluginRoot: PLUGIN_ROOT })

  assert.deepEqual(await agentCatalog.gateNames('acme-lens'), { A1: 'Prices in cents', A2: 'Rounding' })
  assert.deepEqual(await agentCatalog.gateNames('acme-last-lens'), { A1: 'Cents' })
  assert.deepEqual(await agentCatalog.gateNames('acme-old-lens'), {})
  assert.deepEqual(await agentCatalog.gateNames('acme-windows-lens'), { A1: 'Cents', A2: 'Rounding' })
  assert.deepEqual(await agentCatalog.gateNames('acme-unknown'), {})
  assert.deepEqual(await agentCatalog.gateNames('mock-fidelity-lens'), { M1: 'Strategy followed', M2: 'Mock wired', M3: 'No real downstream call', M4: 'Double of the downstream' })
})

test('an agent shipped in only one of the plugin trees still comes from the plugin', async (t) => {
  const cwd = tempFolder(t)
  const pluginRoot = tempFolder(t)
  agentFile(pluginRoot, 'com.github.copilot', 'agents', 'copilot-only.agent.md')
  agentFile(pluginRoot, 'com.anthropic.claude-code', 'agents', 'claude-only.md')
  const { agentCatalog } = createNodeAdapters({ cwd, pluginRoot })

  assert.equal(await agentCatalog.locate('copilot-only'), 'plugin')
  assert.equal(await agentCatalog.locate('claude-only'), 'plugin')
})

test('a name that is not a kebab-case agent id is never looked up as a path', async (t) => {
  const cwd = tempFolder(t)
  agentFile(cwd, '.claude', 'evil.md')
  agentFile(cwd, '.claude', 'agents', 'Upper.md')
  const { agentCatalog } = createNodeAdapters({ cwd, pluginRoot: PLUGIN_ROOT })

  assert.equal(await agentCatalog.locate('../evil'), null)
  assert.equal(await agentCatalog.locate('acme/../../evil'), null)
  assert.equal(await agentCatalog.locate('Upper'), null)
  assert.equal(await agentCatalog.locate(''), null)
})

test('each host finds only the agents it can start: Claude Code those of .claude/agents/, Copilot those of .github/agents/', async (t) => {
  const cwd = tempFolder(t)
  const pluginRoot = tempFolder(t)
  agentFile(cwd, '.claude', 'agents', 'acme-claude-reviewer.md')
  agentFile(cwd, '.github', 'agents', 'acme-copilot-reviewer.agent.md')
  agentFile(cwd, '.github', 'agents', 'acme-plain-reviewer.md')
  agentFile(pluginRoot, 'com.github.copilot', 'agents', 'copilot-only.agent.md')
  agentFile(pluginRoot, 'com.anthropic.claude-code', 'agents', 'claude-only.md')
  const claude = createNodeAdapters({ cwd, pluginRoot, agentHost: 'claude-code' }).agentCatalog
  const copilot = createNodeAdapters({ cwd, pluginRoot, agentHost: 'copilot' }).agentCatalog

  assert.deepEqual(
    await Promise.all(['acme-claude-reviewer', 'acme-copilot-reviewer', 'acme-plain-reviewer', 'claude-only', 'copilot-only'].map((id) => claude.locate(id))),
    ['repository', null, null, 'plugin', null],
  )
  assert.deepEqual(
    await Promise.all(['acme-claude-reviewer', 'acme-copilot-reviewer', 'acme-plain-reviewer', 'claude-only', 'copilot-only'].map((id) => copilot.locate(id))),
    [null, 'repository', 'repository', null, 'plugin'],
  )
})

test('the skills an agent lists under skills:, as a block or a flow list, quoted or not, are found in the plugin first, then in the working copy; one found nowhere is reported missing', async (t) => {
  const cwd = tempFolder(t)
  const pluginRoot = tempFolder(t)
  const skill = (root, ...parts) => {
    mkdirSync(join(root, ...parts), { recursive: true })
    writeFileSync(join(root, ...parts, 'SKILL.md'), `# ${parts.at(-1)}\n`)
  }
  skill(pluginRoot, 'skills', 'review-criteria')
  skill(cwd, '.github', 'skills', 'acme-rules')
  skill(cwd, '.claude', 'skills', 'review-criteria')
  mkdirSync(join(pluginRoot, 'com.anthropic.claude-code', 'agents'), { recursive: true })
  writeFileSync(join(pluginRoot, 'com.anthropic.claude-code', 'agents', 'acme-lens.md'), [
    '---', 'name: acme-lens', 'metadata:', '  skills:', '    - review-criteria', '    - "acme-rules"  # house rules', '    - nowhere', '    - ../escape', '  other: 1', '---', '# Acme lens',
  ].join('\n'))
  mkdirSync(join(cwd, '.claude', 'agents'), { recursive: true })
  writeFileSync(join(cwd, '.claude', 'agents', 'plain-lens.md'), '---\nname: plain-lens\n---\n# Plain\n')
  writeFileSync(join(cwd, '.claude', 'agents', 'flow-lens.md'), "---\nname: flow-lens\nskills: [review-criteria, 'acme-rules', nowhere]  # one line\n---\n# Flow\n")
  const { agentCatalog } = createNodeAdapters({ cwd, pluginRoot })

  assert.deepEqual(await agentCatalog.skills('acme-lens'), {
    found: [
      { name: 'review-criteria', path: join(pluginRoot, 'skills', 'review-criteria', 'SKILL.md'), text: '# review-criteria\n' },
      { name: 'acme-rules', path: join(cwd, '.github', 'skills', 'acme-rules', 'SKILL.md'), text: '# acme-rules\n' },
    ],
    missing: ['nowhere'],
  })
  assert.deepEqual(await agentCatalog.skills('flow-lens'), {
    found: [
      { name: 'review-criteria', path: join(pluginRoot, 'skills', 'review-criteria', 'SKILL.md'), text: '# review-criteria\n' },
      { name: 'acme-rules', path: join(cwd, '.github', 'skills', 'acme-rules', 'SKILL.md'), text: '# acme-rules\n' },
    ],
    missing: ['nowhere'],
  })
  const none = { found: [], missing: [] }
  assert.deepEqual(await agentCatalog.skills('plain-lens'), none)
  assert.deepEqual(await agentCatalog.skills('unknown-lens'), none)
  assert.deepEqual(await agentCatalog.skills('../acme-lens'), none)
  assert.deepEqual(await agentCatalog.skill('review-criteria'), { name: 'review-criteria', path: join(pluginRoot, 'skills', 'review-criteria', 'SKILL.md'), text: '# review-criteria\n' })
  assert.deepEqual(await agentCatalog.skill('acme-rules'), { name: 'acme-rules', path: join(cwd, '.github', 'skills', 'acme-rules', 'SKILL.md'), text: '# acme-rules\n' })
  assert.equal(await agentCatalog.skill('nowhere'), null)
  assert.equal(await agentCatalog.skill('../skills/review-criteria'), null)
})

test('the plugin ships the mocking skill of each strategy, the contract testing skills a component brief can name and the review criteria a brief tells to check against', async (t) => {
  const { agentCatalog } = createNodeAdapters({ cwd: tempFolder(t), pluginRoot: PLUGIN_ROOT })
  const names = [
    ...['dotnet', 'python', 'typescript'].flatMap((family) => [`mocking-microcks-${family}`, `mocking-inprocess-${family}`]),
    'contract-testing', 'contract-testing-dotnet', 'contract-testing-java', 'contract-testing-python', 'acceptance-review-criteria',
    'acceptance-review-coverage', 'acceptance-review-business-alignment', 'acceptance-review-testability', 'acceptance-review-boundary-enforcement',
  ]

  const located = await Promise.all(names.map(async (name) => (await agentCatalog.skill(name))?.path ?? null))
  assert.deepEqual(located, names.map((name) => join(PLUGIN_ROOT, 'skills', name, 'SKILL.md')))
})

test('every lens the plugin ships points its brief at a skill file that exists', async (t) => {
  const { agentCatalog } = createNodeAdapters({ cwd: tempFolder(t), pluginRoot: PLUGIN_ROOT })

  const located = async (agent) => (await agentCatalog.skills(agent)).found.map(({ name, path }) => ({ name, path }))
  assert.deepEqual(await located('consistency-lens'), [{ name: 'architecture-review-criteria', path: join(PLUGIN_ROOT, 'skills', 'architecture-review-criteria', 'SKILL.md') }])
  assert.deepEqual(await located('coverage-lens'), ['acceptance-review-criteria', 'acceptance-review-coverage'].map((name) => ({ name, path: join(PLUGIN_ROOT, 'skills', name, 'SKILL.md') })))
})
