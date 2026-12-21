// `skraft draft` while a design run waits on a person for the stories its architect cannot
// design: git is real and pushes to a bare repository on disk, gh is the fake of the design
// forge, the agents are the scripted LLM.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { conduct } from '../agent-loop/simulated-conductor.mjs'
import { HOST, REPOSITORY } from '../support/design-forge.mjs'
import { designRepository as repository } from '../support/design-repository.mjs'
import { git, journal, skraft } from '../support/workspace.mjs'
import { EPIC, SLUG, waitingDesign } from './waiting-design.mjs'

const PULL = `https://${HOST}/${REPOSITORY}/pull/7`

const shown = (forge) => forge.pulls().map(({ number, base, head, title, draft, state }) => [number, base, head, title, draft, state])

test('skraft draft pushes the branch of a design that waits on a person and opens its pull request as a draft, which the run then brings up to date and makes ready for review where skraft-config.json asks for no draft', async (t) => {
  const forge = await waitingDesign(t, { draft: false })
  const { cwd, root, llm } = forge

  assert.deepEqual(await skraft(cwd, ['draft']), { status: 0, stdout: `pull request #7 opened as a draft: ${PULL}\n`, stderr: '' })

  assert.deepEqual(shown(forge), [[7, 'main', `design/${SLUG}`, 'docs: Checkout', true, 'OPEN']])
  const pushed = git(join(root, 'remote.git'), 'ls-tree', '-r', '--name-only', `design/${SLUG}`).split('\n')
  assert.ok(pushed.includes(`docs/architecture/runs/${SLUG}/42-card-checkout.md`), pushed.join(', '))
  assert.match(forge.pulls()[0].body, /^- #43: No one decided who owns a refund\.$/m)

  // Asked again with --json, the outcome is the use case's; the pull request is the same one.
  const again = await skraft(cwd, ['draft', '--json'])
  assert.deepEqual([again.status, Object.keys(JSON.parse(again.stdout)), JSON.parse(again.stdout).ok, again.stderr, shown(forge).length], [0, ['ok', 'slug', 'code', 'reason'], true, '', 1])

  const { step } = await conduct(cwd, llm)
  assert.equal(step.status, 'done', JSON.stringify(step))
  assert.deepEqual(shown(forge), [[7, 'main', `design/${SLUG}`, 'docs: Checkout', false, 'OPEN']])
  assert.deepEqual(journal(cwd, SLUG).filter(({ type }) => type === 'pull-request.opened').map(({ number, draft }) => [number, draft]), [[7, true]])
  assert.deepEqual(journal(cwd, SLUG).filter(({ type }) => type === 'pull-request.ready').map(({ number, url }) => [number, url]), [[7, PULL]])
})

test('skraft draft says why it publishes nothing, on stderr or as JSON, and takes no other argument', async (t) => {
  const { cwd } = repository(t, { slug: SLUG, issues: EPIC })
  const idle = 'no active pipeline in this working copy (.copilot-tracking/skraft-plans/.active-slug); start one with an explicit slug'
  assert.deepEqual(await skraft(cwd, ['draft']), { status: 1, stdout: '', stderr: `${idle}\n` })

  assert.equal((await skraft(cwd, ['design', '--epic', '7'])).status, 0)
  const refused = await skraft(cwd, ['draft', '--json'])
  assert.deepEqual([refused.status, JSON.parse(refused.stdout), refused.stderr], [1, {
    ok: false, slug: SLUG, code: 'draft-not-allowed',
    reason: `${SLUG} does not wait on a person for stories its architect cannot design: skraft draft publishes a draft pull request only then`,
  }, ''])

  for (const args of [['--pr', '3'], ['now'], ['--json', '--json', 'x']]) {
    const run = await skraft(cwd, ['draft', ...args])
    assert.equal(run.status, 2, args.join(' '))
    assert.match(run.stderr, /^ +skraft draft \[--json\] {2,}push the branch /m, args.join(' '))
    assert.equal(run.stdout, '')
  }
})
