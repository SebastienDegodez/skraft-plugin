/**
 * The messages a merge keeps (#662): the review's stage that calls no model judges what the
 * repository's history will hold once the pull request is merged, by the ways the repository
 * allows. A squash keeps one message, titled by the pull request, or by its commit when the
 * repository says so and the pull request has one; a rebase keeps every commit; a merge commit
 * keeps every commit, and the title of the pull request when it titles the merge. The merges of
 * a branch are not judged, nor a title GitHub writes. Each message follows `type(scope): subject`,
 * and a `feat` or a `fix` cites its issue.
 *
 * @typedef {{
 *   squash: boolean, merge: boolean, rebase: boolean,
 *   squashTitle: 'PR_TITLE' | 'COMMIT_OR_PR_TITLE', squashMessage: 'PR_BODY' | 'COMMIT_MESSAGES' | 'BLANK',
 *   mergeTitle: 'PR_TITLE' | 'MERGE_MESSAGE', mergeMessage: 'PR_BODY' | 'PR_TITLE' | 'BLANK',
 * }} MergeSettings the ways the repository merges, as GitHub names them
 * @typedef {{ sha: string, subject: string, body: string, parents: number }} PullCommit
 * @typedef {{ title: string, body: string, commits: PullCommit[], settings: MergeSettings }} PullRequest
 * @typedef {'ok' | 'not-conventional' | 'issue-reference-missing'} MessageVerdict
 * @typedef {{ from: string, subject: string, body: string }} Kept
 */
import { PLUGIN_SOURCE } from '../architecture/ci-settings.mjs'

const PR_MESSAGES_WORKFLOW = 'skraft-pr-messages.yml'

/** Its workflow, shipped beside the delivery's: where a project holds it, the command that writes it, what it reads. */
export const PR_MESSAGES = Object.freeze({
  workflow: PR_MESSAGES_WORKFLOW,
  file: `.github/workflows/${PR_MESSAGES_WORKFLOW}`,
  command: 'ci-pr-messages-install',
  secrets: Object.freeze([]),
  variables: PLUGIN_SOURCE,
})

const TITLE = 'the title of the pull request'

/** @param {PullCommit} commit @returns {Kept} */
const ofCommit = ({ sha, subject, body }) => ({ from: `commit ${sha.slice(0, 7)}`, subject, body })

/** Every commit's message, one after the other. @param {PullCommit[]} commits */
const messagesOf = (commits) => commits.map(({ subject, body }) => (body === '' ? subject : `${subject}\n\n${body}`)).join('\n\n')

const SQUASH_BODY = Object.freeze({
  PR_BODY: (/** @type {PullRequest} */ pull) => pull.body,
  COMMIT_MESSAGES: (/** @type {PullRequest} */ pull) => messagesOf(pull.commits),
  BLANK: () => '',
})

/** The one message a squash keeps. @param {PullRequest} pull @returns {Kept} */
const squashed = (pull) => {
  const [only] = pull.commits
  if (pull.settings.squashTitle === 'COMMIT_OR_PR_TITLE' && pull.commits.length === 1) return ofCommit(only)
  return { from: TITLE, subject: pull.title, body: (SQUASH_BODY[pull.settings.squashMessage] ?? SQUASH_BODY.BLANK)(pull) }
}

/** The title a merge commit takes from the pull request; none when GitHub writes it. @param {PullRequest} pull @returns {Kept[]} */
const mergeTitle = ({ settings, title, body }) => (settings.mergeTitle === 'PR_TITLE' ? [{ from: TITLE, subject: title, body: settings.mergeMessage === 'PR_BODY' ? body : '' }] : [])

/** @param {PullRequest} pull */
const everyCommit = (pull) => pull.commits.filter(({ parents }) => parents === 1).map(ofCommit)

/**
 * Every message the merge keeps, by any way the repository allows, each once: the title of the
 * pull request first, then its commits in their order.
 * @param {PullRequest} pull @returns {Kept[]}
 */
export const keptMessages = (pull) => {
  const { squash, merge, rebase } = pull.settings
  const kept = [...(squash ? [squashed(pull)] : []), ...(merge ? mergeTitle(pull) : []), ...(merge || rebase ? everyCommit(pull) : [])]
  const once = [...new Map(kept.map((message) => [message.from, message])).values()]
  return [...once.filter(({ from }) => from === TITLE), ...once.filter(({ from }) => from !== TITLE)]
}

const CONVENTIONAL = /^([a-z]+)(?:\([^()\r\n]+\))?!?: \S/
const TYPES = Object.freeze(['feat', 'fix', 'test', 'refactor', 'style', 'perf', 'docs', 'chore', 'build', 'ci', 'revert'])
const CITING = Object.freeze(['feat', 'fix'])
/** An issue cited: `#12` (not an HTML entity), `GH-12`, or an issue URL. */
const REFERENCE = /(?:(?<!&)#|\bGH-|\/issues\/)\d+\b/i

/** @param {Kept} message @returns {MessageVerdict} */
export const verdictOf = ({ subject, body }) => {
  const type = CONVENTIONAL.exec(subject)?.[1]
  if (type === undefined || !TYPES.includes(type)) return 'not-conventional'
  return CITING.includes(type) && !REFERENCE.test(`${subject}\n${body}`) ? 'issue-reference-missing' : 'ok'
}

const SQUASH_TITLED = Object.freeze({
  PR_TITLE: 'by squash, titled by the pull request',
  COMMIT_OR_PR_TITLE: 'by squash, titled by its commit when the pull request has one, by the pull request otherwise',
})

/** @param {MergeSettings} settings */
const waysOf = (settings) => [
  ...(settings.squash ? [SQUASH_TITLED[settings.squashTitle]] : []),
  ...(settings.merge ? [`by a merge commit, titled by ${settings.mergeTitle === 'PR_TITLE' ? 'the pull request' : 'GitHub'}`] : []),
  ...(settings.rebase ? ['by rebase'] : []),
]

const SAID = Object.freeze({ 'ok': 'ok', 'not-conventional': 'does not follow `type(scope): subject`', 'issue-reference-missing': 'cites no issue' })

/** @param {string} text */
const cell = (text) => text.replaceAll('|', '\\|')

/**
 * What a person reads of the check, in Markdown.
 * @param {MergeSettings} settings @param {Array<Kept & { verdict: MessageVerdict }>} messages
 */
export const summaryOf = (settings, messages) => [
  '## skraft: the messages the merge keeps',
  '',
  `The repository merges ${waysOf(settings).join('; ')}. Each message the merge keeps follows \`type(scope): subject\`, and a \`feat\` or a \`fix\` cites its issue (\`#12\`, \`GH-12\` or its URL).`,
  '',
  '| Kept from | Message | Verdict |',
  '| --- | --- | --- |',
  ...messages.map(({ from, subject, verdict }) => `| ${from} | ${cell(subject)} | ${SAID[verdict]} |`),
  '',
].join('\n')
