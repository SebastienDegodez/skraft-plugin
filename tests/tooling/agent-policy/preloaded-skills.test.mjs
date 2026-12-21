import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseAgentDescriptor } from '../../../scripts/agent-policy/build-config.mjs'

const PLUGIN = fileURLToPath(new URL('../../../plugins/skraft-framework/', import.meta.url))
const TREES = ['com.anthropic.claude-code/agents', 'com.github.copilot/agents']
// The line Claude Code writes above a skill it gives an agent: a sign to look for, where "already in
// your context" alone made agents skip skills they had never received.
const PRELOAD_SIGN = /\b(?:except one|unless) your context already holds (?:it )?whole under a line `Base directory for this skill:/

const bodyOf = (text) => text.split(/^---$/m).slice(2).join('---')

/** The sentences of a body that send the agent to load a skill the host already preloads from `skills:`. */
const reloads = (text) => {
  const { skills } = parseAgentDescriptor(text)
  return bodyOf(text)
    .split(/(?<=[.:])\s+/)
    .filter((sentence) => /\bloads?\b/i.test(sentence))
    .filter((sentence) => /\bthese skills\b/.test(sentence) || skills.some((skill) => sentence.includes(`\`${skill}\``)))
    .filter((sentence) => !PRELOAD_SIGN.test(sentence))
}

for (const tree of TREES) {
  test(`no agent of ${tree} loads again a skill its host preloaded: it loads each one unless it sees the preload line`, () => {
    const dir = join(PLUGIN, tree)
    const offenders = readdirSync(dir).filter((file) => file.endsWith('.md'))
      .flatMap((file) => reloads(readFileSync(join(dir, file), 'utf8')).map((sentence) => `${file}: ${sentence.slice(0, 120)}`))
    assert.deepEqual(offenders, [])
  })
}
