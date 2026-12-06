import { isAbsolute, relative, resolve } from 'node:path'
import { readFileSync } from 'node:fs'

import { behaviourHash } from '../lib/descriptor-hash.mjs'
import { readFrontMatter } from '../lib/front-matter.mjs'

const pluginAgent = (relativePath) => `plugins/skraft-framework/com.github.copilot/agents/${relativePath.split('/').at(-1)}.agent.md`
const backlogAgent = (id) => `plugins/skraft-backlog/com.github.copilot/agents/${id}.agent.md`

const AGENT_PATHS = new Map([
  ['skraft-orchestrator', pluginAgent('skraft-orchestrator')],
  // skraft-backlog plugin. The developer invokes the discoverer directly and it
  // dispatches its own lenses at its review gate; the lenses are allowlisted so a
  // suite can name them in `tags.subagents` and grade the dispatch.
  ['backlog-discoverer', backlogAgent('backlog-discoverer')],
  ['discovery-completeness-lens', backlogAgent('discovery-completeness-lens')],
  ['discovery-prioritization-lens', backlogAgent('discovery-prioritization-lens')],
  ['discovery-duplicate-lens', backlogAgent('discovery-duplicate-lens')],
  ['solution-researcher', pluginAgent('solution-researcher')],
  ['solution-architect', pluginAgent('solution-architect')],
  ['light-designer', pluginAgent('light-designer')],
  ['reply-interpreter', pluginAgent('reply-interpreter')],
  ['acceptance-designer', pluginAgent('acceptance-designer')],
  ['software-engineer', pluginAgent('software-engineer')],
  ['architecture-boundaries-lens', pluginAgent('reviewer-lenses/architecture-boundaries-lens')],
  ['cold-reader-lens', pluginAgent('reviewer-lenses/cold-reader-lens')],
  ['test-integrity-lens', pluginAgent('reviewer-lenses/test-integrity-lens')],
  // The handbook reconciler chain. It lives under .github/agents/ rather than
  // plugins/: it maintains the documentation of the plugin and is not itself part
  // of what ships to a consumer repository. The four specialists are here so a
  // stimulus can name them in `tags.subagents` — the orchestrator's whole job is
  // dispatching them, so a suite that could not register them would grade a
  // monologue.
  ['skraft-docs-orchestrator', '.github/agents/skraft-docs-orchestrator.agent.md'],
  ['skraft-docs-placement-architect', '.github/agents/skraft-docs-placement-architect.agent.md'],
  ['skraft-docs-derived-writer', '.github/agents/skraft-docs-derived-writer.agent.md'],
  ['skraft-docs-editorial-writer', '.github/agents/skraft-docs-editorial-writer.agent.md'],
  ['skraft-docs-reviewer', '.github/agents/skraft-docs-reviewer.agent.md'],
])

const posix = (value) => value.split('\\').join('/')

/** The allowlisted descriptor path of an agent id, or undefined. */
export const agentPathOf = (id) => AGENT_PATHS.get(id)

/**
 * The skills an agent loads: the top-level `skills` the host preloads, then its
 * `metadata.on_demand_skills`.
 *
 * @param {string} content the descriptor
 * @returns {string[]}
 */
export const agentSkills = (content) => [...topLevelSequence(content, 'skills'), ...metadataSequence(content, 'on_demand_skills')]

const topLevelSequence = (content, key) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)
  if (!match) return []
  const lines = match[1].split(/\r?\n/)
  const start = lines.findIndex((line) => new RegExp(`^${key}:\\s*$`).test(line))
  if (start < 0) return []
  const values = []
  for (let index = start + 1; index < lines.length; index += 1) {
    const item = /^\s*-\s+(.+?)\s*$/.exec(lines[index])
    if (!item || /^\S/.test(lines[index])) break
    values.push(item[1])
  }
  return values
}

export const metadataSequence = (content, key) => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content)
  if (!match) return []

  const lines = match[1].split(/\r?\n/)
  const metadataStart = lines.findIndex((line) => /^metadata:\s*$/.test(line))
  if (metadataStart < 0) return []

  let keyStart = -1
  for (let index = metadataStart + 1; index < lines.length; index += 1) {
    if (/^\S/.test(lines[index])) break
    if (new RegExp(`^  ${key}:\\s*$`).test(lines[index])) {
      keyStart = index
      break
    }
  }
  if (keyStart < 0) return []

  const values = []
  for (let index = keyStart + 1; index < lines.length; index += 1) {
    const item = /^    -\s+(.+?)\s*$/.exec(lines[index])
    if (item) {
      values.push(item[1])
      continue
    }
    if (/^\s*$/.test(lines[index])) continue
    break
  }
  return values
}

const assertInside = (repoRoot, path, label) => {
  const rel = relative(repoRoot, path)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`${label} escapes repository root`)
}

// The plugin directory an allowlisted path belongs to, e.g. plugins/skraft-backlog.
export const pluginDirectoryOf = (relativePath) => posix(relativePath).split('/').slice(0, 2).join('/')

export const loadAgentDescriptor = (repoRoot, id) => {
  const relativePath = AGENT_PATHS.get(id)
  if (!relativePath) throw new Error(`Agent is not allowlisted: ${id || '<missing>'}`)

  const normalizedRoot = resolve(repoRoot)
  const path = resolve(normalizedRoot, relativePath)
  assertInside(normalizedRoot, path, 'Agent path')

  const content = readFileSync(path, 'utf8')
  const { data, body } = readFrontMatter(content)
  const name = String(data.name ?? '')
  if (!name) throw new Error(`Agent has no name: ${relativePath}`)

  const skills = agentSkills(content)
  const pluginDirectory = relativePath.startsWith('plugins/') ? pluginDirectoryOf(relativePath) : null

  return {
    id,
    name,
    path: posix(relative(normalizedRoot, path)),
    pluginDirectory,
    sha256: behaviourHash(content),
    description: String(data.description ?? ''),
    declaredModel: String(data.model ?? ''),
    tools: Array.isArray(data.tools) ? data.tools : [],
    skills,
    prompt: body,
  }
}
