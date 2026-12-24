import { createHash } from 'node:crypto'
import { agent, pipelineHost, SETTLED_PUBLISH } from '../support/pipeline-host.mjs'
import { createDesignRun } from '../../../../plugins/skraft-framework/engine/application/architecture/design-run-usecase.mjs'
import { createDecide } from '../../../../plugins/skraft-framework/engine/application/decisions/decide-usecase.mjs'
import { openJournal } from '../../../../plugins/skraft-framework/engine/application/journal/run-journal.mjs'
import { createRunPipeline } from '../../../../plugins/skraft-framework/engine/application/pipeline/run-pipeline-usecase.mjs'

/** A story issue as the forge gives it to a design run. @param {number} number @param {{ state?: string, labels?: string[], story?: boolean, body?: string, title?: string }} [issue] */
export const story = (number, { state = 'open', labels = [], story: isStory = true, body = 'AC-1: the receipt is visible.', title = 'Card checkout' } = {}) =>
  ({ number, title, url: `https://github.com/shop/checkout/issues/${number}`, body, state, labels, story: isStory, forge: 'github', repository: 'shop/checkout' })

/** SHA-256 as the real hasher computes it: a brief names an issue's body by its 64 hexadecimal digits. */
const sha256 = { sha256: async (/** @type {string} */ text) => createHash('sha256').update(text).digest('hex') }

/**
 * The forge a design run reads its scope from: the issues it has by number, the stories under an
 * epic, and the research comment an earlier run left. A run keeps its research on the repository
 * those issues are on.
 */
export class InMemoryArchitectureForge {
  /**
   * @param {{ issues?: object[], children?: object[], research?: string | null, unreadable?: boolean, upstream?: import('../support/in-memory-host.mjs').InMemoryCodeHost | null }} [options]
   *   upstream: the repository the issues are on in a clone of a fork; without one they are on the working copy's own
   */
  constructor({ issues = [story(42)], children = issues, research = null, unreadable = false, upstream = null } = {}) {
    Object.assign(this, { issues, children, previous: research, unreadable, repository: upstream })
    /** whether the forge fails to give the comments of an issue */
    this.unread = false
    /** @type {number[]} */
    this.reads = []
  }
  async read(number) {
    this.reads.push(number)
    const issue = this.issues.find((found) => found.number === number)
    return issue && !this.unreadable ? { ok: true, issue } : { ok: false, code: 'forge-unreadable', reason: `Issue ${number} could not be read.` }
  }
  async descendants() { return { ok: true, stories: this.children } }
  async research() { return this.unread ? { ok: false, code: 'forge-unreadable', reason: 'The comments could not be read.' } : { ok: true, body: this.previous } }
  get takesRequestFile() { return this.repository.takesRequestFile }
  async keepResearch(request) { return this.repository.keepIssueComment(request) }
  async readComment(url) { return this.repository.readComment(url) }
}

/** The repository a run branches in: every branch it asked for, every comparison with the other open designs, every time it took the base branch again and every time it read what the base branch holds, in order. */
export class InMemoryArchitectureRepository {
  /**
   * @param {{ refuses?: { code: string, reason: string } | null, others?: Array<{ branch: string, paths: string[] }> | { code: string, reason: string }, takes?: 'conflict' | { code: string, reason: string } | null, tip?: string, merged?: Record<string, string>, unread?: { code: string, reason: string } | null }} [options]
   *   others: the other open design branches of origin, each with what it changes since the base branch; a refusal when Git cannot compare them;
   *   takes: what becomes of the base branch a run takes again: merged unless given, 'conflict' when Git stops on one and undoes the merge, a refusal when origin does not give it;
   *   tip: the commit origin holds on the base branch; merged: the files that commit holds; unread: why Git cannot read them, null when it can;
   *   pending: the files the design branches change that the base branch does not hold yet, a refusal when Git cannot list them
   */
  constructor({ refuses = null, others = [], takes = null, tip = 'main-2', merged = {}, unread = null, pending = [] } = {}) {
    Object.assign(this, { refuses, others, takes, tip, merged, unread, pending })
    /** What a merged base branch brings to the working copy, written as Git merges it; the commit origin holds on it. @type {() => Promise<string>} */
    this.brings = async () => this.tip
    /** @type {Array<{ own: string, base: string, message: string }>} */
    this.taken = []
    /** @type {Array<{ name: string, existing: boolean, base: string }>} */
    this.branches = []
    /** @type {Array<{ own: string, base: string }>} */
    this.compared = []
    /** @type {Array<{ base: string }>} */
    this.snapshots = []
    /** @type {Array<{ sha: string }>} */
    this.unmergedAsked = []
  }
  async unmerged(request) {
    this.unmergedAsked.push(request)
    return Array.isArray(this.pending) ? { ok: true, paths: this.pending } : { ok: false, ...this.pending }
  }
  async snapshot(request) {
    this.snapshots.push(request)
    if (this.unread !== null) return { ok: false, ...this.unread }
    const held = { ...this.merged }
    return { ok: true, sha: this.tip, paths: Object.keys(held), read: async (/** @type {string} */ path) => held[path] ?? null }
  }
  async concurrent(request) {
    this.compared.push(request)
    return Array.isArray(this.others) ? { ok: true, branches: this.others } : { ok: false, ...this.others }
  }
  async branch(request) {
    this.branches.push(request)
    return this.refuses === null ? { ok: true } : { ok: false, ...this.refuses }
  }
  async take(request) {
    this.taken.push(request)
    if (this.takes === null) return { ok: true, sha: await this.brings() }
    return this.takes === 'conflict' ? { ok: false, conflict: true } : { ok: false, ...this.takes }
  }
}

/**
 * A working copy whose forge holds the given issues, with the design run and the pipeline run that
 * follows it.
 * @param {{ forge?: InMemoryArchitectureForge, repository?: InMemoryArchitectureRepository, slug?: string } & Parameters<typeof pipelineHost>[0]} [options]
 *   slug: the run the host's journal helpers read, issue-42 unless given; on: the forge the doubles stand for, github unless given
 */
export const designHost = ({ forge = new InMemoryArchitectureForge(), repository = new InMemoryArchitectureRepository(), slug = 'issue-42', on = 'github', ...options } = {}) => {
  const host = pipelineHost({ slug, forge: on, ...options })
  forge.repository ??= host.codeHost
  // The body file of a comment is the run's, whichever repository takes the comment.
  forge.repository.read = host.codeHost.read
  const forges = { [on]: { ...host.deps.forges[on], architecture: forge } }
  const deps = { ...host.deps, hasher: { ...sha256, hmacSha256: (key, text) => host.deps.hasher.hmacSha256(key, text) }, forges, architectureRepository: repository }
  return {
    host, deps, forge, repository,
    /** @param {object} request */
    start: (request) => createDesignRun(deps).start(request),
    run: () => createRunPipeline(deps).run({}),
    /** A person answers the question the run waits on. @param {object} decision */
    decide: (decision) => createDecide(deps).decide(decision),
    /** The run ends, as one that published its pull request does. */
    finish: async () => (await openJournal(deps, slug)).journal.append('run.finished', { status: 'done' }),
    /** A file of the run's tracking folder, read as JSON. @param {string} path */
    plan: async (path) => JSON.parse(await host.tracking.read(slug, path)),
  }
}

/** An ADR of the working copy a person accepted before the run. */
export const ACCEPTED_ADR = 'docs/adr/adr-001-example.md'
/** A working copy whose developer consented to publish, with one Accepted ADR. */
export const PUBLISHING = { config: { publish: { ...SETTLED_PUBLISH, pullRequest: true } }, files: { [ACCEPTED_ADR]: '<!-- markdownlint-disable-file -->\n---\nstatus: Accepted\n---\n' } }

/** Where the architect lists the stories of its pass it cannot design, in the run's tracking folder. */
export const BLOCKED_FILE = 'details/blocked-stories.json'

/** The header of the brief of a story of the pass, as the engine's pass file identifies it. @param {any} current @param {string[]} adrs */
export const briefOf = (current, adrs = [ACCEPTED_ADR]) => ({
  version: 1, issue: current.number, forge: current.forge, repository: current.repository, bodySha256: current.bodySha256,
  components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs }], adrs, documents: ['docs/architecture/context-map.md'],
})

/** A brief as the working copy holds it: its header, then the story's design. @param {object | string} header a string is written as it is */
export const briefText = (header) => `<!-- skraft-architecture-brief:v1\n${typeof header === 'string' ? header : JSON.stringify(header)}\n-->\n\n# Checkout\n`

/**
 * A solution architect that writes one brief per story of its pass, in the run's folder.
 * @param {{ adrs?: string[], passes?: number[], header?: (brief: any) => object | string, text?: (header: object | string) => string, also?: Record<string, string | null>, blocked?: Record<number, string> | string | null }} [options]
 *   passes: receives the size of each pass it worked; header: what it writes in place of the header the engine expects; text: the file it makes of that header;
 *   also: the other documents it writes, a null one being removed;
 *   blocked: the stories it cannot design, each with its reason, which it lists and writes no brief for; a string is the list as it writes it;
 *   questions: the open questions it leaves in details/open-questions.json
 */
export const architect = ({ adrs = [ACCEPTED_ADR], passes = [], header = (brief) => brief, text = briefText, also = {}, blocked = null, questions = null } = {}) => agent({ work: async ({ workspace, git, tracking, slug }) => {
  if (questions !== null) await tracking.write(slug, 'details/open-questions.json', JSON.stringify(questions))
  const { stories } = JSON.parse(await tracking.read(slug, 'plans/architecture-pass.json'))
  passes.push(stories.length)
  if (blocked !== null) await tracking.write(slug, BLOCKED_FILE, typeof blocked === 'string' ? blocked : JSON.stringify(Object.entries(blocked).map(([issue, reason]) => ({ issue: Number(issue), reason }))))
  for (const current of stories.filter(({ number }) => typeof blocked === 'string' || !(number in (blocked ?? {})))) {
    const path = `docs/architecture/runs/${slug}/${current.number}-card-checkout.md`
    await workspace.write(path, text(header(briefOf(current, adrs))))
    git.change(path)
  }
  for (const [path, text] of Object.entries(also)) await leave({ workspace, git }, path, text)
} })

/** Writes a document of the working copy, or removes it. @param {any} host @param {string} path @param {string | null} text */
const leave = async ({ workspace, git }, path, text) => {
  if (text !== null) { await workspace.write(path, text); return git.change(path) }
  workspace.files.delete(path)
  git.revert(path)
}

/** What the engine recorded of each attempt of the design step. @param {any} host */
export const designAttempts = (host) => host.events().filter((event) => event.type === 'step.recorded' && event.step === 'design').map(({ attempt, outcome, code, failures }) => [attempt, outcome, code, failures])

/**
 * A design of story 42 whose architect works as each given behaviour, one per attempt.
 * @param {Array<ReturnType<typeof agent>>} architects @param {Parameters<typeof designHost>[0]} [options]
 */
export const designed = async (architects, options = PUBLISHING) => {
  const design = designHost(options)
  await design.start({ issue: 42 })
  design.host.agentRunner.behaviours.push(agent()(design.host), ...architects.map((behaviour) => behaviour(design.host)))
  return { ...design, outcome: await design.run() }
}
