// The skraft-refine workflow ships as a gh-aw package inside the plugin. It owns its prompt and
// its triggers; everything else comes from the plugin's own skills, pinned to its release.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { check } from '../../../scripts/sync-backlog-copies.mjs'

const root = fileURLToPath(new URL('../../../plugins/skraft-backlog/', import.meta.url))
const read = (path) => readFileSync(join(root, path), 'utf8')
const version = JSON.parse(read('plugin.json')).version
const workflow = read('workflows/skraft-refine.md')
const frontmatter = workflow.split('---\n')[1]

test('the workflow runs the same marker check the skill ships, byte for byte', () => {
  assert.deepEqual(check(), [])
})

test('the workflow installs its skills from the checkout of this release, without APM', () => {
  assert.doesNotMatch(frontmatter, /apm\.md|apm-action/)
  assert.match(frontmatter, new RegExp(`SKRAFT_REF: v${version.replaceAll('.', '\\.')}$`, 'm'))
  assert.match(frontmatter, /fetch .*https:\/\/github\.com\/SebastienDegodez\/skraft-plugin "\$SKRAFT_REF"/)
  for (const needed of ['refinement-proposal', 'issue-refinement', 'issue-triage', 'github-issue-search', 'planning-review-criteria', 'backlog-review-lenses']) {
    assert.ok(existsSync(join(root, 'skills', needed, 'SKILL.md')), needed)
  }
  assert.ok(existsSync(join(root, 'skills/refinement-proposal/scripts/check-proposal.mjs')))
})

test('the workflow runs on Claude, on the family its agents run on, and no versioned model', () => {
  assert.match(frontmatter, /^engine: claude$/m)
  assert.match(frontmatter, /^model: sonnet$/m)
})

test('the skills reach both hosts, so `gh aw add --engine copilot` runs the same refinement', () => {
  for (const folder of ['.claude/skills', '.github/skills']) {
    assert.ok(frontmatter.includes(`cp -R .skraft/skraft-plugin/plugins/skraft-backlog/skills/. ${folder}/`), folder)
  }
})

test('the shell rules let a command take arguments: gh-aw turns "node *" into Bash(node), which Claude Code matches exactly', () => {
  const rules = JSON.parse(frontmatter.match(/^ {2}bash: (\[.*\])$/m)[1])
  assert.deepEqual(rules, ['node:*', 'mkdir:*', 'cat:*', 'ls:*'])
})

test('no checkout names a server: gh-aw 1.5 refuses to compile it before the threat detection job', () => {
  assert.doesNotMatch(frontmatter, /github-server-url:/)
})

test('the pre-activation check compares the marker with this release', () => {
  assert.match(frontmatter, new RegExp(`SKRAFT_BACKLOG_VERSION: "${version.replaceAll('.', '\\.')}"`))
})

test('the workflow defines inline the three lenses of a refine review', () => {
  for (const lens of ['planning-invest-lens', 'planning-ac-quality-lens', 'planning-dor-lens']) {
    assert.match(workflow, new RegExp(`^## agent: \`${lens}\`$[\\s\\S]*?^## end agent: \`${lens}\`$`, 'm'), lens)
  }
})

test('each lens runs on the family of its Claude Code agent', () => {
  for (const lens of ['planning-invest-lens', 'planning-ac-quality-lens', 'planning-dor-lens']) {
    const family = read(`com.anthropic.claude-code/agents/${lens}.md`).match(/^model: (\S+)$/m)[1]
    assert.match(workflow, new RegExp(`^## agent: \`${lens}\`\\n---\\nmodel: ${family}$`, 'm'), lens)
  }
})

test('the triggers: new issue, label, comment, and by hand with an issue number and force', () => {
  for (const pattern of [/issues:\n\s+types: \[opened, labeled\]/, /issue_comment:\n\s+types: \[created\]/,
    /workflow_dispatch:\n\s+inputs:\n\s+issue_number:/, /force:\n\s+description: .+\n\s+required: false\n\s+type: boolean/, /reaction: eyes/]) {
    assert.match(frontmatter, pattern)
  }
})

test('no gh-aw command trigger: slash_command checks the issue body of issues: opened and would skip it', () => {
  assert.doesNotMatch(frontmatter, /slash_command|label_command|^\s*command:/m)
})

test('a run started by hand is not cancelled as a bot, and comments on the issue it was given', () => {
  assert.doesNotMatch(frontmatter.match(/skip-bots: \[(.*)\]/)[1], /github-actions/)
  assert.match(frontmatter, /add-comment:\n\s+max: 1\n\s+target: "\*"/)
  assert.match(workflow, /`item_number` set to\s+\$\{\{ needs\.pre_activation\.outputs\.issue \}\}/)
})

test('the agent writes nothing but one comment, through safe outputs', () => {
  assert.match(frontmatter, /^permissions:\n\s+contents: read\n\s+issues: read$/m)
  assert.match(frontmatter, /safe-outputs:\n\s+add-comment:\n\s+max: 1/)
  assert.doesNotMatch(frontmatter, /add-labels|remove-labels|create-issue|update-issue/)
})

test('a job without a model labels the issue once the comment is posted, and alone may write', () => {
  const job = frontmatter.match(/^ {2}label-readiness:\n(?: {4,}.*\n|\n)+/m)[0]
  assert.match(job, /needs: \[pre_activation, activation, safe_outputs\]/)
  assert.match(job, /permissions:\n\s+contents: read\n\s+issues: write/)
  assert.match(job, /skraft-refine-marker\.mjs label\n?\s+--repo "\$REPO" --issue "\$ISSUE"/)
  assert.equal(frontmatter.match(/: write/g).length, 1)
})

test('an edited issue is labelled again by a workflow that calls no model', () => {
  const labels = read('workflows/skraft-refine-labels.yml')
  assert.match(labels, /issues:\n\s+types: \[edited\]/)
  assert.match(labels, /skraft-refine-marker\.mjs label\n?\s+--repo "\$REPO" --issue "\$ISSUE"/)
  assert.match(labels, /uses: actions\/checkout@[0-9a-f]{40}/)
  assert.doesNotMatch(labels, /secrets\./)
})

test('the gh-aw package installs the workflow and the marker check it runs before the agent', () => {
  const manifest = read('aw.yml')
  assert.match(manifest, /^includes:\n\s+- workflows\/skraft-refine\.md$/m)
  assert.match(manifest, /source: workflows\/skraft-refine-labels\.yml\n\s+destination: \.github\/workflows\/skraft-refine-labels\.yml/)
  for (const label of ['skraft-refine', 'skraft/ready', 'skraft/needs-answer']) assert.match(manifest, new RegExp(`^ {4}name: ${label}$`, 'm'))
  assert.match(manifest, /source: workflows\/shared\/skraft-refine-marker\.mjs\n\s+destination: \.github\/workflows\/shared\/skraft-refine-marker\.mjs/)
  assert.match(workflow, /sparse-checkout: \.github\/workflows\/shared\/skraft-refine-marker\.mjs/)
  assert.ok(existsSync(join(root, 'README.md')), 'a gh-aw package needs a README')
})
