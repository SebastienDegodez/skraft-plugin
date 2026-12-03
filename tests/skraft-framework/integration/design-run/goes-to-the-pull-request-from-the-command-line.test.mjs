// A design run as a developer's chat conducts it from the command line: `skraft design` starts
// it, then `skraft next` and `skraft record` take it to the architecture pull request. git is
// real and pushes to a bare repository on disk, gh is the fake of the design forge, the agents
// are the scripted LLM.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { conduct } from '../agent-loop/simulated-conductor.mjs'
import { designForge, HOST, LOGIN, REPOSITORY } from '../support/design-forge.mjs'
import { fillOutputs, scriptedLlm, SETTLED_PUBLISH, writeResult } from '../support/pipeline-repository.mjs'
import { SKRAFT_MJS, commitAll, git, journal, readJson, skraft } from '../support/workspace.mjs'

const SLUG = 'issue-42'
const ADR = 'docs/adr/adr-001-card-provider.md'
const CONTEXT_MAP = 'docs/architecture/context-map.md'
const BRIEF = `docs/architecture/runs/${SLUG}/42-card-checkout.md`
const STORY = Object.freeze({ title: 'Card checkout', body: 'AC-1: the receipt is visible.' })

/** @param {string} cwd @param {string} path @param {string} text */
const write = (cwd, path, text) => {
  mkdirSync(dirname(join(cwd, ...path.split('/'))), { recursive: true })
  writeFileSync(join(cwd, ...path.split('/')), text)
}

/**
 * The working copy of a developer who consented to publish, on the branch of a design run, that
 * of story 42 unless `slug` names another, with one Accepted ADR; its origin names the forge and
 * pushes to a bare repository beside it.
 * @param {import('node:test').TestContext} t @param {Parameters<typeof designForge>[1] & { slug?: string }} [options]
 */
const repository = (t, { slug = SLUG, ...options } = {}) => {
  const forge = designForge(t, { first: true, issues: { 42: STORY }, ...options })
  const { cwd, root } = forge
  git(root, 'init', '-q', '--bare', 'remote.git')
  git(cwd, 'config', 'remote.origin.pushurl', join(root, 'remote.git'))
  const config = { publish: { ...SETTLED_PUBLISH, pullRequest: true }, components: [{ name: 'api', root: '.', stack: 'javascript', mocking: { strategy: 'inprocess' }, paths: { src: ['src'], tests: ['tests'] }, commands: { test: 'node --test' } }] }
  write(cwd, 'skraft-config.json', `${JSON.stringify(config, null, 2)}\n`)
  write(cwd, 'skraft-config.local.json', `${JSON.stringify({ configurationConfirmed: true })}\n`)
  write(cwd, '.gitignore', '.copilot-tracking/\nreports/\nskraft-config.local.json\n')
  write(cwd, ADR, '<!-- markdownlint-disable-file -->\n---\nstatus: Accepted\n---\n')
  commitAll(cwd)
  git(cwd, 'switch', '-q', '-c', `design/${slug}`)
  return forge
}

const GLOSSARY = '# Context map\n\n## Glossary\n\n| Term | Context | Meaning |\n| --- | --- | --- |\n| Receipt | Checkout | What the customer keeps of a payment |\n'

/** The solution architect of a design run: its consistency matrix, one brief per story of its pass, and the context map they rely on. @type {import('../support/pipeline-repository.mjs').Act} */
const architect = (brief, { cwd, slug }) => {
  fillOutputs(brief, 'The card checkout lives in the api.\n')
  const { stories } = readJson(join(cwd, '.copilot-tracking', 'skraft-plans', slug, 'plans', 'architecture-pass.json'))
  for (const story of stories) {
    const header = { version: 1, issue: story.number, forge: story.forge, repository: story.repository, bodySha256: story.bodySha256, components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [ADR] }], adrs: [ADR], documents: [CONTEXT_MAP] }
    write(cwd, `docs/architecture/runs/${slug}/${story.number}-card-checkout.md`, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(header)}\n-->\n\n# Checkout\n`)
  }
  write(cwd, CONTEXT_MAP, GLOSSARY)
  writeFileSync(join(dirname(brief.outputs[0]), `consistency-matrix-${slug}.md`), `| ADR | Verdict |\n- docs-relied-on: ${CONTEXT_MAP}\n- consistency-gate: PASS\n`)
  writeResult(brief, { status: 'done', summary: 'brief written' })
}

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

test('skraft design --json prints the outcome of the start, and its exit tells a start that is not ready', async (t) => {
  const forge = repository(t)
  const { cwd } = forge
  const ready = await skraft(cwd, ['design', '--issue', '42', '--json'])
  assert.deepEqual([ready.status, JSON.parse(ready.stdout), ready.stderr], [0, { status: 'ready', slug: SLUG, phase: null, code: null, reason: `${SLUG} is the active design run` }, ''])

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
    assert.match(run.stderr, /skraft design \(--issue <number> \| --epic <number>\) \[--json\]/, args.join(' '))
    assert.equal(run.stdout, '')
  }
  assert.throws(() => journal(cwd, SLUG), /ENOENT/)
})
