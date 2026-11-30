import { inMemoryDeps } from './in-memory-host.mjs'
import { createDesignState } from '../../../../plugins/skraft-design/engine/application/architecture/design-state.mjs'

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
  const issueOf = (number) => ({ number, title: `Issue ${number}`, body: 'Acceptance criteria.', state: 'open', labels: [], story: true, forge: 'github', repository: 'acme/shop', stories: [], ...issues[number] })
  const ancestorsOf = (number) => (parents[number] === undefined ? [] : [parents[number], ...ancestorsOf(parents[number])])
  const reading = {
    ...deps,
    hasher: { sha256: async (text) => (text.includes('(edited)') ? EDITED : AS_DESIGNED) },
    architectureForge: {
      read: async (number) => { read.issues.push(number); return issues[number] === undefined || fails.issue ? { ok: false, code: 'forge-unreadable', reason: fails.issue ?? 'GitHub did not return a readable issue.' } : { ok: true, issue: issueOf(number) } },
      descendants: async (number) => (fails.stories ? { ok: false, code: 'forge-unreadable', reason: fails.stories } : { ok: true, stories: issueOf(number).stories.map(issueOf) }),
    },
    issueHierarchy: { ancestors: async (number) => { read.ancestors.push(number); return fails.ancestors ? { ok: false, reason: fails.ancestors } : { ok: true, ancestors: ancestorsOf(number) } } },
    architectureRepository: {
      snapshot: async () => { read.snapshots += 1; return fails.base ? { ok: false, reason: fails.base } : { ok: true, sha: 'merged-sha', paths: Object.keys(merged), read: async (path) => merged[path] ?? null } },
      unmerged: async (issue) => ({ ok: true, found: unmerged.includes(issue) }),
    },
  }
  return { deps: reading, codeHost, read, of: (issue) => createDesignState(reading).of({ issue }) }
}
