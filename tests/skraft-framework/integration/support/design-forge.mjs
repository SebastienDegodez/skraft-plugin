// The forge a design run reads its scope from: a working copy whose origin names GitHub, and a
// fake gh on a PATH of its own (no test reaches a forge) that shows the issues of gh-state.json,
// their sub-issues and their comments, and keeps each argv in gh-calls.jsonl. git is real.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { commitAll, envWithPath, git, tempFolder, toolFolders } from './workspace.mjs'

export const HOST = 'github.example.com'
export const REPOSITORY = 'acme/payment'
/** The user gh is signed in as. */
export const LOGIN = 'sebastien'

// A page of the REST API holds two items here: a list asked without --paginate stops there.
const FAKE_GH = [
  "import { appendFileSync, readFileSync } from 'node:fs'",
  "import { dirname, join } from 'node:path'",
  "import { fileURLToPath } from 'node:url'",
  'const here = dirname(fileURLToPath(import.meta.url))',
  'const args = process.argv.slice(2)',
  "appendFileSync(join(here, 'gh-calls.jsonl'), `${JSON.stringify(args)}\\n`)",
  "const state = JSON.parse(readFileSync(join(here, 'gh-state.json'), 'utf8'))",
  "const said = (text) => { process.stdout.write(`${text}\\n`); process.exit(0) }",
  "const refused = (text = 'SECRET-STDERR') => { process.stderr.write(`${text}\\n`); process.exit(1) }",
  "const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)",
  "if (args[0] === '--version') said('gh version 2.92.0')",
  "if (args[0] === 'auth') process.exit(state.signedIn ? 0 : 1)",
  "if (args[1] === 'set-default') refused('no default repository has been set')",
  "if (args[0] === 'issue' && args[1] === 'view') {",
  "  const issue = state.issues[`${option('repo')}#${args[2]}`]",
  "  if (state.fails.includes('view')) refused()",
  "  if (issue === undefined) refused(`GraphQL: Could not resolve to an issue or pull request with the number of ${args[2]}. (repository.issue)`)",
  "  if (typeof issue === 'string') said(issue)",
  "  const whole = { number: Number(args[2]), title: 'Card checkout', body: '', state: 'OPEN', url: `https://${option('repo')}/${issue.pull ? 'pull' : 'issues'}/${issue.number ?? args[2]}`, ...issue, labels: (issue.labels ?? []).map((name) => ({ id: `L_${name}`, name, color: 'ededed' })) }",
  "  said(JSON.stringify(Object.fromEntries(option('json').split(',').map((field) => [field, whole[field]]))))",
  "}",
  "if (args[0] === 'api') {",
  "  const path = args.at(-1)",
  "  const host = option('hostname')",
  "  if (path === 'user') { if (state.login === null) refused(); said(option('jq') === '.login' ? state.login : JSON.stringify({ login: state.login })) }",
  "  const listed = /^repos\\/([^/]+\\/[^/]+)\\/issues\\/(\\d+)\\/(sub_issues|comments)$/.exec(path)",
  "  if (listed === null || state.fails.includes(listed[3])) refused()",
  "  const issue = state.issues[`${host}/${listed[1]}#${listed[2]}`] ?? {}",
  "  const subIssue = (child) => (typeof child === 'number' ? { number: child, repository_url: `https://${host}/api/v3/repos/${listed[1]}` } : child)",
  "  const comment = ({ by, body }, index) => ({ user: { login: by }, body, html_url: `https://${host}/${listed[1]}/issues/${listed[2]}#issuecomment-${901 + index}` })",
  "  const items = listed[3] === 'sub_issues' ? (issue.children ?? []).map(subIssue) : (issue.comments ?? []).map(comment)",
  "  const page = args.includes('--paginate') ? items : items.slice(0, 2)",
  "  said(option('jq') === '.[]' ? page.map((item) => JSON.stringify(item)).join('\\n') : JSON.stringify(page))",
  "}",
  'refused()',
  '',
].join('\n')

/**
 * @typedef {{ title?: string, body?: string, state?: string, labels?: string[], pull?: boolean, number?: number, children?: Array<number | object>, comments?: Array<{ by: string, body: string }> }} ForgeIssue
 *   state: as gh prints it, OPEN unless given; pull: the number is a pull request's; number: the
 *   number gh answers with, the one asked unless given; children: its sub-issues, a number for one
 *   of the same repository, else the item as the REST API gives it; a string in place of an
 *   issue is printed as it is.
 */

/**
 * A working copy on `main` whose origin is the repository on the forge, and the fake gh that
 * answers for it.
 * @param {import('node:test').TestContext} t
 * @param {{ issues?: Record<number, ForgeIssue | string>, origin?: string, upstream?: string | null, signedIn?: boolean, login?: string | null, fails?: string[] }} [options]
 *   issues: those of the repository the scope is read on, by number; origin, upstream: the URLs
 *   of the working copy's remotes; login: null when gh cannot tell who is signed in; fails: what
 *   gh fails to answer, among `view`, `sub_issues` and `comments`
 */
export const designForge = (t, { issues = {}, origin = `https://${HOST}/${REPOSITORY}.git`, upstream = null, signedIn = true, login = LOGIN, fails = [] } = {}) => {
  const root = tempFolder(t, 'skraft design ')
  const cwd = join(root, 'payment')
  mkdirSync(cwd)
  writeFileSync(join(cwd, 'README.md'), 'hello\n')
  commitAll(cwd)
  git(cwd, 'remote', 'add', 'origin', origin)
  if (upstream !== null) git(cwd, 'remote', 'add', 'upstream', upstream)
  const bin = join(root, 'bin')
  mkdirSync(bin)
  const on = (/** @type {Record<number, ForgeIssue | string>} */ listed, repository = `${HOST}/${REPOSITORY}`) => Object.fromEntries(Object.entries(listed).map(([number, issue]) => [`${repository}#${number}`, issue]))
  const state = () => JSON.parse(readFileSync(join(bin, 'gh-state.json'), 'utf8'))
  const save = (/** @type {object} */ next) => writeFileSync(join(bin, 'gh-state.json'), JSON.stringify(next))
  save({ signedIn, login, fails, issues: on(issues) })
  writeFileSync(join(bin, 'gh.mjs'), FAKE_GH)
  writeFileSync(join(bin, 'gh-calls.jsonl'), '')
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  return {
    root, cwd, bin,
    env: envWithPath([bin, ...toolFolders()]),
    /** Changes what gh answers from now on. @param {object} patch */
    set: (patch) => save({ ...state(), ...patch }),
    /** The issues of another repository gh also shows. @param {string} repository `<host>/<owner>/<repo>` @param {Record<number, ForgeIssue | string>} listed */
    also: (repository, listed) => save({ ...state(), issues: { ...state().issues, ...on(listed, repository) } }),
    /** Every argv gh was started with, in order. @returns {string[][]} */
    calls: () => readFileSync(join(bin, 'gh-calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)),
  }
}
