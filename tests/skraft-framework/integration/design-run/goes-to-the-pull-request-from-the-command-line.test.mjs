// A design run as a developer's chat conducts it from the command line: `skraft design` starts
// it, then `skraft next` and `skraft record` take it to the architecture pull request. git is
// real and pushes to a bare repository on disk, gh is the fake of the design forge, the agents
// are the scripted LLM.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { conduct } from '../agent-loop/simulated-conductor.mjs'
import { HOST, LOGIN, REPOSITORY } from '../support/design-forge.mjs'
import { architect, BRIEF, CONTEXT_MAP, designRepository as repository, SLUG, STORY } from '../support/design-repository.mjs'
import { scriptedLlm } from '../support/pipeline-repository.mjs'
import { SKRAFT_MJS, git, journal, readJson, skraft } from '../support/workspace.mjs'

test('skraft design starts the design of a story, which the loop then takes to its architecture pull request', async (t) => {
  const forge = repository(t)
  const { cwd, root } = forge

  const started = await skraft(cwd, ['design', '--issue', '42'])
  assert.deepEqual(started, { status: 0, stdout: `skraft ${SLUG}: ready — ${SLUG} is the active design run\n`, stderr: '' })
  assert.equal(journal(cwd, SLUG)[0].kind, 'design')

  const llm = scriptedLlm({ cwd, slug: SLUG, acts: { 'solution-architect': [architect] } })
  const { step } = await conduct(cwd, llm)
  assert.equal(step.status, 'done', JSON.stringify(step))
  assert.deepEqual(llm.dispatched.map(({ agent }) => agent), ['solution-researcher', 'solution-architect', 'pr-writer'])

  // The signed-in user keeps two comments on the issue: the run's progress, and its research, once.
  assert.deepEqual(forge.comments(42).map(({ by, body }) => [by, body.split('\n')[0]]), [[LOGIN, `<!-- skraft:issue-progress slug=${SLUG} -->`], [LOGIN, '<!-- skraft:research:v1 -->']])
  assert.match(forge.comments(42)[1].body, /No payment code exists yet\./)
  // The run's branch is on the remote, with the brief of the story and what it relies on.
  const pushed = git(join(root, 'remote.git'), 'ls-tree', '-r', '--name-only', `design/${SLUG}`).split('\n')
  for (const path of [BRIEF, CONTEXT_MAP]) assert.ok(pushed.includes(path), `${path} is not pushed: ${pushed.join(', ')}`)
  // One pull request, a draft as every run opens it, typed as documentation, that refers to its issue and never closes it.
  const [pull, ...others] = forge.pulls()
  assert.deepEqual(others, [])
  assert.deepEqual([pull.repo, pull.base, pull.head, pull.title, pull.draft], [`${HOST}/${REPOSITORY}`, 'main', `design/${SLUG}`, 'docs: Pay by card at checkout', true])
  assert.match(pull.body, /^Refs #42$/m)
  assert.doesNotMatch(pull.body, /Closes #42/)
  assert.deepEqual(journal(cwd, SLUG).filter(({ type }) => type === 'architecture.pass-completed').map(({ stories, next }) => [stories, next]), [[[42], 'COMPLETE']])
})

test('a working copy with no skraft-config.json is designed from the command line to its architecture pull request, on the consent its developer keeps in skraft-config.local.json', async (t) => {
  const forge = repository(t, { team: false })
  const { cwd } = forge

  const started = await skraft(cwd, ['design', '--issue', '42'])
  assert.equal(started.status, 0, started.stdout)
  assert.deepEqual(readJson(join(cwd, '.copilot-tracking', 'skraft-plans', SLUG, 'plans', 'components.json')), [{ name: 'working-copy', root: '.', stack: 'javascript' }])
  const llm = scriptedLlm({ cwd, slug: SLUG, acts: { 'solution-architect': [architect] } })
  const { step } = await conduct(cwd, llm)

  assert.equal(step.status, 'done', JSON.stringify(step))
  assert.deepEqual(forge.pulls().map(({ head, title }) => [head, title]), [[`design/${SLUG}`, 'docs: Pay by card at checkout']])
  assert.throws(() => readFileSync(join(cwd, 'skraft-config.json')), /ENOENT/)
})

test('skraft design --json prints the outcome of the start, and its exit tells a start that is not ready; --mode ci starts the run of a CI workflow', async (t) => {
  const forge = repository(t)
  const { cwd } = forge
  const ready = await skraft(cwd, ['design', '--issue', '42', '--mode', 'ci', '--json'])
  assert.deepEqual([ready.status, JSON.parse(ready.stdout), ready.stderr], [0, { status: 'ready', slug: SLUG, phase: null, code: null, reason: `${SLUG} is the active design run` }, ''])
  assert.equal(journal(cwd, SLUG)[0].mode, 'ci')

  const other = repository(t, { issues: {} })
  const refused = await skraft(other.cwd, ['design', '--issue', '42'])
  assert.equal(refused.status, 1)
  assert.match(refused.stdout, /^skraft: (refused|blocked) \(\S+\) — .+\n$/)
  assert.doesNotMatch(`${refused.stdout}${refused.stderr}`, /Could not resolve|GraphQL/)
  assert.deepEqual(readFileSync(join(other.cwd, '.gitignore'), 'utf8'), '.copilot-tracking/\nreports/\nskraft-config.local.json\n')
})

test('the skraft executable starts the design of the open stories under an epic', (t) => {
  const { cwd, env } = repository(t, { slug: 'epic-7', issues: { 7: { title: 'Checkout', children: [42, 43] }, 42: STORY, 43: { ...STORY, title: 'Receipt by mail', state: 'CLOSED' }, 44: STORY } })
  const home = `${cwd}-home`
  const run = spawnSync(process.execPath, [SKRAFT_MJS, 'design', '--epic', '7', '--json'], { cwd, encoding: 'utf8', env: { ...env, HOME: home, USERPROFILE: home } })
  assert.deepEqual([run.status, JSON.parse(run.stdout), run.stderr], [0, { status: 'ready', slug: 'epic-7', phase: null, code: null, reason: 'epic-7 is the active design run' }, ''])
  assert.equal(journal(cwd, 'epic-7')[0].kind, 'design')
  assert.deepEqual(readJson(join(cwd, '.copilot-tracking', 'skraft-plans', 'epic-7', 'plans', 'architecture-scope.json')).stories.map(({ number }) => number), [42])
})

test('skraft design takes one story or one epic, by its number', async (t) => {
  const { cwd } = repository(t)
  for (const args of [[], ['--issue', '42', '--epic', '7'], ['--issue', '0'], ['--issue', 'abc'], ['--epic', '-3'], ['--issue', '4.2'], ['--issue', '42', '--slug', 'x'], ['42']]) {
    const run = await skraft(cwd, ['design', ...args])
    assert.equal(run.status, 2, args.join(' '))
    assert.match(run.stderr, /skraft design \(--issue <number> \| --epic <number>\) \[--mode interactive\|ci\] \[--json\]/, args.join(' '))
    assert.equal(run.stdout, '')
  }
  assert.throws(() => journal(cwd, SLUG), /ENOENT/)
})
