import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, nominal, pipelineHost, prWriter, scripted, SLUG, TRACKING } from '../support/pipeline-host.mjs'
import { eventsOf } from '../support/decisions.mjs'
import { section } from '../support/description.mjs'

/** skraft-config.json as the developer edits it once the run is done: the consent given. */
const consent = async (host) => {
  const config = host.workspace.config()
  await host.workspace.write('skraft-config.json', JSON.stringify({ ...config, publish: { pullRequest: true, questionVersions: { pullRequest: 2 } } }))
}

test('skraft publish opens the pull request a run left local once the consent is given; again, it is up to date; with a new description, it is updated', async () => {
  const host = scripted({}, (it) => nominal(it))
  await host.start()
  assert.equal(eventsOf(host, 'step.recorded').at(-1).outcome, 'local')

  await consent(host)
  const opened = await host.publish()

  assert.deepEqual(opened, { ok: true, slug: SLUG, code: null, reason: 'pull request #42 opened as a draft: https://github.example.com/acme/shop/pull/42' })
  assert.deepEqual(host.codeHost.calls, ['push checkout', 'find checkout', 'create main <- checkout (draft): feat: Pay by card at checkout', 'find checkout'])
  assert.deepEqual(eventsOf(host, 'pull-request.opened').map(({ number, head, base }) => [number, head, base]), [[42, 'checkout', 'main']])
  assert.ok(section(await host.tracking.read(SLUG, 'pull-request-body.md'), 'Run summary').startsWith('done: PUBLISH closed\n'))

  host.deps.agentCatalog.plugin.delete('pr-writer')
  assert.deepEqual(await host.publish(), { ok: true, slug: SLUG, code: null, reason: 'pull request #42 is up to date: https://github.example.com/acme/shop/pull/42' })
  assert.deepEqual(host.codeHost.calls.slice(4), ['push checkout', 'find checkout', 'view #42'])

  const prose = host.events().find((event) => event.type === 'step.started' && event.step === 'pr_writer').outputs[0]
  await host.tracking.write(SLUG, prose, (await host.tracking.read(SLUG, prose)).replace('Refunds are out of scope.', 'Refunds and partial captures are out of scope.'))
  assert.deepEqual(await host.publish(), { ok: true, slug: SLUG, code: null, reason: 'pull request #42 updated: https://github.example.com/acme/shop/pull/42' })
  assert.deepEqual(host.codeHost.calls.slice(7), ['push checkout', 'find checkout', 'view #42', `edit #42 ${TRACKING}/pull-request-body.md`, 'view #42'])
  assert.deepEqual(eventsOf(host, 'pull-request.updated').map(({ number }) => number), [42])

  host.codeHost.fails.edit = 'gh could not update pull request #42'
  await host.tracking.write(SLUG, prose, (await host.tracking.read(SLUG, prose)).replace('partial captures', 'chargebacks'))
  assert.equal((await host.publish()).reason, 'pull request not opened: gh could not update pull request #42; pull-request.md holds its description, and skraft publish opens it once that is fixed')
})

test('skraft publish typed by the developer is the consent for that run: the stored answer stays as it is, the request is journaled', async () => {
  const declined = scripted({}, (it) => nominal(it))
  await declined.start()

  assert.deepEqual(await declined.publish(), { ok: true, slug: SLUG, code: null, reason: 'pull request #42 opened as a draft: https://github.example.com/acme/shop/pull/42' })

  assert.deepEqual(declined.workspace.config().publish, { pullRequest: false, visuals: false, questionVersions: { pullRequest: 2, visuals: 1 } })
  const [requested] = eventsOf(declined, 'publish.requested')
  assert.deepEqual({ by: requested.by, consent: requested.consent }, { by: 'skraft publish', consent: false })
  assert.deepEqual(declined.types().slice(-5), ['publish.requested', 'forge.write', 'pull-request.create-started', 'pull-request.opened', 'forge.write'])
})

test('skraft publish says why it opens nothing: no forge, a run not done, no active pipeline', async () => {

  const running = scripted({}, (it) => [agent()(it), () => ({ ok: false, unavailable: true, text: '' })])
  await running.start()
  assert.deepEqual(await running.publish(), { ok: false, slug: SLUG, code: 'not-done', reason: `${SLUG} has not completed; skraft publish opens the pull request of a completed run` })
  assert.deepEqual(running.codeHost.calls, [])
  const blocked = scripted({ answers: [{ answer: 'STOP' }] }, (it) => [agent({ fill: false })(it), agent({ fill: false })(it)])
  assert.equal((await blocked.start()).status, 'blocked')
  assert.equal((await blocked.publish()).code, 'not-done')

  assert.deepEqual(await pipelineHost().publish(), {
    ok: false, slug: null, code: 'no-active-pipeline',
    reason: 'no active pipeline in this working copy (.copilot-tracking/skraft-plans/.active-slug); start one with an explicit slug',
  })

  const broken = scripted({}, (it) => nominal(it))
  broken.prWriters.push(prWriter())
  await broken.start()
  await broken.deps.workspace.write('skraft-config.json', '{ "components": 3 }')
  assert.deepEqual(await broken.publish(), { ok: false, slug: SLUG, code: 'config-invalid', reason: 'skraft-config.json is invalid: components must be an array' })
  await broken.deps.workspace.write('skraft-config.json', JSON.stringify({ components: [] }))
  await broken.deps.workspace.write('.skraft/pipeline.skraft.dot', 'digraph mine {}')
  assert.deepEqual(await broken.publish(), {
    ok: false, slug: SLUG, code: 'workflow-invalid',
    reason: '.skraft/pipeline.skraft.dot is invalid: the workflow needs exactly one start node (shape=Mdiamond), has 0; the workflow needs at least one exit node (shape=Msquare)',
  })
})

test('skraft publish stops without breaking the chain when another run writes the journal meanwhile', async () => {
  const raced = scripted({}, (it) => nominal(it))
  await raced.start()
  await consent(raced)
  const create = raced.codeHost.create.bind(raced.codeHost)
  raced.codeHost.create = async (request) => {
    await raced.tracking.append(SLUG, JSON.stringify({ type: 'decision.recorded', prev: 'x' }))
    return create(request)
  }

  assert.deepEqual(await raced.publish(), { ok: false, slug: SLUG, code: 'journal-changed', reason: `${SLUG}: another run wrote events.jsonl meanwhile; run again once it stops` })

  const broken = scripted({}, (it) => nominal(it))
  await broken.start()
  await consent(broken)
  broken.codeHost.findPullRequest = async () => { throw new TypeError('a code host that breaks its contract') }
  await assert.rejects(broken.publish(), TypeError)
})

const PULL = 'https://github.example.com/acme/shop/pull/42'
const UP_TO_DATE = `pull request #42 is up to date: ${PULL}`
/** The first publication after the run: its summary now says done. */
const UPDATED = `pull request #42 updated: ${PULL}`
const CONSENTED = { pullRequest: true, questionVersions: { pullRequest: 2 } }

/** A run that opened its pull request, then what its developer writes of drafts in skraft-config.json. @param {object} opening @param {object} then */
const published = async (opening, then) => {
  const host = scripted({ config: { publish: { ...CONSENTED, ...opening } } }, (it) => nominal(it))
  await host.start()
  await host.workspace.write('skraft-config.json', JSON.stringify({ ...host.workspace.config(), publish: { ...CONSENTED, ...then } }))
  return host
}

const drafts = (host) => host.codeHost.pullRequests.map(({ number, draft }) => [number, draft])
const readyCalls = (host) => host.codeHost.calls.filter((call) => call.startsWith('ready '))

test('a draft the run opened is made ready for review once skraft-config.json asks for no draft; one a person made ready, or turned back into a draft, stays as that person left it', async () => {
  const host = await published({}, { draft: false })
  assert.deepEqual(drafts(host), [[42, true]])

  assert.deepEqual(await host.publish(), { ok: true, slug: SLUG, code: null, reason: `${UPDATED}; made ready for review` })

  assert.deepEqual([drafts(host), readyCalls(host), host.codeHost.calls.slice(-2)], [[[42, false]], ['ready #42'], ['view #42', 'ready #42']])
  assert.deepEqual(eventsOf(host, 'pull-request.ready').map(({ number, url }) => [number, url]), [[42, PULL]])
  assert.deepEqual(host.types().slice(-2), ['pull-request.ready', 'forge.write'])
  const { write, subject, outcome } = eventsOf(host, 'forge.write').at(-1)
  assert.deepEqual({ write, subject, outcome }, { write: 'pull-request-ready', subject: '42', outcome: 'applied' })
  // Ready already, nothing is written again.
  assert.deepEqual([await host.publish(), readyCalls(host).length, eventsOf(host, 'pull-request.ready').length], [{ ok: true, slug: SLUG, code: null, reason: UP_TO_DATE }, 1, 1])

  const still = await published({}, {})
  const byHand = await published({}, { draft: false })
  byHand.codeHost.pullRequests[0].draft = false
  const redrafted = await published({ draft: false }, { draft: false })
  redrafted.codeHost.pullRequests[0].draft = true
  for (const [left, draft] of [[still, true], [byHand, false], [redrafted, true]]) {
    assert.deepEqual([await left.publish(), drafts(left), readyCalls(left), eventsOf(left, 'pull-request.ready')], [{ ok: true, slug: SLUG, code: null, reason: UPDATED }, [[42, draft]], [], []])
  }
})

test('a draft the forge refuses to make ready stays one, the refusal journaled, and skraft publish makes it ready once that is fixed', async () => {
  const host = await published({}, { draft: false })
  // A description the forge refuses to take is made ready by nothing.
  host.codeHost.fails.edit = 'gh could not update pull request #42'
  assert.deepEqual([(await host.publish()).ok, readyCalls(host)], [false, []])
  host.codeHost.fails.edit = null
  host.codeHost.fails.ready = 'gh could not make pull request #42 ready for review on acme/shop'

  assert.deepEqual(await host.publish(), { ok: false, slug: SLUG, code: 'not-published', reason: 'pull request not opened: gh could not make pull request #42 ready for review on acme/shop; pull-request.md holds its description, and skraft publish opens it once that is fixed' })

  const { write, subject, outcome, reason } = eventsOf(host, 'forge.write').at(-1)
  assert.deepEqual({ write, subject, outcome, reason }, { write: 'pull-request-ready', subject: '42', outcome: 'refused', reason: 'gh could not make pull request #42 ready for review on acme/shop' })
  assert.deepEqual([drafts(host), eventsOf(host, 'pull-request.ready')], [[[42, true]], []])

  host.codeHost.fails.ready = null
  assert.deepEqual([(await host.publish()).reason, drafts(host)], [`${UP_TO_DATE}; made ready for review`, [[42, false]]])
})
