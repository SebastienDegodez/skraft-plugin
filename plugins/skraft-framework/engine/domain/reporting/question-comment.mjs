import { cell, code, inert, oneLine } from './markdown-safety.mjs'
import { takesInstruction } from '../decisions/questions.mjs'

/**
 * The comment a CI run posts for each question it waits on: on its issue before it has committed
 * anything (a forge opens no pull request without a commit), then on its draft pull request. One
 * comment per question, its marker naming the question's key, so that a new question never
 * rewrites an earlier one; the engine rewrites one only to say it was answered. Each reads as a
 * person reads it: a title, the question, the answers and what each does, then the reply to copy.
 *
 * @typedef {{ key: string, kind: import('../decisions/questions.mjs').QuestionKind, text: string, options: readonly string[], refusals?: readonly string[] }} PostedQuestion
 * @typedef {{ branch: string } & PostedQuestion} RunQuestion
 *   branch: the branch of the run that asks it
 * @typedef {'issue' | 'pull-request'} Place
 */

const MARKER = 'skraft:question:v1'

/**
 * The marker of the comment of one question of a run: the run's branch, by which a reply on an
 * issue finds the run it resumes, then the question's key.
 * @param {string} branch @param {string} key
 */
export const questionMarker = (branch, key) => `<!-- ${MARKER} branch=${branch} key=${key} -->`

const ASKED = /^<!-- skraft:question:v1 branch=(\S+) key=\S+ -->/

/** The branch of the run that asked the last question among comments, oldest first; null when none is a question. @param {string[]} bodies */
export const lastAskedBranch = (bodies) => bodies.map((body) => ASKED.exec(body)?.[1]).findLast((branch) => branch !== undefined) ?? null

/**
 * The owners of a CODEOWNERS catch-all rule: its last line whose pattern is `*`, as GitHub reads
 * the last matching pattern; none without one.
 * @param {string | null} text
 */
export const catchAllOwners = (text) => {
  const rule = (text ?? '').split('\n').map((line) => line.trim()).filter((line) => line !== '' && !line.startsWith('#')).findLast((line) => line.split(/\s+/)[0] === '*')
  return rule === undefined ? [] : rule.split(/\s+/).slice(1).filter((owner) => /^@[\w./-]+$/.test(owner))
}

/** The longest answer an answered comment quotes. */
const ANSWER_LENGTH = 500

const INTRO = Object.freeze({
  issue: 'skraft waits on a person before it commits anything; answer in one comment on this issue.',
  'pull-request': 'skraft waits on a person; answer in one comment on this pull request.',
})

/** What an answer does, by the kind of question, else for any question. */
const EFFECTS = Object.freeze({
  instruction: 'runs the step again, with what it left and your words',
  REFRESH: 'takes the base branch as it is now and designs again from its first step, in this run',
  STOP: 'ends the run',
  RETRY: 'tries the step again, once the machine is fixed',
  ABORT: 'ends the run',
  'adr-ratification': { RATIFIED: 'marks the ADRs Accepted and goes on', REJECTED: 'sends the design back with your reason' },
  'scenario-review': { APPROVED: 'DELIVER makes the scenarios pass', REVISE: 'sends DISTILL back with your corrections' },
  'architecture-pass': { NEXT: 'designs the next pass', COMPLETE: 'ends the design with the passes done' },
  'architecture-blocked': { CONTINUE: 'goes on without the blocked stories' },
  'architecture-concurrent': { CONTINUE: 'publishes this design anyway' },
  'architecture-wait': { RESUME: 'reads the merged base again, once a design run merged a brief for the story', CONTINUE: 'delivers on a light design instead' },
  'light-design-review': { APPROVED: 'accepts its ADRs on the merge of the pull request and goes on to DISTILL', REVISE: 'sends the light design back with your corrections', DESIGN: 'pauses the delivery until a design run merges a brief for the story' },
  'architecture-refresh': { KEEP: 'delivers on the merged brief as it is', REDESIGN: 'pauses the delivery for a new design of the story' },
})

/** @param {string} kind @param {string} answer */
const effectOf = (kind, answer) => EFFECTS[kind]?.[answer] ?? EFFECTS[answer] ?? ''

/**
 * @param {RunQuestion} question @param {Place} on @param {string[]} [mentions] who is told a decision waits on them, `@login` or `@org/team`
 * @returns {string} the comment's Markdown
 */
export const questionComment = (question, on, mentions = []) => [
  questionMarker(question.branch, question.key), '', ...(mentions.length > 0 ? [`${mentions.join(' ')} a decision awaits your answer below.`, ''] : []),
  ...titleOf(question), '', INTRO[on], '',
  ...askedLines(question), '', ...replyLines(question), '', footer(question.key), '',
].join('\n')

/** @param {PostedQuestion} question */
const titleOf = ({ kind }) => [`### ${takesInstruction(kind) ? 'The run waits on your instruction' : 'A decision waits on you'}`]

/** The question as asked, then its answers and what each does. @param {PostedQuestion} question */
const askedLines = (question) => ['**The question**', '', ...quoted(question.text), '', ...answerTable(question)]

/** @param {string} text */
const quoted = (text) => String(text).split('\n').filter((line) => line.trim() !== '').map((line) => `> ${inert(line.trim())}`)

/** @param {PostedQuestion} question */
const answerTable = ({ kind, options }) => [
  '**Your answers**', '', '| Answer | Effect |', '| --- | --- |',
  ...[...(takesInstruction(kind) ? ['instruction'] : []), ...new Set(options)].map((answer) => `| ${answer === 'instruction' ? 'your instruction, in your own words' : code(answer)} | ${cell(effectOf(kind, answer))} |`),
]

/** The reply to copy, and how a refusal takes its reason. @param {PostedQuestion} question */
const replyLines = ({ kind, options, refusals = [] }) => [
  '**Reply in one comment:**', '```text', `/skraft-answer ${takesInstruction(kind) ? '<your instruction>' : options[0]}`, '```',
  ...refusals.map((refusal) => `\n${refusal} takes your corrections after it, on its line or the next ones: \`/skraft-answer ${refusal} <your corrections>\`.`),
]

/** @param {string} key */
const footer = (key) => `<sub>Key: ${code(key)}</sub>`

/**
 * The comment of a question once answered: the answer the run recorded and who gave it, then the
 * question as it was asked, folded, without the reply it asked for.
 * @param {RunQuestion} question @param {string} answer @param {string | null} author the forge login of who answered, when the journal holds it
 */
export const answeredComment = (question, answer, author) => [
  questionMarker(question.branch, question.key), '', '### Question answered', '',
  `**${author === null ? 'Recorded answer:' : `Recorded answer, from ${cell(author)}:`}** ${code(shortened(answer))}`, '',
  '<details>', '<summary>The question as it was asked</summary>', '', ...askedLines(question), '', '</details>', '', footer(question.key), '',
].join('\n')

/** @param {string} answer */
const shortened = (answer) => {
  const line = oneLine(answer)
  return line.length > ANSWER_LENGTH ? `${line.slice(0, ANSWER_LENGTH)}…` : line
}
