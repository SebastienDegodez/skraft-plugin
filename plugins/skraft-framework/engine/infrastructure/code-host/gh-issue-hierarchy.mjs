import { readJson, succeeded } from './az-cli.mjs'

/**
 * The issues an issue sits under on GitHub, read in one GraphQL call: `parent` gives the issue a
 * sub-issue belongs to, null at the top, and `gh api graphql` prints
 * `{"data":{"repository":{"issue":{"number":2,"parent":{"number":1,"parent":null}}}}}`; an unknown
 * number gives `"issue":null` with an error and exit code 1 (measured with gh 2.102.0 on
 * github.com, #662). GitHub nests sub-issues eight levels at most, so the query asks eight.
 *
 * @typedef {import('../../application/ports/command-runner.mjs').CommandRunner} CommandRunner
 * @typedef {{ host: string, repository: string } | null} Repository `owner/name` on its host, null when the remote names none
 */
const LEVELS = 8
const CALL_TIMEOUT_MS = 120_000
const NO_REPOSITORY = 'The configured forge names no repository.'

/** `parent { number parent { number … } }`, as deep as GitHub nests sub-issues. @param {number} levels @returns {string} */
const parents = (levels) => (levels === 0 ? '' : ` parent { number${parents(levels - 1)} }`)

const QUERY = `query($owner: String!, $name: String!, $number: Int!) { repository(owner: $owner, name: $name) { issue(number: $number) { number${parents(LEVELS)} } } }`

/**
 * The issues above an issue, nearest first; none for an issue that is no sub-issue.
 * @param {CommandRunner} commandRunner @param {Repository} repository @param {number} number
 */
export const ancestorsOf = async (commandRunner, repository, number) => {
  if (repository === null) return failed(NO_REPOSITORY)
  const issue = await asked(commandRunner, repository, number)
  return issue?.number === number ? { ok: true, ancestors: chainOf(issue.parent) } : failed(`GitHub did not return the parents of issue #${number}.`)
}

/**
 * The issue as GitHub answers it, its parents nested in it; null when gh fails or prints no issue.
 * @param {CommandRunner} commandRunner @param {{ host: string, repository: string }} repository @param {number} number @returns {Promise<any>}
 */
const asked = async (commandRunner, repository, number) => {
  const answer = await commandRunner.run({ argv: argvOf(repository, number), cwd: '.', timeoutMs: CALL_TIMEOUT_MS })
  return succeeded(answer) ? readJson(answer.stdout)?.data?.repository?.issue : null
}

/**
 * `-f` sends the owner and the name as written, `-F` the number as a number.
 * @param {{ host: string, repository: string }} repository `owner/name` on its host @param {number} number
 */
const argvOf = ({ host, repository }, number) => {
  const [owner, name] = repository.split('/')
  return ['gh', 'api', 'graphql', `--hostname=${host}`, '-f', `query=${QUERY}`, '-f', `owner=${owner}`, '-f', `name=${name}`, '-F', `number=${number}`]
}

/** The numbers up a chain of parents, nearest first. @param {any} parent @returns {number[]} */
const chainOf = (parent) => (Number.isInteger(parent?.number) ? [parent.number, ...chainOf(parent.parent)] : [])

/** @param {string} reason @returns {{ ok: false, reason: string }} */
const failed = (reason) => ({ ok: false, reason })
