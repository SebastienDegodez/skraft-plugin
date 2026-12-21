import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseAgentDescriptor } from '../../../scripts/agent-policy/build-config.mjs'

const PLUGIN = fileURLToPath(new URL('../../../plugins/skraft-framework/', import.meta.url))
const TREES = ['com.anthropic.claude-code/agents', 'com.github.copilot/agents']
const ONLY_IF_ABSENT = 'not already in your context'

const bodyOf = (text) => text.split(/^---$/m).slice(2).join('---')

/** The sentences of a body that send the agent to load a skill the host already preloads from `skills:`. */
const reloads = (text) => {
  const { skills } = parseAgentDescriptor(text)
  return bodyOf(text)
    .split(/(?<=[.:])\s+/)
    .filter((sentence) => /\bloads?\b/i.test(sentence))
    .filter((sentence) => /\bthese skills\b/.test(sentence) || skills.some((skill) => sentence.includes(`\`${skill}\``)))
    .filter((sentence) => !sentence.includes(ONLY_IF_ABSENT))
}

for (const tree of TREES) {
  test(`no agent of ${tree} loads again a skill its host preloaded: it loads one only when its text is absent`, () => {
    const dir = join(PLUGIN, tree)
    const offenders = readdirSync(dir).filter((file) => file.endsWith('.md'))
      .flatMap((file) => reloads(readFileSync(join(dir, file), 'utf8')).map((sentence) => `${file}: ${sentence.slice(0, 120)}`))
    assert.deepEqual(offenders, [])
  })
}
