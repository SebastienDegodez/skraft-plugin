// The forge of a design run: a working copy whose origin names GitHub, and a fake gh on a PATH of
// its own (no test reaches a forge) that shows the issues of gh-state.json, their sub-issues and
// their comments, takes the comments and the pull requests a run writes, and keeps each argv in
// gh-calls.jsonl. git is real.
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join } from 'node:path'
import { commitAll, envWithPath, git, tempFolder, toolFolders } from './workspace.mjs'

export const HOST = 'github.example.com'
export const REPOSITORY = 'acme/payment'
/** The user gh is signed in as. */
export const LOGIN = 'sebastien'

// A page of the REST API holds two items here: a list asked without --paginate stops there.
const FAKE_GH = [
  "import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'",
  "import { dirname, join } from 'node:path'",
  "import { fileURLToPath } from 'node:url'",
  'const here = dirname(fileURLToPath(import.meta.url))',
  'const args = process.argv.slice(2)',
  "appendFileSync(join(here, 'gh-calls.jsonl'), `${JSON.stringify(args)}\\n`)",
  "const state = JSON.parse(readFileSync(join(here, 'gh-state.json'), 'utf8'))",
  // Under macOS a pipe is written asynchronously: an exit right after a long answer would cut it.
  'process.stdout._handle?.setBlocking?.(true)',
  "const said = (text) => { process.stdout.write(`${text}\\n`); process.exit(0) }",
  "const refused = (text = 'SECRET-STDERR') => { process.stderr.write(`${text}\\n`); process.exit(1) }",
  "const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3)",
  "if (args[0] === '--version') said('gh version 2.92.0')",
  "if (args[0] === 'auth') process.exit(state.signedIn ? 0 : 1)",
  "if (args[1] === 'set-default') refused('no default repository has been set')",
  "const save = () => writeFileSync(join(here, 'gh-state.json'), JSON.stringify(state))",
  "const fileOf = (text) => readFileSync(text, 'utf8')",
  "if (args[0] === 'repo' && args[1] === 'view') { if (state.defaultBranch === null) refused(); said(state.defaultBranch) }",
  "if (args[0] === 'pr') {",
  "  if (args.includes('--help')) said('FLAGS\\n      --attach file          Attach an image or video file')",
  "  const repo = option('repo')",
  "  const pulls = state.pulls.filter((pull) => pull.repo === repo)",
  "  if (args[1] === 'list') said(JSON.stringify(pulls.filter((pull) => pull.head === option('head')).slice(-1).map(({ number, url, state: status, body }) => ({ number, url, state: status, body }))))",
  "  if (args[1] === 'create') {",
  "    const number = 7 + state.pulls.length",
  "    state.pulls.push({ repo, number, url: `https://${repo}/pull/${number}`, state: 'OPEN', base: option('base'), head: option('head'), title: option('title'), body: fileOf(option('body-file')), draft: args.includes('--draft') })",
  "    save()",
  "    said(`Creating pull request\\n${state.pulls.at(-1).url}`)",
  "  }",
  "  const pull = pulls.find((one) => String(one.number) === args[2])",
  "  if (pull === undefined) refused(`GraphQL: Could not resolve to a PullRequest with the number of ${args[2]}. (repository.pullRequest)`)",
  "  if (args[1] === 'edit') { pull.body = fileOf(option('body-file')); save(); said(pull.url) }",
  "  if (args[1] === 'ready') { pull.draft = false; save(); process.exit(0) }",
  "  if (args[1] === 'view') said(JSON.stringify({ ...pull, headRefName: pull.head, isCrossRepository: false, isDraft: pull.draft }))",
  "}",
  "if (args[0] === 'issue' && args[1] === 'view') {",
  "  const issue = state.issues[`${option('repo')}#${args[2]}`]",
  "  if (state.fails.includes('view')) refused()",
  "  if (issue === undefined) refused(`GraphQL: Could not resolve to an issue or pull request with the number of ${args[2]}. (repository.issue)`)",
  "  if (typeof issue === 'string') said(issue)",
  "  const whole = { number: Number(args[2]), title: 'Card checkout', body: '', state: 'OPEN', url: `https://${option('repo')}/${issue.pull ? 'pull' : 'issues'}/${issue.number ?? args[2]}`, ...issue, labels: (issue.labels ?? []).map((name) => ({ id: `L_${name}`, name, color: 'ededed' })) }",
  "  said(JSON.stringify(Object.fromEntries(option('json').split(',').map((field) => [field, whole[field]]))))",
  "}",
    // The conductor's reads: the boards and the parents of an issue (GraphQL), the runs of a workflow, a run started.
  "if (args[0] === 'api' && args[1] === 'graphql') {",
  "  const field = (name) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1)",
  "  const query = field('query') ?? ''",
  "  const card = ({ number, statuses, design = '', blockedBy = [] }) => ({ number, blockedBy: { nodes: blockedBy.map((one) => ({ number: one, state: 'OPEN' })) }, projectItems: { nodes: statuses.map((name) => ({ isArchived: false, status: name === '' ? null : { name }, design: design === '' ? null : { name: design } })) } })",
  "  if (query.includes('projectItems')) { if (!Array.isArray(state.board)) refused(); said(JSON.stringify([{ data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: state.board.map(card) } } } }])) }",
  "  const listed = ({ number, parent = null, labels = [] }) => ({ number, parent: parent === null ? null : { number: parent }, labels: { nodes: labels.map((name) => ({ name })) }, blockedBy: { nodes: [] } })",
  "  if (query.includes('labels(')) { if (!Array.isArray(state.open)) refused(); said(JSON.stringify([{ data: { repository: { issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: state.open.map(listed) } } } }])) }",
  "  const chain = (number) => (state.parents?.[number] === undefined ? null : { number: state.parents[number], parent: chain(state.parents[number]) })",
  "  if (query.includes('parent {') && state.parents !== null) said(JSON.stringify({ data: { repository: { issue: { number: Number(field('number')), parent: chain(Number(field('number'))) } } } }))",
  "  refused()",
  "}",
  "const runsOf = /^repos\\/[^/]+\\/[^/]+\\/actions\\/workflows\\/([^/]+)\\/runs\\?/.exec(args.at(-1) ?? '')",
  "if (args[0] === 'api' && runsOf !== null) said(JSON.stringify([{ total_count: 0, workflow_runs: state.runs?.[runsOf[1]] ?? [] }]))",
  "if (args[0] === 'workflow' && args[1] === 'run') { state.launched = [...(state.launched ?? []), args.slice(2)]; save(); process.exit(0) }",
"if (args[0] === 'api') {",
  "  const path = args.at(-1)",
  "  const host = option('hostname')",
  "  if (path === 'user') { if (state.login === null) refused(); said(option('jq') === '.login' ? state.login : JSON.stringify({ login: state.login })) }",
  "  const commentUrl = (repository, number, id) => `https://${host}/${repository}/issues/${number}#issuecomment-${id}`",
  // A comment's id tells its issue and its rank there: the second comment of issue 42 is 42002.
  "  const kept = /^repos\\/([^/]+\\/[^/]+)\\/issues\\/comments\\/(\\d+)$/.exec(path)",
  "  if (kept !== null) {",
  "    const number = Math.floor(Number(kept[2]) / 1000)",
  "    const comment = state.issues[`${host}/${kept[1]}#${number}`]?.comments?.[Number(kept[2]) % 1000 - 1]",
  "    if (comment === undefined) refused('gh: Not Found (HTTP 404)')",
  "    if (option('method') === 'PATCH') { comment.body = fileOf(option('field').slice('body=@'.length)); save(); said(commentUrl(kept[1], number, kept[2])) }",
  "    if (option('jq') === '.body') said(comment.body)",
  "    said(JSON.stringify({ user: { login: comment.by }, issue_url: `https://api.${host}/repos/${kept[1]}/issues/${number}` }))",
  "  }",
  "  const listed = /^repos\\/([^/]+\\/[^/]+)\\/issues\\/(\\d+)\\/(sub_issues|comments)$/.exec(path)",
  "  if (listed === null || state.fails.includes(listed[3])) refused()",
  "  const issue = state.issues[`${host}/${listed[1]}#${listed[2]}`] ?? {}",
  "  const subIssue = (child) => (typeof child === 'number' ? { number: child, repository_url: `https://${host}/api/v3/repos/${listed[1]}` } : child)",
  "  const idOf = (index) => Number(listed[2]) * 1000 + index + 1",
  "  if (option('method') === 'POST') {",
  "    issue.comments = [...(issue.comments ?? []), { by: state.login, body: fileOf(option('field').slice('body=@'.length)) }]",
  "    state.issues[`${host}/${listed[1]}#${listed[2]}`] = issue",
  "    save()",
  "    said(commentUrl(listed[1], listed[2], idOf(issue.comments.length - 1)))",
  "  }",
  "  const comment = ({ by, body }, index) => ({ user: { login: by }, body, html_url: commentUrl(listed[1], listed[2], idOf(index)) })",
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
 * @param {{ issues?: Record<number, ForgeIssue | string>, origin?: string, upstream?: string | null, signedIn?: boolean, login?: string | null, fails?: string[], defaultBranch?: string | null, first?: boolean }} [options]
 *   issues: those of the repository the scope is read on, by number; origin, upstream: the URLs
 *   of the working copy's remotes; login: null when gh cannot tell who is signed in; fails: what
 *   gh fails to answer, among `view`, `sub_issues` and `comments`; defaultBranch: the
 *   repository's, null when gh cannot tell; first: the fake gh is first on this process's PATH
 *   until the test ends, for a command run in this process, which reads PATH there
 */
export const designForge = (t, { issues = {}, origin = `https://${HOST}/${REPOSITORY}.git`, upstream = null, signedIn = true, login = LOGIN, fails = [], defaultBranch = 'main', first = false } = {}) => {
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
  save({ signedIn, login, fails, defaultBranch, pulls: [], issues: on(issues) })
  writeFileSync(join(bin, 'gh.mjs'), FAKE_GH)
  writeFileSync(join(bin, 'gh-calls.jsonl'), '')
  writeFileSync(join(bin, 'gh.cmd'), `@"${process.execPath}" "%~dp0gh.mjs" %*\r\n`)
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'gh.mjs')}" "$@"\n`)
  chmodSync(join(bin, 'gh'), 0o755)
  if (first) firstOnPath(t, bin)
  return {
    root, cwd, bin,
    env: envWithPath([bin, ...toolFolders()]),
    /** Changes what gh answers from now on. @param {object} patch */
    set: (patch) => save({ ...state(), ...patch }),
    /** The issues of another repository gh also shows. @param {string} repository `<host>/<owner>/<repo>` @param {Record<number, ForgeIssue | string>} listed */
    also: (repository, listed) => save({ ...state(), issues: { ...state().issues, ...on(listed, repository) } }),
    /** The pull requests gh opened, in order. @returns {Array<{ repo: string, number: number, url: string, state: string, base: string, head: string, title: string, body: string, draft: boolean }>} */
    pulls: () => state().pulls,
    /** The comments of an issue, in order, of the repository unless another is named. @param {number} number @param {string} [repository] `<host>/<owner>/<repo>` @returns {Array<{ by: string, body: string }>} */
    comments: (number, repository = `${HOST}/${REPOSITORY}`) => state().issues[`${repository}#${number}`]?.comments ?? [],
    /** Every argv gh was started with, in order. @returns {string[][]} */
    calls: () => readFileSync(join(bin, 'gh-calls.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)),
  }
}

/** Puts a folder first on this process's PATH until the test ends. @param {import('node:test').TestContext} t @param {string} bin */
const firstOnPath = (t, bin) => {
  const key = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH'
  const path = process.env[key]
  process.env[key] = [bin, path].join(delimiter)
  t.after(() => { process.env[key] = path })
}
