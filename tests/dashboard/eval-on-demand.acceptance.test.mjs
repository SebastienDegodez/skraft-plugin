import { deepStrictEqual, strictEqual } from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it } from 'node:test'

import { parseYaml } from '../../eng/lib/yaml-parser.mjs'

const repoRoot = resolve(join(dirname(fileURLToPath(import.meta.url)), '../..'))
const workflow = parseYaml(readFileSync(join(repoRoot, '.github/workflows/skill-evaluation.yml'), 'utf8'))

const OWNER = 'octo-owner'

// GitHub's expression syntax read as JavaScript: the operators are the same for
// the strings compared here, and an absent context field reads as empty.
function holds(expression, context) {
  const read = (path) => path.split('.').reduce((node, key) => node?.[key], context) ?? ''
  const source = String(expression)
    .replace(/^\s*\$\{\{|\}\}\s*$/g, '')
    .replace(/'[^']*'|\b(?:github|inputs|needs)(?:\.[A-Za-z_-]+)+/g, (token) => (token.startsWith("'") ? token : `read(${JSON.stringify(token)})`))
  return Boolean(new Function('read', 'cancelled', `return (${source})`)(read, () => false))
}

const event = ({ name = 'pull_request', action = 'synchronize', label, by = OWNER, models = '', count = '2' } = {}) => ({
  github: {
    event_name: name,
    repository: 'octo-owner/repo',
    repository_owner: OWNER,
    triggering_actor: by,
    event: name === 'pull_request'
      ? { action, label: label && { name: label }, pull_request: { head: { repo: { full_name: 'octo-owner/repo' } } } }
      : {},
  },
  inputs: { models },
  needs: { plan: { result: 'success', outputs: { count } }, 'evaluate-subject': { result: 'skipped' } },
})

const runs = (job, when) => holds(workflow.jobs[job].if, event(when))

describe('who and what may spend evaluation tokens', () => {
  it('starts on a pull request, a label or a manual run, never on a schedule', () => {
    deepStrictEqual(Object.keys(workflow.on).sort(), ['pull_request', 'workflow_dispatch'])
    deepStrictEqual(workflow.on.pull_request.types, ['opened', 'synchronize', 'reopened', 'labeled'])
  })

  it('evaluates nothing when a pull request is opened or pushed, but still says what changed', () => {
    for (const action of ['opened', 'synchronize', 'reopened']) {
      strictEqual(runs('evaluate-subject', { action }), false, action)
      strictEqual(runs('plan', { action }), true, action)
      strictEqual(runs('evaluate-pr', { action }), true, action)
    }
  })

  it('evaluates when the owner puts the `evaluate` label, and only the subjects left to run', () => {
    strictEqual(runs('evaluate-subject', { action: 'labeled', label: 'evaluate' }), true)
    strictEqual(runs('evaluate-subject', { action: 'labeled', label: 'evaluate', count: '0' }), false)
  })

  it('ignores every other label', () => {
    for (const job of ['lint', 'plan', 'evaluate-subject']) strictEqual(runs(job, { action: 'labeled', label: 'bug' }), false, job)
  })

  it('spends nothing for anyone but the owner: label, re-run, manual run, model comparison', () => {
    strictEqual(runs('evaluate-subject', { action: 'labeled', label: 'evaluate', by: 'someone' }), false)
    strictEqual(runs('evaluate-subject', { name: 'workflow_dispatch', by: 'someone' }), false)
    strictEqual(runs('compare-matrix', { name: 'workflow_dispatch', models: 'a,b', by: 'someone' }), false)
    strictEqual(runs('compare-models', { name: 'workflow_dispatch', models: 'a,b', by: 'someone' }), false)
    strictEqual(runs('evaluate-subject', { name: 'workflow_dispatch' }), true)
    strictEqual(runs('compare-matrix', { name: 'workflow_dispatch', models: 'a,b' }), true)
    strictEqual(runs('compare-models', { name: 'workflow_dispatch', models: 'a,b' }), true)
  })

  it('never lets a push or another label cancel an evaluation already paid for', () => {
    const cancels = (when) => holds(workflow.concurrency['cancel-in-progress'], event(when))
    strictEqual(cancels({ action: 'synchronize' }), true)
    strictEqual(cancels({ action: 'labeled', label: 'evaluate' }), false)
    strictEqual(cancels({ name: 'workflow_dispatch' }), false)
    const group = workflow.concurrency.group
    strictEqual(group.includes("github.event.action == 'labeled'"), true, group)
  })
})
