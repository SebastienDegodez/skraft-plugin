import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, finding, lenses, reviews, says } from '../support/pipeline-host.mjs'
import { section } from '../support/description.mjs'
import { architect, BLOCKED_FILE, designAttempts, designed, designHost, InMemoryArchitectureForge, story } from './support.mjs'

/**
 * The design run of epic 40, whose three open stories are 101, 102 and 103, and whose story 104 is closed.
 * @param {object} [options] the host's @param {object} [root] what the epic's issue says
 */
const epic = (options = {}, root = {}) => {
  const children = [...[101, 102, 103].map((number) => story(number)), story(104, { state: 'closed' })]
  return designHost({ forge: new InMemoryArchitectureForge({ issues: [story(40, { story: false, ...root })], children }), slug: 'epic-40', ...options })
}

/** The decisions the description of the run's pull request lists, under the heading of its language. @param {any} host @param {string} heading */
const decisions = async (host, heading) => section(await host.tracking.read('epic-40', 'pull-request-body.md'), heading)

const NO_OWNER = 'No one decided who owns a refund:\nthe shop, or <b>@acme/payments</b>.'
const QUESTION = [
  'The solution architect cannot design these stories of the pass before a person decides:',
  '- #102: No one decided who owns a refund: the shop, or `@acme/payments`.',
  'CONTINUE designs the other stories without them, to be refined and designed by a later run; STOP ends this run. REFRESH takes the base branch as origin has it now, reads the components again and designs again from its first step, in this run.',
].join('\n')

const asked = (host) => host.events().filter(({ type, kind }) => type === 'question.asked' && kind === 'architecture-blocked')
const excluded = (host) => host.events().filter(({ type }) => type === 'architecture.excluded').map(({ step, visit, stories }) => [step, visit, stories])
const passesOf = (host) => host.events().filter(({ type }) => type === 'architecture.pass-completed').map(({ stories, next }) => [stories, next])
const dispatched = (host) => host.agentRunner.dispatches.map(({ agent: name }) => name)

test('a story the architect cannot design is put to a person before any review: the run waits, then goes on without it, and the later passes of the architect design the others only', async () => {
  const design = epic()
  const { host } = design
  await design.start({ epic: 40 })
  const passes = []
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [], passes, blocked: { 102: NO_OWNER } })(host), architect({ adrs: [], passes })(host))
  host.agentRunner.review = lenses({ consistency: [says('consistency', 'fail', [finding('F1', 'high', 'two contexts own the payment', { location: 'docs/architecture/runs/epic-40/101-card-checkout.md:1' })])] })

  const waiting = await design.run()

  // The architect's pass is done though it left a story without a brief; no lens has read it yet.
  assert.deepEqual(designAttempts(host), [[1, 'done', null, []]])
  assert.deepEqual(reviews(host), [])
  const [question] = asked(host)
  assert.deepEqual([question.text, question.options, question.step, question.visit], [QUESTION, ['CONTINUE', 'REFRESH', 'STOP'], 'blocked_stories', 1])
  assert.deepEqual([waiting.status, waiting.code, waiting.reason], ['waiting', 'architecture-blocked', `${QUESTION} Answer with skraft decide ${question.key} CONTINUE|REFRESH|STOP.`])
  assert.deepEqual(excluded(host), [])

  assert.equal((await design.decide({ key: question.key, answer: 'CONTINUE' })).ok, true)
  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(excluded(host), [['blocked_stories', 1, [{ issue: 102, reason: NO_OWNER }]]])
  // The review sent the design back: the architect is handed the two stories left, lists none, and no one is asked again.
  assert.deepEqual(passes, [3, 2])
  assert.equal(asked(host).length, 1)
  assert.deepEqual(reviews(host).map(([, visit, verdict, next]) => [visit, verdict, next]), [[1, 'needs-rework', 'design'], [2, 'approved', 'adr']])
  assert.deepEqual(passesOf(host), [[[101, 103], 'COMPLETE']])
  assert.equal(await host.tracking.read('epic-40', BLOCKED_FILE), '[]\n')
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect', 'solution-architect', 'pr-writer'])
  // Who reads the pull request sees which stories it does not design: the closed one, then the one a person left out, its reason on one line and inert.
  assert.equal(await decisions(host, 'Decisions applied'), [
    '- Story #104 left out: the issue is closed',
    '- Story #102 left out: No one decided who owns a refund: the shop, or `@acme/payments`.',
  ].join('\n'))
})

test('a run stopped right after the engine left the stories out goes on without them, and leaves them out once; a French epic\'s pull request tells them, and a shared document to split, in French', async () => {
  const design = epic({ answers: [{ answer: 'CONTINUE' }] }, { title: 'Payer par carte', body: 'En tant que client, je veux payer par carte pour que la commande soit validée sans passer par la livraison.' })
  const { host } = design
  await design.start({ epic: 40 })
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [], blocked: { 102: NO_OWNER }, also: { 'docs/architecture/contexts/checkout/tactical-design.md': 'x'.repeat(16_000) } })(host))
  const append = host.tracking.append.bind(host.tracking)
  host.tracking.append = async (slug, line) => {
    await append(slug, line)
    if (JSON.parse(line).type !== 'architecture.excluded') return
    host.tracking.append = append
    throw new Error('the machine stopped')
  }
  await assert.rejects(design.run(), /the machine stopped/)

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(excluded(host), [['blocked_stories', 1, [{ issue: 102, reason: NO_OWNER }]]])
  assert.deepEqual(passesOf(host), [[[101, 103], 'COMPLETE']])
  assert.equal(asked(host).length, 1)
  assert.equal(await decisions(host, 'Décisions appliquées'), [
    '- Story #104 écartée : l’issue est fermée',
    '- Story #102 écartée : No one decided who owns a refund: the shop, or `@acme/payments`.',
    '- `docs/architecture/contexts/checkout/tactical-design.md` fait 16 Ko, au-delà des 15 Ko d’un document partagé : découpez-le',
  ].join('\n'))
})

test('STOP ends the run before any review, and leaves out nothing', async () => {
  const design = epic({ answers: [{ answer: 'STOP' }] })
  const { host } = design
  await design.start({ epic: 40 })
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [], blocked: { 102: NO_OWNER, 103: 'The receipt has no owner.' } })(host))

  const outcome = await design.run()

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['blocked', 'stopped', 'A person stopped the design at the stories its architect cannot design.'])
  assert.match(asked(host)[0].text, /\n- #102: No one decided [^\n]+\n- #103: The receipt has no owner\.\n/)
  assert.deepEqual(excluded(host), [])
  assert.deepEqual(reviews(host), [])
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect'])
})

test('a run whose every story is left out stops with nothing to publish', async () => {
  const { host, outcome } = await designed([architect({ blocked: { 42: 'The story names no payment method.' } })], { answers: [{ answer: 'CONTINUE' }] })

  assert.deepEqual([outcome.status, outcome.code, outcome.reason], ['blocked', 'architecture-empty', 'Every story of the design was left out: refine them, then start the design again.'])
  assert.deepEqual(excluded(host), [['blocked_stories', 1, [{ issue: 42, reason: 'The story names no payment method.' }]]])
  assert.deepEqual(reviews(host), [])
  assert.deepEqual(dispatched(host), ['solution-researcher', 'solution-architect'])
})

test('a list of blocked stories the engine cannot read, or that names a story the pass does not hold or gives no reason, sends the architect back', async () => {
  const REFUSED = `${BLOCKED_FILE}: list the stories of this pass you cannot design in one JSON array, each as { "issue": <its number>, "reason": "<what a person must decide>" }; write [] when you design them all.`
  const lists = ['not json', '{"issue":42,"reason":"No owner."}', '[{"issue":43,"reason":"No owner."}]', '[{"issue":42,"reason":" "}]', '[{"issue":42}]', '[{"issue":"42","reason":"No owner."}]', '[null]']
  for (const list of lists) {
    const { host, outcome } = await designed([architect({ blocked: list }), architect({ blocked: '[]' })])

    assert.equal(outcome.status, 'done', `${list}: ${outcome.reason}`)
    assert.deepEqual(designAttempts(host), [[1, 'failed', 'design-records', [REFUSED]], [2, 'done', null, []]], list)
    assert.deepEqual(asked(host), [], list)
  }
})
