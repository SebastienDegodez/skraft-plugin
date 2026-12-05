import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, delivered, deliveryHost, InMemoryArchitectureForge, InMemoryArchitectureRepository, MAP, MERGED_MAP, STORY } from '../delivery-run/support.mjs'
import { createCiCheck } from '../../../../plugins/skraft-framework/engine/application/publish/ci-check-usecase.mjs'
import { createQuestionComments } from '../../../../plugins/skraft-framework/engine/application/publish/question-comments-usecase.mjs'
import { runCli } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'

/** A CI delivery of story 42 that waits for a design. @param {object} [options] */
const waiting = (options = {}) => delivered({ [MAP]: MERGED_MAP }, { tracked: ['README.md', BRIEF], mode: 'ci', ...PUBLISHING, ...options })

test('a CI job fails while the run waits on a question no comment asks, and passes once one does', async () => {
  const delivery = await waiting()
  const check = () => createCiCheck(delivery.deps).check()

  assert.deepEqual(await check(), { ok: false, slug: 'issue-42', code: 'question-unasked', reason: 'issue-42 waits on design_wait-1, which no comment asks: run skraft next again once the forge takes comments' })

  const { url } = await createQuestionComments(delivery.deps).follow()

  assert.deepEqual(await check(), { ok: true, slug: 'issue-42', code: null, reason: `issue-42 waits on design_wait-1, asked in ${url}` })
})

test('a CI job passes on a finished run, and fails on one that neither finished nor waits on a person, or that no working copy holds, a delivery refused before its run opened included', async () => {
  const done = await waiting()
  await done.finish()
  assert.deepEqual(await createCiCheck(done.deps).check(), { ok: true, slug: 'issue-42', code: null, reason: 'issue-42 is finished' })

  // Started, the delivery has run no step yet.
  const started = deliveryHost({ ...PUBLISHING, forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: { [MAP]: MERGED_MAP } }) })
  assert.equal((await started.start({ issue: 42, mode: 'ci' })).status, 'ready')
  assert.deepEqual(await createCiCheck(started.deps).check(), { ok: false, slug: 'issue-42', code: 'run-incomplete', reason: 'issue-42 neither finished nor waits on a person: what stopped it is in its journal (skraft status)' })

  const NO_RUN = { ok: false, slug: null, code: 'no-active-pipeline', reason: 'no active pipeline in this working copy (.copilot-tracking/skraft-plans/.active-slug); start one with an explicit slug' }
  const none = deliveryHost(PUBLISHING)
  assert.deepEqual(await createCiCheck(none.deps).check(), NO_RUN)

  // The forge does not give the story: the delivery is refused before it opens a run, and the job still fails.
  const refused = deliveryHost({ ...PUBLISHING, forge: new InMemoryArchitectureForge({ issues: [STORY], unreadable: true }) })
  const start = await refused.start({ issue: 42, mode: 'ci' })
  assert.deepEqual([start.status, start.code, start.reason], ['refused', 'forge-unreadable', 'Issue 42 could not be read.'])
  assert.deepEqual(await createCiCheck(refused.deps).check(), NO_RUN)
})

test('skraft ci check exits 1 while the question is unasked, 0 once a comment asks it', async () => {
  const delivery = await waiting()
  const checked = async () => {
    const out = []
    const services = { pluginVersion: () => '2.0.0', workingCopyName: () => 'work', adapters: () => delivery.deps, command: () => 'skraft', confirm: async () => null }
    return { code: await runCli(['ci', 'check'], /** @type {any} */ (services), { out: (line) => out.push(line), err: () => undefined }), out: out.join('\n') }
  }

  assert.deepEqual(await checked(), { code: 1, out: 'skraft issue-42: failed (question-unasked) — issue-42 waits on design_wait-1, which no comment asks: run skraft next again once the forge takes comments' })
  const { url } = await createQuestionComments(delivery.deps).follow()
  assert.deepEqual(await checked(), { code: 0, out: `skraft issue-42: passed — issue-42 waits on design_wait-1, asked in ${url}` })
})
