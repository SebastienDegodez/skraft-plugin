import { readJson, succeeded } from './az-cli.mjs'

/**
 * The open issues of a GitHub repository, each with the issue it is right under (`parent`), its
 * labels (100, the most GitHub gives an issue) and the open issues it is blocked by (20 at most),
 * in pages of 100 that `gh api graphql --paginate --slurp` prints as one array of answers. It reads
 * no project: the workflow's own token is meant to be enough, which no runner has measured yet.
 *
 * @typedef {import('../../application/ports/command-runner.mjs').CommandRunner} CommandRunner
 * @typedef {{ host: string, repository: string } | null} Repository `owner/name` on its host, null when the remote names none
 */
const CALL_TIMEOUT_MS = 120_000
const NO_REPOSITORY = 'The configured forge names no repository.'
const UNREAD = 'GitHub did not return the open issues.'

const QUERY = [
  'query($owner: String!, $name: String!, $endCursor: String) {',
  '  repository(owner: $owner, name: $name) {',
  '    issues(first: 100, states: OPEN, after: $endCursor) {',
  '      pageInfo { hasNextPage endCursor }',
  '      nodes { number parent { number } labels(first: 100) { nodes { name } } blockedBy(first: 20) { nodes { number state } } }',
  '    }',
  '  }',
  '}',
].join(' ')

/** @param {string} reason @returns {{ ok: false, reason: string }} */
const failed = (reason) => ({ ok: false, reason })

/**
 * Every open issue of the repository; a fixed reason when they cannot be read.
 * @param {CommandRunner} commandRunner @param {Repository} repository
 */
export const openIssues = async (commandRunner, repository) => {
  if (repository === null) return failed(NO_REPOSITORY)
  const answer = await commandRunner.run({ argv: argvOf(repository), cwd: '.', timeoutMs: CALL_TIMEOUT_MS })
  const nodes = succeeded(answer) ? nodesOf(readJson(answer.stdout)) : null
  return nodes === null ? failed(UNREAD) : { ok: true, issues: nodes.map(issueOf) }
}

/** @param {{ host: string, repository: string }} repository `owner/name` on its host */
const argvOf = ({ host, repository }) => {
  const [owner, name] = repository.split('/')
  return ['gh', 'api', 'graphql', `--hostname=${host}`, '--paginate', '--slurp', '-f', `query=${QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`]
}

/** The issues of every page; null when one page holds none. @param {any} pages @returns {any[] | null} */
const nodesOf = (pages) => {
  if (!Array.isArray(pages) || pages.length === 0) return null
  const listed = pages.map((page) => page?.data?.repository?.issues?.nodes)
  return listed.every(Array.isArray) ? listed.flat() : null
}

/** @param {any} node @returns {import('../../domain/architecture/epic-gate.mjs').OpenIssue} */
const issueOf = ({ number, parent, labels, blockedBy }) => ({
  issue: number,
  parent: parent?.number ?? null,
  labels: labels.nodes.map((/** @type {any} */ { name }) => name),
  blockedBy: blockedBy.nodes.filter((/** @type {any} */ { state }) => state === 'OPEN').map((/** @type {any} */ blocker) => blocker.number),
})
