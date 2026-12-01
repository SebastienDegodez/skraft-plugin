import { readJson, succeeded } from '../code-host/az-cli.mjs'

/**
 * A pull request of a GitHub repository, its commits and its repository's merge settings, in one
 * GraphQL query whose commits come in pages of 100 that `gh api graphql --paginate --slurp`
 * prints as one array of answers, each repeating the repository's fields.
 * Measured with gh 2.102.0 on github.com (#662): the pages, as one array, commit after commit;
 * the settings as GitHub names them (`COMMIT_OR_PR_TITLE`, `COMMIT_MESSAGES`, `MERGE_MESSAGE`,
 * `PR_TITLE`); a pull request that does not exist fails with exit code 1 and a `null` pull
 * request. Not measured yet: the workflow's own token reading the merge settings on a runner.
 *
 * @typedef {import('../../domain/review/kept-messages.mjs').PullRequest} PullRequest
 * @typedef {{
 *   commandRunner: import('../../application/ports/command-runner.mjs').CommandRunner,
 *   codeHost: Pick<import('../../application/ports/code-host.mjs').CodeHost, 'repository'>,
 *   forge: import('../../domain/config/forge.mjs').Forge,
 * }} Deps
 */
const CALL_TIMEOUT_MS = 120_000
const NOT_ON_AZURE = 'The messages a merge keeps are read on GitHub only.'
const NO_REPOSITORY = 'The configured forge names no repository.'

const QUERY = [
  'query($owner: String!, $name: String!, $number: Int!, $endCursor: String) {',
  '  repository(owner: $owner, name: $name) {',
  '    squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed',
  '    squashMergeCommitTitle squashMergeCommitMessage mergeCommitTitle mergeCommitMessage',
  '    pullRequest(number: $number) {',
  '      title body',
  '      commits(first: 100, after: $endCursor) { pageInfo { hasNextPage endCursor } nodes { commit { oid message parents { totalCount } } } }',
  '    }',
  '  }',
  '}',
].join('\n')

/** @param {Deps} deps */
export const createMergeMessages = (deps) => Object.freeze({
  /** @param {number} number */
  of: (number) => pullRequestOf(deps, number),
})

/** @param {string} reason @returns {{ ok: false, reason: string }} */
const failed = (reason) => ({ ok: false, reason })

/** @param {Deps} deps @param {number} number */
const pullRequestOf = async (deps, number) => {
  if (deps.forge === 'azure-devops') return failed(NOT_ON_AZURE)
  const repository = await deps.codeHost.repository()
  if (repository === null) return failed(NO_REPOSITORY)
  const answer = await deps.commandRunner.run({ argv: argvOf(repository, number), cwd: '.', timeoutMs: CALL_TIMEOUT_MS })
  const pull = succeeded(answer) ? pullOf(readJson(answer.stdout)) : null
  return pull === null ? failed(`GitHub did not return pull request #${number} with its commits and its repository's merge settings.`) : { ok: true, ...pull }
}

/** @param {{ host: string, repository: string }} repository `owner/name` on its host @param {number} number */
const argvOf = ({ host, repository }, number) => {
  const [owner, name] = repository.split('/')
  return ['gh', 'api', 'graphql', `--hostname=${host}`, '--paginate', '--slurp', '-f', `query=${QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`]
}

/** The pull request of every page; null when one page holds none, or settings GitHub does not name so. @param {any} pages @returns {PullRequest | null} */
const pullOf = (pages) => {
  if (!Array.isArray(pages) || pages.length === 0) return null
  const repositories = pages.map((page) => page?.data?.repository)
  if (!repositories.every((repository) => Array.isArray(repository?.pullRequest?.commits?.nodes))) return null
  const [first] = repositories
  const settings = settingsOf(first)
  return settings === null ? null : { title: String(first.pullRequest.title), body: String(first.pullRequest.body ?? ''), settings, commits: repositories.flatMap((repository) => repository.pullRequest.commits.nodes.map(commitOf)) }
}

/** @param {any} repository @returns {PullRequest['settings'] | null} */
const settingsOf = (repository) => {
  const allowed = [repository.squashMergeAllowed, repository.mergeCommitAllowed, repository.rebaseMergeAllowed]
  if (!allowed.every((value) => typeof value === 'boolean')) return null
  const [squash, merge, rebase] = allowed
  return { squash, merge, rebase, squashTitle: repository.squashMergeCommitTitle, squashMessage: repository.squashMergeCommitMessage, mergeTitle: repository.mergeCommitTitle, mergeMessage: repository.mergeCommitMessage }
}

/** A commit: its subject, the first line of its message, and the rest, trimmed. @param {any} node */
const commitOf = ({ commit }) => {
  const [subject, ...rest] = String(commit.message).split('\n')
  return { sha: String(commit.oid), subject, body: rest.join('\n').trim(), parents: Number(commit.parents?.totalCount ?? 1) }
}
