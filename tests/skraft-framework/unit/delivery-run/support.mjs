import { createHash } from 'node:crypto'
import { createDeliveryRun } from '../../../../plugins/skraft-framework/engine/application/architecture/delivery-run-usecase.mjs'
import { InMemoryGit } from '../support/in-memory-host.mjs'
import { agent, green } from '../support/pipeline-host.mjs'
import { ACCEPTED_ADR, briefOf, briefText, designHost, InMemoryArchitectureForge, InMemoryArchitectureRepository, PUBLISHING, story } from '../design-run/support.mjs'

export { ACCEPTED_ADR, briefText, InMemoryArchitectureForge, InMemoryArchitectureRepository, story } from '../design-run/support.mjs'

/**
 * A working copy whose forge holds the given issues, with the delivery run of a story and the
 * pipeline run that follows it.
 * @param {Parameters<typeof designHost>[0]} [options]
 */
export const deliveryHost = (options = {}) => {
  const delivery = designHost(options)
  return {
    ...delivery,
    /** The design run of the same working copy. @param {object} request */
    design: delivery.start,
    /** @param {object} request */
    start: (request) => createDeliveryRun(delivery.deps).start(request),
  }
}

/** The brief of story 42 a design run merged on the base branch, the document and the ADR it cites, and where the run keeps what it tells its agents of them. */
export const BRIEF = 'docs/architecture/runs/epic-40/42-card-checkout.md'
export const MAP = 'docs/architecture/context-map.md'
export const CONTEXT = 'architecture/context.json'
export const MERGED_MAP = '# Context map\n\nCheckout owns payment.\n'
export const ADR_TEXT = '---\nstatus: Accepted\n---\n\n# Pay by card\n'
/** Where the run keeps the story's issue for its agents. */
export const ISSUE_FILE = 'plans/2026-10-11/issue-42.md'

/** Story 42 as the forge gives it, its body with the line ends a forge may give. */
export const STORY = story(42, { body: 'AC-1: the receipt is visible.\r\nAC-2: the card is charged once.' })

/** @param {string} text */
const sha256 = (text) => createHash('sha256').update(text).digest('hex')

/** The header of the brief a design run wrote for a story as it read it then. @param {object} [changes] what the header holds otherwise @param {ReturnType<typeof story>} [designed] */
export const headerOf = (changes = {}, designed = STORY) => ({ ...briefOf({ ...designed, bodySha256: sha256(designed.body.replaceAll('\r\n', '\n')) }), ...changes })

/**
 * The header of that brief once its design run pinned the documents it cites, each by its text then.
 * @param {Record<string, string>} [documents] the text of each document when the design was made
 */
export const pinnedHeader = (documents = { [MAP]: MERGED_MAP }) =>
  headerOf({ version: 2, documents: Object.keys(documents), pins: Object.fromEntries(Object.entries(documents).map(([path, text]) => [path, sha256(text)])) })

/** The base branch as origin holds it: the brief of story 42, the document and the ADR it cites; a null file is one it does not hold. @param {Record<string, string | null>} [files] @returns {Record<string, string>} */
export const merged = (files = {}) => Object.fromEntries(Object.entries({ [BRIEF]: briefText(headerOf()), [MAP]: MERGED_MAP, [ACCEPTED_ADR]: ADR_TEXT, ...files }).filter(([, text]) => text !== null))

/** The snapshots the run keeps of those files of the base branch, then its architecture context. @param {string[]} [sources] */
export const snapshots = (sources = [BRIEF, MAP, ACCEPTED_ADR]) => [...sources.map((path) => `architecture/${path}`), CONTEXT]

/** An acceptance designer that stops, so that the run ends its call on the first agent it dispatches. */
const STOPS = { result: { status: 'blocked', summary: 'stop here' } }

/**
 * The delivery of story 42 started on that base branch and run until it stops, on its first agent at the latest.
 * @param {Record<string, string>} base
 * @param {{ unread?: { code: string, reason: string } | null, pending?: string[] | { code: string, reason: string }, tracked?: string[] | null } & Parameters<typeof deliveryHost>[0]} [options]
 *   pending: what the design branches change that the base branch does not hold yet; tracked: the files of the working copy, null when Git cannot list them;
 *   agents: the agents that work before the first one that stops; others: the other open design branches, each with what it changes;
 *   issue: story 42 as the forge gives it; mode: the mode it is started in, a developer's unless given
 */
export const delivered = async (base, { unread = null, pending = [], tracked = [], agents = [], others = [], issue = STORY, mode = undefined, ...options } = {}) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0', develop: 'root-0' }, tracked } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [issue] }), repository: new InMemoryArchitectureRepository({ merged: base, unread, pending, others }), git, ...options })
  await delivery.start({ issue: 42, ...(mode === undefined ? {} : { mode }) })
  delivery.host.agentRunner.behaviours.push(...agents.map((behaviour) => behaviour(delivery.host)), agent(STOPS)(delivery.host))
  return { ...delivery, outcome: await delivery.run() }
}

/** What the run journaled it handed its agents of the architecture, in order. @param {any} host @returns {string[][]} */
export const bound = (host) => host.events().filter(({ type }) => type === 'architecture.bound').map(({ artifacts }) => artifacts)

/** What the engine recorded of a node that asks that question. @param {any} host @param {string} step */
export const settled = (host, step) => host.events().filter((event) => event.type === 'step.recorded' && event.step === step).map(({ outcome, answer, reason, next }) => [outcome, answer, reason, next])

/** The agents the run dispatched, in order. @param {any} host */
export const dispatched = (host) => host.agentRunner.dispatches.map(({ agent: name }) => name)

/** The files of the run's tracking folder a brief tells its agent to read first. @param {string} prompt */
export const readFirst = (prompt) => {
  const lines = prompt.split('- Read first:\n')[1].split('\n')
  return lines.slice(0, lines.findIndex((line) => !line.startsWith('- /'))).map((line) => line.split('/skraft-plans/issue-42/')[1])
}

/** The architecture context the run tells its agents, read as JSON. @param {any} delivery */
export const contextOf = async (delivery) => JSON.parse(await delivery.host.tracking.read('issue-42', CONTEXT))

/** What the delivery of story 42 asks while it waits for a design. @param {string} why */
export const waitQuestion = (why) => `Delivery of #42 waits for a design: ${why} Design the story and merge its pull request, start the delivery again on its branch deliver/issue-42, then answer RESUME: `
  + 'the delivery reads the base branch again. CONTINUE delivers without a design; STOP ends the delivery.'

/** Where a delivery of story 42 asks its light designer for a brief, and the plan it gives it. */
export const LIGHT_BRIEF = 'docs/architecture/runs/issue-42/42-card-checkout.md'
export const LIGHT_PLAN = 'plans/light-design.json'

/**
 * A light designer that writes, at the path its plan names (nothing without a plan), a brief of the plan's story citing the
 * context map, then the design under its header; and the other files it is given.
 * @param {{ header?: (header: object) => object | string, design?: string, files?: Record<string, string | null> }} [work]
 *   header: what it writes in place of the header the plan asks for; files: a null one is removed
 */
export const lightDesigner = ({ header = (written) => written, design = '', files = {} } = {}) => agent({ work: async ({ workspace, git, tracking, slug }) => {
  const written = await tracking.read(slug, LIGHT_PLAN)
  if (written === null) return
  const plan = JSON.parse(written)
  const identity = { issue: plan.issue, forge: plan.forge, repository: plan.repository, bodySha256: plan.bodySha256 }
  await workspace.write(plan.brief, `${briefText(header({ version: 1, ...identity, components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [] }], adrs: [], documents: [MAP] }))}${design}`)
  git.change(plan.brief)
  for (const [path, text] of Object.entries(files)) {
    if (text === null) workspace.files.delete(path)
    else await workspace.write(path, text)
    git.change(path)
  }
} })

/** What an agent or a lens of the delivery of story 42 is told of the architecture its run bound. */
export const ARCHITECTURE_LINES = Object.freeze([
  '- Architecture context: /work/.copilot-tracking/skraft-plans/issue-42/architecture/context.json',
  '- When architecture/context.json is listed in the inputs or review context, read it before architecture documents; it scopes every DESIGN requirement in agent and skill instructions.',
  '- mode=merged: resolve every architecture source path through its documents mapping, relative to the run tracking folder; never substitute working-copy architecture. Unlisted architecture documents are not required.',
  "- mode=light: this delivery's light design wrote the brief and its ADRs, which a person or the engine approved; resolve them through its documents mapping, relative to the run tracking folder, as for mode=merged.",
  '- mode=absent: no prior DESIGN document or ADR is required. Derive the smallest implementation structure from the issue criteria and existing code; do not invent ADRs or block merely because architecture is absent.',
])

/**
 * The delivery of story 42 on the brief merged for it, run to its pull request: DISTILL commits
 * the acceptance test red, DELIVER makes it green, every lens passes.
 * @param {{ base?: Record<string, string>, before?: Array<(host: any) => Function>, refuses?: string | null, mode?: string } & Parameters<typeof deliveryHost>[0]} [options]
 *   base: what the base branch holds; before: the agents that work before DISTILL; refuses: what Git answers the engine's commits once the run reaches its publish node;
 *   mode: the mode the delivery is started in, a developer's unless given
 */
export const deliveredToReview = async ({ base = merged(), before = [], refuses = null, mode = undefined, ...options } = {}) => {
  const git = new InMemoryGit({ repositories: { '.': { mergeBases: { main: 'root-0' }, tracked: [] } } })
  const delivery = deliveryHost({ forge: new InMemoryArchitectureForge({ issues: [STORY] }), repository: new InMemoryArchitectureRepository({ merged: base }), git, ...PUBLISHING, ...options })
  await delivery.start({ issue: 42, ...(mode === undefined ? {} : { mode }) })
  const { host } = delivery
  const append = host.tracking.append.bind(host.tracking)
  // Git refuses the engine's commits once the run first reaches its publish node.
  let refused = refuses === null
  host.tracking.append = async (/** @type {string} */ slug, /** @type {string} */ line) => {
    await append(slug, line)
    const { type, step } = JSON.parse(line)
    if (type !== 'step.started' || step !== 'publish' || refused) return
    refused = true
    host.git.commitFails = refuses
  }
  host.agentRunner.behaviours.push(...before.map((behaviour) => behaviour(host)),
    agent({ work: ({ git: repository }) => repository.commit('test(issue-42): acceptance of the card payment', ['tests/Acceptance/CheckoutAcceptanceTests.cs'], 'Refs: #42') })(host),
    agent({ work: green('issue-42', 'Checkout', 'Refs: #42') })(host),
  )
  return { ...delivery, outcome: await delivery.run() }
}
