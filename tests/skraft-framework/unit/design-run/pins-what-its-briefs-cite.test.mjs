import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { BUILT_IN_DELIVERY } from '../support/in-memory-host.mjs'
import { agent } from '../support/pipeline-host.mjs'
import { delivered, merged } from '../delivery-run/support.mjs'
import { ACCEPTED_ADR, architect, briefOf, briefText, designHost, InMemoryArchitectureForge, PUBLISHING, story } from './support.mjs'

const MAP = 'docs/architecture/context-map.md'
const TACTICAL = 'docs/architecture/contexts/checkout/tactical-design.md'
const PIN = 'pin the documents its briefs cite'
const brief = (/** @type {number} */ issue, slug = 'epic-40') => `docs/architecture/runs/${slug}/${issue}-card-checkout.md`
const sha256 = (/** @type {string} */ text) => createHash('sha256').update(text).digest('hex')

/** The design run of epic 40, whose open stories are numbered from 101. @param {number} stories how many */
const epic = (stories) => {
  const children = Array.from({ length: stories }, (_, index) => story(101 + index))
  return designHost({ forge: new InMemoryArchitectureForge({ issues: [story(40, { story: false })], children }), slug: 'epic-40', ...PUBLISHING })
}

/** The subjects of the commits the engine made, in their order. @param {any} host */
const subjects = (host) => host.git.engineCommits.map(({ message }) => message.split('\n')[0])

/** The commits of the engine that pin what briefs cite, each with the files it holds. @param {any} host */
const pinCommits = (host) => host.git.engineCommits.filter(({ message }) => message.includes(PIN)).map(({ dir, paths, message }) => [dir, paths, message])

/** Calls back once, when the run reaches the node that ends its pass. @param {any} host @param {() => void} then */
const atPassEnd = (host, then) => {
  const append = host.tracking.append.bind(host.tracking)
  host.tracking.append = async (/** @type {string} */ slug, /** @type {string} */ line) => {
    await append(slug, line)
    const { type, step } = JSON.parse(line)
    if (type !== 'step.started' || step !== 'architecture_pass') return
    host.tracking.append = append
    then()
  }
}

/** The passes the engine accounted for. @param {any} host */
const passesOf = (host) => host.events().filter(({ type }) => type === 'architecture.pass-completed').map(({ stories, next }) => [stories, next])

test('once every pass is accounted for, each brief pins the documents it cites by the SHA-256 of their text in the working copy, in one commit of the engine', async () => {
  const design = epic(3)
  const { host } = design
  await design.start({ epic: 40 })
  // Story 101 cites two documents and an ADR, 102 none, and 103 comes with a pin its architect wrote; a brief of a story the run does not design lies in its folder.
  const headers = {
    101: (/** @type {any} */ header) => ({ ...header, documents: [MAP, TACTICAL] }),
    102: (/** @type {any} */ header) => ({ ...header, documents: [] }),
    103: (/** @type {any} */ header) => ({ ...header, version: 2, pins: { [MAP]: 'f'.repeat(64) } }),
  }
  const written = /** @type {Record<number, string>} */ ({})
  const text = (/** @type {any} */ header) => (written[header.issue] = header.issue === 101 ? `${briefText(header).replaceAll('\n', '\r\n')}\r\nThe receipt.\r\n` : briefText(header))
  const stray = briefText(briefOf({ ...story(77), bodySha256: 'a'.repeat(64) }))
  const also = { [TACTICAL]: '# Checkout\r\n\r\nThe order owns its payment.\r\n', [brief(77)]: stray }
  host.agentRunner.behaviours.push(agent()(host), architect({ header: (header) => headers[header.issue](header), text, also })(host))

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  const pins = { [MAP]: sha256('# Context map\n'), [TACTICAL]: sha256('# Checkout\n\nThe order owns its payment.\n') }
  const header = JSON.parse(written[101].split('\r\n')[1])
  assert.equal(await host.workspace.read(brief(101)), `<!-- skraft-architecture-brief:v1\n${JSON.stringify({ ...header, version: 2, pins }, null, 2)}\n-->\n\n# Checkout\n\nThe receipt.\n`)
  assert.deepEqual(header.adrs, [ACCEPTED_ADR])
  // A brief that cites no document has nothing to pin: it stays as its architect left it.
  assert.equal(await host.workspace.read(brief(102)), written[102])
  // A pin an architect wrote is the engine's to write again.
  assert.deepEqual(JSON.parse((await host.workspace.read(brief(103))).split('\n-->')[0].split('v1\n')[1]).pins, { [MAP]: pins[MAP] })
  assert.equal(await host.workspace.read(brief(77)), stray)
  assert.deepEqual(pinCommits(host), [['.', [brief(101), brief(103)], `docs(epic-40): ${PIN}\n\nRefs: #40`]])
  assert.deepEqual(subjects(host), ['docs(epic-40): design epic-40', `docs(epic-40): ${PIN}`])
})

test('a brief of an earlier pass that reads no more when the last one ends is left as it is, and the others pin what they cite', async () => {
  const design = epic(21)
  const { host } = design
  await design.start({ epic: 40 })
  const unreadable = '# Card checkout, its header lost\n'
  host.agentRunner.behaviours.push(agent()(host), architect({ adrs: [] })(host), architect({ adrs: [], also: { [brief(101)]: unreadable } })(host))

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.equal(await host.workspace.read(brief(101)), unreadable)
  assert.deepEqual(pinCommits(host).map(([, paths]) => paths), [Array.from({ length: 20 }, (_, index) => brief(102 + index))])
})

test('a run with nothing to pin makes no commit for it: one whose brief cites no document, and a delivery whose ejected workflow ends a pass', async () => {
  const design = designHost(PUBLISHING)
  await design.start({ issue: 42 })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect({ header: (header) => ({ ...header, documents: [] }) })(design.host))

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual([passesOf(design.host), subjects(design.host)], [[[[42], 'COMPLETE']], ['docs(issue-42): design issue-42']])

  const ejected = BUILT_IN_DELIVERY.replace('start -> architecture_mode', 'start -> architecture_pass\n  architecture_pass -> architecture_mode [label="COMPLETE"]\n  architecture_pass -> architecture_mode [label="NEXT"]')
    .replace('design_wait [shape=hexagon', 'architecture_pass [shape=hexagon, question="architecture-pass", phase="DESIGN"]\n  design_wait [shape=hexagon')
  const delivery = await delivered(merged(), { files: { '.skraft/delivery.skraft.dot': ejected } })

  // The delivery holds no brief of its own in the working copy: the folder its pass would pin is not there.
  assert.deepEqual([passesOf(delivery.host), subjects(delivery.host)], [[[[42], 'COMPLETE']], []], delivery.outcome.reason)
  assert.deepEqual(delivery.host.agentRunner.dispatches.map(({ agent: name }) => name), ['acceptance-designer'])
})

test('a commit of the pins Git refuses asks a person to fix the machine; RETRY commits them, and the pass is accounted for once', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect()(host))
  atPassEnd(host, () => { host.git.commitFails = 'git commit failed: index.lock exists' })

  const outcome = await design.run()

  const question = host.events().findLast(({ type }) => type === 'question.asked')
  assert.deepEqual([outcome.status, outcome.code, question.kind, question.step], ['waiting', 'environment', 'environment', 'architecture_pass'], outcome.reason)
  const log = 'logs/commit-architecture_pass.log'
  assert.deepEqual(question.text.split('\n').filter((line) => /^(architecture_pass cannot|Output:)/.test(line)), ['architecture_pass cannot run on this machine: git commit failed: index.lock exists.', `Output: ${host.tracking.location('issue-42', log)}`])
  assert.match(question.text, new RegExp(`Incidents: architecture_pass signature [a-f0-9]{64}; 1 occurrences; log ${host.tracking.location('issue-42', log)}\\.`))
  assert.match(await host.tracking.read('issue-42', log), /result: git commit failed: index\.lock exists\n--- output\ngit commit failed: index\.lock exists\nhusky/)
  assert.deepEqual([passesOf(host), pinCommits(host)], [[], []])

  host.git.commitFails = null
  assert.equal((await design.decide({ key: question.key, answer: 'RETRY' })).ok, true)
  const resumed = await design.run()

  assert.equal(resumed.status, 'done', resumed.reason)
  assert.deepEqual(passesOf(host), [[[42], 'COMPLETE']])
  assert.deepEqual(pinCommits(host), [['.', [brief(42, 'issue-42')], `docs(issue-42): ${PIN}\n\nRefs: #42`]])
  assert.equal(JSON.parse((await host.workspace.read(brief(42, 'issue-42'))).split('\n-->')[0].split('v1\n')[1]).version, 2)
})

test('a run stopped right after its last pass was accounted for goes on to its pull request, and pins nothing twice', async () => {
  const design = designHost(PUBLISHING)
  const { host } = design
  await design.start({ issue: 42 })
  host.agentRunner.behaviours.push(agent()(host), architect()(host))
  const append = host.tracking.append.bind(host.tracking)
  host.tracking.append = async (slug, line) => {
    await append(slug, line)
    if (JSON.parse(line).type !== 'architecture.pass-completed') return
    host.tracking.append = append
    throw new Error('the machine stopped')
  }
  await assert.rejects(design.run(), /the machine stopped/)

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(subjects(host), ['docs(issue-42): design issue-42', `docs(issue-42): ${PIN}`])
  assert.equal(host.codeHost.pullRequests.length, 1)
})
