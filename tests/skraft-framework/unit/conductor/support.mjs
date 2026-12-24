import { inMemoryDeps } from '../support/in-memory-host.mjs'
import { createDesignState } from '../../../../plugins/skraft-framework/engine/application/architecture/design-state-usecase.mjs'
import { createConductor } from '../../../../plugins/skraft-framework/engine/application/architecture/conduct-usecase.mjs'

const AS_DESIGNED = 'a'.repeat(64)
const EDITED = 'b'.repeat(64)
export const ADR = 'docs/adr/adr-001-checkout.md'

/** A brief as a design run merged it, for a story of acme/shop whose body read as it does now. */
export const brief = (issue, more = {}) => ({ version: 1, issue, forge: 'github', repository: 'acme/shop', bodySha256: AS_DESIGNED,
  components: ['api'], criteria: [{ id: 'AC-1', components: ['api'], adrs: [] }], adrs: [], documents: [], ...more })
export const markdown = (header) => `<!-- skraft-architecture-brief:v1\n${JSON.stringify(header)}\n-->\n\n# Brief\n`

/**
 * A repository as the forge and the merged base give it. issues: by number, `{ state, body, stories }`
 * (stories: the numbers of its sub-issues); merged: the files of the merged base, by path;
 * unmerged: the stories a brief of which sits on an architecture branch not merged yet;
 * remote: the branches of the remote; pulls: its pull requests; parents: each issue's parent.
 */
export const repository = ({ issues = { 42: {} }, merged = {}, unmerged = [], remote = [], pulls = [], parents = {}, fails = {} } = {}) => {
  const deps = inMemoryDeps()
  const { codeHost } = deps.forges.github
  for (const branch of remote) codeHost.remote[branch] = 'tip'
  codeHost.pullRequests.push(...pulls.map((pull) => ({ body: '', url: `https://github.com/acme/shop/pull/${pull.number}`, ...pull })))
  if (fails.branches) codeHost.fails.lsRemote = fails.branches
  if (fails.pullRequest) codeHost.fails.find = fails.pullRequest
  const read = { issues: [], snapshots: 0, ancestors: [] }
  const issueOf = (number) => ({ number, title: `Issue ${number}`, url: `https://github.com/acme/shop/issues/${number}`, body: 'Acceptance criteria.', state: 'open', labels: [], story: true, forge: 'github', repository: 'acme/shop', stories: [], ...issues[number] })
  const ancestorsOf = (number) => (parents[number] === undefined ? [] : [parents[number], ...ancestorsOf(parents[number])])
  codeHost.ancestors = async (number) => {
    read.ancestors.push(number)
    return fails.ancestors ? { ok: false, reason: fails.ancestors } : { ok: true, ancestors: ancestorsOf(number) }
  }
  deps.forges.github.architecture = {
    read: async (number) => {
      read.issues.push(number)
      return issues[number] === undefined || fails.issue ? { ok: false, code: 'forge-unreadable', reason: fails.issue ?? 'GitHub did not return a readable issue.' } : { ok: true, issue: issueOf(number) }
    },
    descendants: async (number) => (fails.stories ? { ok: false, code: 'forge-unreadable', reason: fails.stories } : { ok: true, stories: issueOf(number).stories.map(issueOf) }),
  }
  const reading = {
    ...deps,
    hasher: { sha256: async (text) => (text.includes('(edited)') ? EDITED : AS_DESIGNED) },
    // The working copy the conductor runs in holds the default branch: no brief of its own.
    sourceControl: { remoteUrl: async () => 'https://github.com/acme/shop.git', files: async () => [] },
    architectureRepository: {
      snapshot: async () => {
        read.snapshots += 1
        return fails.base ? { ok: false, reason: fails.base } : { ok: true, sha: 'merged-sha', paths: Object.keys(merged), read: async (path) => merged[path] ?? null }
      },
      unmerged: async () => ({ ok: true, paths: unmerged.map((issue) => `docs/architecture/runs/epic-7/${issue}-story.md`) }),
    },
  }
  return { deps: reading, codeHost, read, of: (issue) => createDesignState(reading).of({ issue }) }
}

/** When a survey runs: what started on 2026-12-01, UTC, was started today. */
export const NOW = '2026-12-01T09:00:00.000Z'

export const BRIEF_42 = 'docs/architecture/runs/epic-7/42-check-out.md'
export const DESIGNED_42 = { [BRIEF_42]: markdown(brief(42)) }

/**
 * A board over a repository (see `repository`). board: each open issue's columns, by number, an
 * issue on no board having none and a card in no column an empty one; or the cards as the forge
 * lists them; or a text, the reason it cannot be read. runs: the runs of each workflow since the
 * day before, when each started, whether it is still going and its title; or a text, the reason
 * they cannot be read. open: the open issues with their parent and labels, or a text, the reason
 * they cannot be read. refused: the inputs whose launch GitHub refuses.
 */
export const conductor = ({ board = { 42: ['Ready'] }, open = [], runs = {}, now = NOW, refused = [], ...given } = {}) => {
  const { deps, codeHost, read } = repository(given)
  const asked = { board: 0, issues: 0, runs: [], launched: [] }
  codeHost.boardCards = async () => {
    asked.board += 1
    if (typeof board === 'string') return { ok: false, reason: board }
    return { ok: true, cards: Array.isArray(board) ? board : Object.entries(board).map(([issue, statuses]) => ({ issue: Number(issue), statuses })) }
  }
  codeHost.openIssues = async () => {
    asked.issues += 1
    return typeof open === 'string' ? { ok: false, reason: open } : { ok: true, issues: open }
  }
  codeHost.workflowRunsSince = async (workflow, day) => {
    asked.runs.push([workflow, day])
    return typeof runs === 'string' ? { ok: false, reason: runs } : { ok: true, runs: (runs[workflow] ?? []).map((run) => ({ title: workflow.replace('.yml', ''), ...run })) }
  }
  codeHost.startWorkflow = async (workflow, input) => {
    asked.launched.push([workflow, input])
    return refused.includes(input) ? { ok: false, reason: `GitHub did not start ${workflow} with ${input}.` } : { ok: true }
  }
  const clock = { now: () => new Date(now) }
  return { codeHost, read, asked, survey: (request) => createConductor({ ...deps, clock }).survey(request) }
}

/** A survey that could not be made: the job's summary says why. */
export const refusedFor = (code, reason) => ({ ok: false, code, reason, summary: `## skraft conductor (shadow)\n\nNothing was surveyed: ${reason}\n` })

/** What the conductor would do of one card. @param {any} surveyed @param {number} issue */
export const would = (surveyed, issue) => {
  const { state, decision, reason, launch } = surveyed.cards.find((card) => card.issue === issue)
  return { state, decision, reason, launch }
}
