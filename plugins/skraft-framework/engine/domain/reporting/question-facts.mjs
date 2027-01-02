import { cell, code, inert, oneLine } from './markdown-safety.mjs'

/**
 * What a question comment lays out of what its question is about, per story language: the facts
 * the engine journaled with it (the stories, the scenarios, the light design…), else nothing, and
 * the comment quotes the engine's question. A step's block reads as what blocks it and what it left.
 */

/** @param {string} text */
const line = (text) => inert(oneLine(String(text)))

/** A sentence, its own final stop dropped so that the one after the colon ends it. @param {string} text */
const clause = (text) => line(text).replace(/[.\s]+$/, '')

/** A table, its header first, every cell one inert line. @param {string[]} head @param {string[][]} rows */
const table = (head, rows) => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((row) => `| ${row.map((one) => cell(line(one))).join(' | ')} |`)]

/** A list under a bold heading; nothing when it lists nothing. @param {string} heading @param {string[]} items */
const listed = (heading, items) => (items.length === 0 ? [] : [`**${heading}**`, ...items.map((item) => `- ${line(item)}`), ''])

/** @param {{ issue: number, reason: string }} story @param {string} colon */
const storyLine = ({ issue, reason }, colon) => `- #${issue}${colon} ${line(reason)}`

/** @param {{ branch: string, contexts: string[] }} overlap */
const overlapLine = ({ branch, contexts }) => `- ${code(branch)}: ${contexts.map(code).join(', ')}`

/** The scenarios, the order DELIVER makes them pass in, and their red, one per component designed apart. @param {any} words @param {any} facts */
const scenarioLines = (words, { scenarios, features, groups, exemption, red, log, reds = [red], logs = log === null ? [] : [log] }) => [
  `**${words.scenarios(scenarios.length)}**`, '',
  ...table(['#', words.scenario, words.component, words.tags], scenarios.map(({ index, title, component, tags }) => [`S${index}`, title, component, tags.join(' ')])), '',
  ...(features.length === 0 ? [] : [words.writtenIn(features.map(code).join(', ')), '']),
  `**${words.order}**`, ...groups.map(({ index, scenarios: numbers }) => `${index}. ${numbers.map((/** @type {number} */ number) => `S${number}`).join(', ')}`), '',
  ...(exemption === null ? [] : [words.noSkeleton(line(exemption)), '']),
  ...reds.flatMap(({ sha, subject, files }) => [`**${words.red}** ${sha.slice(0, 7)} ${code(subject)} — ${files.map(code).join(', ')}`, '']),
  words.checkRed, ...(logs.length === 0 ? [words.noRun] : logs.map((each) => words.run(code(each)))),
]

/** The light design a person reads: its brief, each ADR's decision, what it assumed, what goes beyond. @param {any} words @param {any} facts */
const lightLines = (words, { brief, adrs, assumptions, reasons }) => [
  words.wrote(code(brief)), '',
  ...(adrs.length === 0 ? [] : [`**${words.adrs}**`, '', ...table([words.adr, words.decision], adrs.map(({ path, decision }) => [path, decision ?? words.noDecision])), '']),
  ...listed(words.assumedHeading, assumptions),
  ...listed(words.beyond, reasons),
]

const WORDS = Object.freeze({
  en: Object.freeze({
    blocks: (/** @type {string} */ step) => `What blocks ${step}`,
    left: (/** @type {string} */ from, /** @type {number} */ count) => `What ${from} left (${count})`,
    causes: {
      'agent-blocked': ({ agent }) => `${agent} cannot go on.`,
      breaker: ({ agent, attempt }) => `${agent} failed the same way on attempts ${attempt - 1} and ${attempt}.`,
      ceiling: ({ agent, attempt }) => `${agent} still failed after ${attempt} attempts.`,
      'loop-ceiling': ({ from, step }) => `${from} → ${step} ran as often as the workflow allows.`,
      'lens-inconclusive': () => 'A review lens could not conclude.',
    },
    refreshConflict: 'REFRESH could not take the base branch into this run\'s branch: Git stopped on a conflict and undid the merge. Merge the base branch into the branch yourself, then answer REFRESH again.',
    scenarios: (/** @type {number} */ count) => `The story's scenarios (${count})`, scenario: 'Scenario', component: 'Component', tags: 'Tags',
    writtenIn: (/** @type {string} */ files) => `Written in ${files}.`,
    order: 'The order DELIVER makes them pass in',
    noSkeleton: (/** @type {string} */ exemption) => `The story has no walking skeleton: ${exemption}`,
    red: 'Their red:',
    checkRed: 'skraft does not run them: check that each fails on its own assertion, a guard of the test plan in its own run.',
    run: (/** @type {string} */ log) => `The designer's traced run of them: ${log}.`,
    noRun: 'The designer traced no run of them: ask for it with REVISE.',
    wrote: (/** @type {string} */ brief) => `The light design wrote ${brief}.`,
    adrs: 'ADRs it wrote', adr: 'ADR', decision: 'Decision', noDecision: 'no decision line',
    assumedHeading: 'What it assumed where the story leaves a choice open',
    beyond: 'What goes beyond a light design (DESIGN is advised)',
    texts: {
      'contracts-location': () => ['Where do the contracts between the components live (OpenAPI, AsyncAPI, Arazzo)? AGENTS.md does not say it.', '', 'Your answer is kept in AGENTS.md, and no later run asks again.'],
      'architecture-wait': ({ issue, why }) => [`The delivery of #${issue} waits for a design: ${clause(why)}.`, '', `Run a design of #${issue} and merge its pull request, then answer RESUME.`],
      'architecture-refresh': ({ issue, brief, why }) => [brief === null ? `The issue of #${issue} changed since its brief was designed: ${clause(why)}.` : `The issue of #${issue} changed since its brief ${code(brief)} was designed.`],
      'architecture-blocked': ({ stories }) => ['The architect cannot design these stories:', ...stories.map((/** @type {any} */ story) => storyLine(story, ':')), '', 'Go on without them, or stop. Refine the stories left out, then design them in a later run.'],
      'architecture-concurrent': ({ overlaps }) => ['Other open design branches change bounded contexts this design changes:', ...overlaps.map(overlapLine), '', 'Publish this design beside them, or stop and design again once they are merged.'],
      'light-design-review': (facts) => lightLines(WORDS.en, facts),
      'scenario-review': (facts) => scenarioLines(WORDS.en, facts),
    },
  }),
  fr: Object.freeze({
    blocks: (/** @type {string} */ step) => `Ce qui bloque ${step}`,
    left: (/** @type {string} */ from, /** @type {number} */ count) => `Ce que ${from} a laissé (${count})`,
    causes: {
      'agent-blocked': ({ agent }) => `${agent} ne peut pas continuer.`,
      breaker: ({ agent, attempt }) => `${agent} a échoué de la même façon aux essais ${attempt - 1} et ${attempt}.`,
      ceiling: ({ agent, attempt }) => `${agent} échoue encore après ${attempt} essais.`,
      'loop-ceiling': ({ from, step }) => `${from} → ${step} a tourné autant que le workflow le permet.`,
      'lens-inconclusive': () => 'Une lentille de revue n’a pas pu conclure.',
    },
    refreshConflict: 'REFRESH n’a pas pu reprendre la branche de base dans la branche de ce run : Git s’est arrêté sur un conflit et a annulé la fusion. Fusionnez vous-même la branche de base dans la branche, puis répondez REFRESH à nouveau.',
    scenarios: (/** @type {number} */ count) => `Les scénarios de la story (${count})`, scenario: 'Scénario', component: 'Composant', tags: 'Étiquettes',
    writtenIn: (/** @type {string} */ files) => `Écrits dans ${files}.`,
    order: 'L’ordre dans lequel DELIVER les fait passer',
    noSkeleton: (/** @type {string} */ exemption) => `La story n’a pas de walking skeleton : ${exemption}`,
    red: 'Leur rouge :',
    checkRed: 'skraft ne les lance pas : vérifiez que chacun échoue sur sa propre assertion, une garde du plan de test dans son propre run.',
    run: (/** @type {string} */ log) => `Le run tracé du designer : ${log}.`,
    noRun: 'Le designer n’en a tracé aucun run : demandez-le avec REVISE.',
    wrote: (/** @type {string} */ brief) => `Le design léger a écrit ${brief}.`,
    adrs: 'ADR qu’il a écrits', adr: 'ADR', decision: 'Décision', noDecision: 'aucune ligne decision',
    assumedHeading: 'Ce qu’il a supposé là où la story laisse un choix ouvert',
    beyond: 'Ce qui dépasse un design léger (DESIGN est conseillé)',
    texts: {
      'contracts-location': () => ['Où vivent les contrats entre les composants (OpenAPI, AsyncAPI, Arazzo) ? AGENTS.md ne le dit pas.', '', 'Votre réponse est gardée dans AGENTS.md, et aucun run suivant ne repose la question.'],
      'architecture-wait': ({ issue, why }) => [`La livraison de #${issue} attend un design : ${clause(why)}.`, '', `Lancez un design de #${issue} et fusionnez sa pull request, puis répondez RESUME.`],
      'architecture-refresh': ({ issue, brief, why }) => [brief === null ? `L’issue #${issue} a changé depuis la conception de son brief : ${clause(why)}.` : `L’issue #${issue} a changé depuis la conception de son brief ${code(brief)}.`],
      'architecture-blocked': ({ stories }) => ['L’architecte ne peut pas concevoir ces stories :', ...stories.map((/** @type {any} */ story) => storyLine(story, ' :')), '', 'Continuez sans elles, ou arrêtez. Affinez les stories laissées de côté, puis concevez-les dans un run suivant.'],
      'architecture-concurrent': ({ overlaps }) => ['D’autres branches de design ouvertes changent des contextes bornés que ce design change :', ...overlaps.map(overlapLine), '', 'Publiez ce design à côté d’elles, ou arrêtez et concevez à nouveau une fois qu’elles sont fusionnées.'],
      'light-design-review': (facts) => lightLines(WORDS.fr, facts),
      'scenario-review': (facts) => scenarioLines(WORDS.fr, facts),
    },
  }),
})

/**
 * The lines that lay out what a question is about, in the story's language; null when the
 * question holds no facts its kind lays out, and the comment quotes its text.
 * @param {{ kind: string, facts?: any, block?: any }} question @param {import('./language.mjs').Language} language
 * @returns {string[] | null}
 */
export const factLines = ({ kind, facts, block }, language) => {
  const words = WORDS[language] ?? WORDS.en
  if (block) return blockLines(block, words)
  if (facts?.refreshConflict) return [words.refreshConflict]
  const texts = /** @type {Record<string, (facts: any) => string[]>} */ (words.texts)
  return facts && texts[kind] ? texts[kind](facts) : null
}

/** What blocks the step, then what the step that blocked left. @param {any} block @param {any} words */
const blockLines = (block, words) => [
  `**${words.blocks(code(block.step))}** — ${line((words.causes[block.code] ?? (() => ''))(block))}`,
  ...(block.failures.length === 0 ? [] : ['', `**${words.left(code(block.from), block.failures.length)}**`, ...block.failures.map((/** @type {string} */ failure) => `- ${line(failure)}`)]),
]
