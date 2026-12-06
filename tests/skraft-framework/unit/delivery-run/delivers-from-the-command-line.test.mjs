// The done criterion of the delivery run, end to end through the command line: `skraft deliver`
// starts it, then the agent loop (`skraft next`, `skraft record`, `skraft decide`) takes it to its
// pull request, as a chat that conducts the loop does. The adapters are the in-memory host's; the
// agents are its scripted ones, each reply saved where the loop asks for it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runCli } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'
import { agent, green } from '../support/pipeline-host.mjs'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { PUBLISHING } from '../design-run/support.mjs'
import { BRIEF, briefText, CONTEXT, deliveryHost, headerOf, InMemoryArchitectureForge, InMemoryArchitectureRepository, LIGHT_BRIEF, lightDesigner, MAP, merged, settled, STORY } from './support.mjs'

/** The delivery of story 42 on that base branch, its agents scripted: DISTILL commits the acceptance test red, DELIVER makes it green. @param {Record<string, string>} base @param {object} [options] */
const workingCopy = (base, options = {}) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' }, tracked: [] } } })
  return deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: base }), git, ...PUBLISHING, ...options })
}

/** The phase agents after any light design: the acceptance designer, then the software engineer. */
const DELIVERS = [
  agent({ work: ({ git }) => git.commit('test(issue-42): acceptance of the card payment', ['tests/Acceptance/CheckoutAcceptanceTests.cs'], 'Refs: #42') }),
  agent({ work: green('issue-42', 'Checkout', 'Refs: #42') }),
]

/** `skraft <args>` in this process, on the working copy's adapters; what it prints on stdout. @param {any} delivery @param {string[]} args */
const skraft = async (delivery, ...args) => {
  const out = []
  const services = { pluginVersion: () => '2.0.0', workingCopyName: () => 'work', adapters: () => ({ ...delivery.deps, runLock: ownLock(delivery.deps.runLock) }), command: () => 'skraft', confirm: async () => true }
  const code = await runCli(args, /** @type {any} */ (services), { out: (line) => out.push(line), err: () => undefined })
  return { code, out: out.join('\n') }
}

/**
 * The run lock as the machine's adapter gives it, an object of its own functions, which the
 * agent loop copies to name its own owner. @param {any} lock
 */
const ownLock = (lock) => ({
  owner: lock.owner,
  read: (/** @type {string} */ slug) => lock.read(slug),
  create: (/** @type {string} */ slug, /** @type {string} */ text) => lock.create(slug, text),
  renew: (/** @type {string} */ slug, /** @type {string} */ seen, /** @type {string} */ text) => lock.renew(slug, seen, text),
  replace: (/** @type {string} */ slug, /** @type {string} */ seen, /** @type {string | null} */ text) => lock.replace(slug, seen, text),
})

/** The text a file of the tracking folder holds, by its absolute path. @param {any} host @param {string} path */
const tracked = (host, path) => host.tracking.files.get(path.slice(`${host.tracking.root}/`.length))

/** Each agent a loop step hands over answers as the scripted LLM does; its reply, signed, goes where the loop asks. @param {any} host @param {any} step */
const startAgents = async (host, step) => {
  for (const { agent: name, brief, reply } of step.dispatches) {
    const prompt = tracked(host, brief)
    const dispatch = { agent: name, label: name, prompt }
    const answer = name.endsWith('-lens') || name === 'finding-refuter' ? await host.agentRunner.review(dispatch) : await host.agentRunner.run(dispatch)
    const text = typeof answer === 'string' ? answer : answer?.text ?? 'done'
    const token = /^End your reply with this line, as it is: (skraft-reply: \S+)$/m.exec(prompt)?.[1]
    host.tracking.files.set(reply.slice(`${host.tracking.root}/`.length), `${text}\n${token}\n`)
  }
}

/** Conducts the loop from `skraft next` until it ends: each dispatch answered, each question given its first option. @param {any} delivery */
const conduct = async (delivery) => {
  let step = JSON.parse((await skraft(delivery, 'next', '--json')).out)
  for (let turn = 0; turn < 50 && ['dispatch', 'waiting'].includes(step.status); turn += 1) {
    if (step.status === 'dispatch') await startAgents(delivery.host, step)
    else {
      const question = delivery.host.events().findLast(({ type }) => type === 'question.asked')
      assert.equal((await skraft(delivery, 'decide', question.key, question.options[0])).code, 0)
    }
    step = JSON.parse((await skraft(delivery, step.status === 'dispatch' ? 'record' : 'next', '--json')).out)
  }
  return step
}

test('a delivery leaves from the brief a design run merged for its story, and another from none, each to its pull request, from the command line', async () => {
  const cases = /** @type {Array<[Record<string, string>, object, Function[], string[], [string, string]]>} */ ([
    [merged(), { files: { [BRIEF]: briefText(headerOf()) } }, DELIVERS, ['acceptance-designer', 'software-engineer', 'pr-writer'], ['BRIEF', BRIEF]],
    [{ [MAP]: '# Context map\n' }, {}, [lightDesigner(), ...DELIVERS], ['light-designer', 'acceptance-designer', 'software-engineer', 'pr-writer'], ['ABSENT', LIGHT_BRIEF]],
  ])
  for (const [base, options, agents, dispatched, [mode, brief]] of cases) {
    const delivery = workingCopy(base, options)
    const { host } = delivery
    host.agentRunner.behaviours.push(...agents.map((behaviour) => behaviour(host)))

    const started = await skraft(delivery, 'deliver', '--issue', '42')
    const done = await conduct(delivery)

    assert.deepEqual(started, { code: 0, out: 'skraft issue-42: ready — issue-42 is the active delivery run' })
    assert.equal(done.status, 'done', done.reason)
    assert.deepEqual([host.agentRunner.dispatches.map(({ agent: name }) => name), settled(host, 'architecture_mode').map(([, answer]) => answer)], [dispatched, [mode]])
    assert.equal(JSON.parse(await host.tracking.read('issue-42', CONTEXT)).brief, brief)
    assert.deepEqual(host.git.retired, [brief])
    const [pullRequest, ...others] = host.codeHost.pullRequests
    assert.deepEqual(others, [])
    assert.match(pullRequest.title, /^feat: .* \(#42\)$/)
    assert.match(pullRequest.body, /^Closes #42$/m)
  }
})

test('a delivery a CI workflow starts says so with --mode ci; a mode skraft does not know starts nothing', async () => {
  const refused = workingCopy(merged(), { files: { [BRIEF]: briefText(headerOf()) } })
  assert.deepEqual(await skraft(refused, 'deliver', '--issue', '42', '--mode', 'batch'), { code: 1, out: 'skraft: refused (invalid-mode) — Choose the mode interactive, or ci for a CI workflow.' })
  assert.deepEqual(refused.host.events(), [])

  const delivery = workingCopy(merged(), { files: { [BRIEF]: briefText(headerOf()) } })
  assert.equal((await skraft(delivery, 'deliver', '--issue', '42', '--mode', 'ci')).code, 0)
  assert.equal(delivery.host.events()[0].mode, 'ci')
})

test('a step of a CI delivery that waits on a person says where its question is asked: in a comment on the story, before the delivery commits anything', async () => {
  const delivery = workingCopy({ [MAP]: '# Context map\n' }, { repository: new InMemoryArchitectureRepository({ merged: { [MAP]: '# Context map\n' }, pending: [BRIEF] }) })
  assert.equal((await skraft(delivery, 'deliver', '--issue', '42', '--mode', 'ci')).code, 0)

  const step = await skraft(delivery, 'next')

  const [comment] = delivery.host.codeHost.comments
  assert.equal(step.code, 0)
  assert.match(step.out, new RegExp(`^question: asked on #42: ${comment.url.replaceAll('.', '\\.')}$`, 'm'))
  assert.match(comment.body, /^<!-- skraft:question:v1 branch=deliver\/issue-42 key=design_wait-1 -->$/m)
})
