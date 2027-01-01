import { cell, code, inert, oneLine } from './markdown-safety.mjs'
import { takesInstruction } from '../decisions/questions.mjs'
import { factLines } from './question-facts.mjs'

/**
 * The comment a CI run posts for each question it waits on: on its issue before it has committed
 * anything (a forge opens no pull request without a commit), then on its draft pull request. One
 * comment per question, its marker naming the question's key, so that a new question never
 * rewrites an earlier one; the engine rewrites one only to say it was answered. Each reads as a
 * person reads it: a title, the question, the answers and what each does, then the reply to copy.
 *
 * @typedef {{ key: string, kind: import('../decisions/questions.mjs').QuestionKind, text: string, options: readonly string[], refusals?: readonly string[], facts?: object, block?: object }} PostedQuestion
 *   facts, block: what the question is about, laid out instead of its text when the journal holds them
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

/**
 * The words of a question comment, per story language. The engine's question is quoted as it
 * wrote it.
 * @typedef {import('./language.mjs').Language} Language
 */
const WORDS = Object.freeze({
  en: Object.freeze({
    language: 'en',
    decision: 'A decision waits on you', instruction: 'The run waits on your instruction', answered: 'Question answered',
    intro: { issue: 'skraft waits on a person before it commits anything; answer in one comment on this issue.', 'pull-request': 'skraft waits on a person; answer in one comment on this pull request.' },
    questions: (/** @type {number} */ count) => `The architect's questions (${count})`, option: 'Option', choice: 'Choice', consequence: 'Consequence', assumed: 'assumed meanwhile',
    replyAll: 'Reply in one comment, one line per question:', optionOrWords: '<option or your words>', ownWords: 'Your own words answer too, such as `Q1: B everywhere`.',
    question: 'The question', answers: 'Your answers', answer: 'Answer', effect: 'Effect', reply: 'Reply in one comment:',
    yourInstruction: 'your instruction, in your own words', instructionExample: '<your instruction>', askedAsIs: 'The question as it was asked',
    recorded: 'Recorded answer:', recordedFrom: (/** @type {string} */ author) => `Recorded answer, from ${author}:`, key: (/** @type {string} */ key) => `Key: ${key}`,
    notify: (/** @type {string} */ mentions) => `${mentions} a decision awaits your answer below.`,
    refusal: (/** @type {string} */ refusal) => `${refusal} takes your corrections after it, on its line or the next ones: \`/skraft-answer ${refusal} <your corrections>\`.`,
    effects: {
      instruction: 'runs the step again, with what it left and your words',
      REFRESH: 'takes the base branch as it is now and designs again from its first step, in this run',
      STOP: 'ends the run', RETRY: 'tries the step again, once the machine is fixed', ABORT: 'ends the run',
      'adr-ratification': { RATIFIED: 'marks the ADRs Accepted and goes on', REJECTED: 'sends the design back with your reason' },
      'scenario-review': { APPROVED: 'DELIVER makes the scenarios pass', REVISE: 'sends DISTILL back with your corrections' },
      'contracts-location': { BESIDE: 'keeps the contracts in docs/contracts/, beside docs/architecture/', instruction: 'the folder you name keeps them, such as ../shop-contracts' },
      'architecture-pass': { NEXT: 'designs the next pass', COMPLETE: 'ends the design with the passes done' },
      'architecture-blocked': { CONTINUE: 'goes on without the blocked stories' },
      'architecture-concurrent': { CONTINUE: 'publishes this design anyway' },
      'architecture-wait': { RESUME: 'reads the merged base again, once a design run merged a brief for the story', CONTINUE: 'delivers on a light design instead' },
      'light-design-review': { APPROVED: 'accepts its ADRs on the merge of the pull request and goes on to DISTILL', REVISE: 'sends the light design back with your corrections', DESIGN: 'pauses the delivery until a design run merges a brief for the story' },
      'architecture-refresh': { KEEP: 'delivers on the merged brief as it is', REDESIGN: 'pauses the delivery for a new design of the story' },
    },
  }),
  fr: Object.freeze({
    language: 'fr',
    decision: 'Une décision vous attend', instruction: 'Le run attend votre instruction', answered: 'Question répondue',
    intro: { issue: 'skraft attend une personne avant de committer quoi que ce soit ; répondez en un seul commentaire sur cette issue.', 'pull-request': 'skraft attend une personne ; répondez en un seul commentaire sur cette pull request.' },
    questions: (/** @type {number} */ count) => `Les questions de l’architecte (${count})`, option: 'Option', choice: 'Choix', consequence: 'Conséquence', assumed: 'supposée en attendant',
    replyAll: 'Répondez en un seul commentaire, une ligne par question :', optionOrWords: '<option ou vos mots>', ownWords: 'Vos propres mots répondent aussi, par exemple `Q1: B partout`.',
    question: 'La question', answers: 'Vos réponses', answer: 'Réponse', effect: 'Effet', reply: 'Répondez en un seul commentaire :',
    yourInstruction: 'votre instruction, avec vos mots', instructionExample: '<votre instruction>', askedAsIs: 'La question telle qu’elle a été posée',
    recorded: 'Réponse enregistrée :', recordedFrom: (/** @type {string} */ author) => `Réponse enregistrée, de ${author} :`, key: (/** @type {string} */ key) => `Clé : ${key}`,
    notify: (/** @type {string} */ mentions) => `${mentions} une décision attend votre réponse ci-dessous.`,
    refusal: (/** @type {string} */ refusal) => `${refusal} prend vos corrections après lui, sur sa ligne ou les suivantes : \`/skraft-answer ${refusal} <vos corrections>\`.`,
    effects: {
      instruction: 'relance l’étape, avec ce qu’elle a laissé et vos mots',
      REFRESH: 'reprend la branche de base telle qu’elle est et refait le design depuis sa première étape, dans ce run',
      STOP: 'arrête le run', RETRY: 'relance l’étape, une fois la machine réparée', ABORT: 'arrête le run',
      'adr-ratification': { RATIFIED: 'passe les ADR à Accepted et continue', REJECTED: 'renvoie le design avec votre raison' },
      'scenario-review': { APPROVED: 'DELIVER fait passer les scénarios', REVISE: 'renvoie DISTILL avec vos corrections' },
      'contracts-location': { BESIDE: 'range les contrats dans docs/contracts/, à côté de docs/architecture/', instruction: 'le dossier que vous nommez les contient, par exemple ../shop-contracts' },
      'architecture-pass': { NEXT: 'conçoit la passe suivante', COMPLETE: 'termine le design avec les passes faites' },
      'architecture-blocked': { CONTINUE: 'continue sans les stories bloquées' },
      'architecture-concurrent': { CONTINUE: 'publie ce design quand même' },
      'architecture-wait': { RESUME: 'relit la base fusionnée, une fois qu’un run de design a fusionné un brief pour la story', CONTINUE: 'livre plutôt sur un design léger' },
      'light-design-review': { APPROVED: 'accepte ses ADR à la fusion de la pull request et passe à DISTILL', REVISE: 'renvoie le design léger avec vos corrections', DESIGN: 'met la livraison en pause jusqu’à ce qu’un run de design fusionne un brief pour la story' },
      'architecture-refresh': { KEEP: 'livre sur le brief fusionné tel qu’il est', REDESIGN: 'met la livraison en pause pour un nouveau design de la story' },
    },
  }),
})

/** @param {Language} language */
const wordsOf = (language) => WORDS[language] ?? WORDS.en

/** @param {any} words @param {string} kind @param {string} answer */
const effectOf = (words, kind, answer) => words.effects[kind]?.[answer] ?? words.effects[answer] ?? ''

/**
 * @param {RunQuestion} question @param {Place} on @param {{ mentions?: string[], language?: Language }} [told]
 *   mentions: who is told a decision waits on them, `@login` or `@org/team`; language: the story's
 * @returns {string} the comment's Markdown
 */
export const questionComment = (question, on, { mentions = [], language = 'en' } = {}) => {
  const words = wordsOf(language)
  return [
    questionMarker(question.branch, question.key), '', ...(mentions.length > 0 ? [words.notify(mentions.join(' ')), ''] : []),
    ...bodyOf(question, words, on), '', footer(question.key, words), '',
  ].join('\n')
}

/** The title, what is asked and the reply to copy, by what the question holds. @param {any} question @param {any} words @param {Place} on */
const bodyOf = (question, words, on) => (Array.isArray(question.questions)
  ? [`### ${words.questions(question.questions.length)}`, '', words.intro[on], '', ...question.questions.flatMap((asked) => openQuestion(asked, words)), ...questionsReply(question.questions, words)]
  : [`### ${takesInstruction(question.kind) ? words.instruction : words.decision}`, '', words.intro[on], '', ...askedLines(question, words), '', ...replyLines(question, words)])

/** One of the architect's questions: its story and criterion, then its options, the assumed one marked. @param {any} asked @param {any} words */
const openQuestion = (asked, words) => [
  `#### ${cell(asked.id)} · #${asked.issue} · ${cell(asked.criterion)}`, '', inert(oneLine(asked.question)), '',
  `| ${words.option} | ${words.choice} | ${words.consequence} |`, '| --- | --- | --- |',
  ...asked.options.map((/** @type {any} */ option) => `| ${code(option.id)}${option.id === asked.assumption ? ` *(${words.assumed})*` : ''} | ${cell(option.label)} | ${cell(option.consequence)} |`), '',
]

/** One reply for all the questions. @param {any[]} questions @param {any} words */
const questionsReply = (questions, words) => [`**${words.replyAll}**`, '```text', '/skraft-answer', ...questions.map(({ id }) => `${id}: ${words.optionOrWords}`), '```', '', words.ownWords]

/** The question as asked, what it is about laid out when the journal holds it, then its answers and what each does. @param {PostedQuestion} question @param {any} words */
const askedLines = (question, words) => [`**${words.question}**`, '', ...(factLines(question, words.language) ?? quoted(question.text)), '', ...answerTable(question, words)]

/** @param {string} text */
const quoted = (text) => String(text).split('\n').filter((line) => line.trim() !== '').map((line) => `> ${inert(line.trim())}`)

/** @param {PostedQuestion} question @param {any} words */
const answerTable = ({ kind, options }, words) => [
  `**${words.answers}**`, '', `| ${words.answer} | ${words.effect} |`, '| --- | --- |',
  ...[...(takesInstruction(kind) ? ['instruction'] : []), ...new Set(options)].map((answer) => `| ${answer === 'instruction' ? words.yourInstruction : code(answer)} | ${cell(effectOf(words, kind, answer))} |`),
]

/** The reply to copy, and how a refusal takes its reason. @param {PostedQuestion} question @param {any} words */
const replyLines = (question, words) => [
  `**${words.reply}**`, '```text', `/skraft-answer ${exampleOf(question, words)}`, '```',
  ...(question.refusals ?? []).map((refusal) => `\n${words.refusal(refusal)}`),
]

/**
 * The answer the reply to copy gives: REFRESH again once Git stopped on a conflict, which the
 * person merges by hand; the place skraft proposes for the contracts; an instruction where the
 * question takes one; else its first option.
 * @param {PostedQuestion} question @param {any} words
 */
const exampleOf = ({ kind, options, facts }, words) => {
  if (facts?.refreshConflict) return 'REFRESH'
  return takesInstruction(kind) && kind !== 'contracts-location' ? words.instructionExample : options[0]
}

/** @param {string} key @param {any} words */
const footer = (key, words) => `<sub>${words.key(code(key))}</sub>`

/**
 * The comment of a question once answered: the answer the run recorded and who gave it, then the
 * question as it was asked, folded, without the reply it asked for.
 * @param {RunQuestion} question @param {string} answer @param {string | null} author the forge login of who answered, when the journal holds it
 * @param {Language} [language]
 */
export const answeredComment = (question, answer, author, language = 'en') => {
  const words = wordsOf(language)
  return [
    questionMarker(question.branch, question.key), '', `### ${words.answered}`, '',
    `**${author === null ? words.recorded : words.recordedFrom(cell(author))}** ${code(shortened(answer))}`, '',
    '<details>', `<summary>${words.askedAsIs}</summary>`, '', ...askedLines(question, words), '', '</details>', '', footer(question.key, words), '',
  ].join('\n')
}

/** @param {string} answer */
const shortened = (answer) => {
  const line = oneLine(answer)
  return line.length > ANSWER_LENGTH ? `${line.slice(0, ANSWER_LENGTH)}…` : line
}
