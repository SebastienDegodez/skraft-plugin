import { readJson, succeeded } from './az-cli.mjs'

/**
 * The boards of a GitHub repository, read from its open issues: each one's cards (`projectItems`),
 * the column of each (`Status`) and its Design field (`Design`), in pages of 100 issues that
 * `gh api graphql --paginate --slurp` prints as one array of answers. A card on a board the token
 * does not see is not listed, and an archived card is no card. An issue's Design field is the one
 * of its first card in Ready that has one. Each issue comes with the issues it is blocked by
 * (`blockedBy`, 20 at most), of which the open ones are kept.
 * Measured with gh 2.102.0 on github.com (#662): the pages, as one array; a token without the
 * `read:project` scope fails with exit code 1 and an `INSUFFICIENT_SCOPES` error. Not measured
 * yet: the answer of a token that reads projects, and the two fields read under aliases. Measured
 * too: `blockedBy { nodes { number state } }` on an issue that has none; one that has some is not.
 *
 * @typedef {import('../../application/ports/command-runner.mjs').CommandRunner} CommandRunner
 * @typedef {{ host: string, repository: string } | null} Repository `owner/name` on its host, null when the remote names none
 */
const CALL_TIMEOUT_MS = 120_000
const NO_REPOSITORY = 'The configured forge names no repository.'
const UNREAD = 'GitHub did not return the boards of the open issues: the token gh uses must read projects (scope read:project).'

const QUERY = [
  'query($owner: String!, $name: String!, $endCursor: String) {',
  '  repository(owner: $owner, name: $name) {',
  '    issues(first: 100, states: OPEN, after: $endCursor) {',
  '      pageInfo { hasNextPage endCursor }',
  '      nodes { number blockedBy(first: 20) { nodes { number state } } projectItems(first: 20) { nodes { isArchived',
  '        status: fieldValueByName(name: "Status") { ... on ProjectV2ItemFieldSingleSelectValue { name } }',
  '        design: fieldValueByName(name: "Design") { ... on ProjectV2ItemFieldSingleSelectValue { name } } } } }',
  '    }',
  '  }',
  '}',
].join('\n')

/** @param {string} reason @returns {{ ok: false, reason: string }} */
const failed = (reason) => ({ ok: false, reason })

/**
 * Every open issue of the repository with its cards; a fixed reason when the boards cannot be read.
 * @param {CommandRunner} commandRunner @param {Repository} repository
 */
export const boardCards = async (commandRunner, repository) => {
  if (repository === null) return failed(NO_REPOSITORY)
  const answer = await commandRunner.run({ argv: argvOf(repository), cwd: '.', timeoutMs: CALL_TIMEOUT_MS })
  const issues = succeeded(answer) ? issuesOf(readJson(answer.stdout)) : null
  return issues === null ? failed(UNREAD) : { ok: true, cards: issues.map(cardOf) }
}

/** @param {{ host: string, repository: string }} repository `owner/name` on its host */
const argvOf = ({ host, repository }) => {
  const [owner, name] = repository.split('/')
  return ['gh', 'api', 'graphql', `--hostname=${host}`, '--paginate', '--slurp', '-f', `query=${QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`]
}

/** The issues of every page; null when one page holds none. @param {any} pages @returns {any[] | null} */
const issuesOf = (pages) => {
  if (!Array.isArray(pages) || pages.length === 0) return null
  const listed = pages.map((page) => page?.data?.repository?.issues?.nodes)
  return listed.every(Array.isArray) ? listed.flat() : null
}

/** @param {any} issue */
const cardOf = (issue) => {
  const items = (issue.projectItems?.nodes ?? []).filter((/** @type {any} */ item) => item.isArchived !== true)
  const ready = items.find((/** @type {any} */ item) => item.status?.name === 'Ready' && item.design?.name)
  const blockedBy = (issue.blockedBy?.nodes ?? []).filter((/** @type {any} */ blocker) => blocker.state === 'OPEN').map((/** @type {any} */ blocker) => blocker.number)
  return { issue: issue.number, statuses: items.map((/** @type {any} */ item) => item.status?.name ?? ''), design: ready?.design.name ?? '', blockedBy }
}
