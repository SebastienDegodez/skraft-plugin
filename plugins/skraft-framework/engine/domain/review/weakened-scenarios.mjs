/**
 * The scenarios a pull request weakens (#662): the review's stage that calls no model compares
 * each scenario of the `.feature` files the pull request changes or deletes with the pull
 * request's. A scenario removed, a `Then` removed or changed, a row of `Examples` removed or
 * changed are shown to a person, who decides whether it was meant: what the pull request adds is
 * not. A scenario is known by its feature and its title, wherever its file goes. Only English
 * Gherkin is read: a file in another language is said, not compared.
 *
 * @typedef {{ feature: string, scenario: string, thens: string[], examples: string[] }} Scenario
 *   thens: the text of each `Then` step, with the `And` and `But` after it, its table rows and
 *   doc string; examples: each data row of its `Examples`, its cells between ` | `
 * @typedef {'scenario-removed' | 'then-removed' | 'example-removed'} Change
 * @typedef {{ file: string, scenario: string, change: Change, detail: string }} Finding
 */

const LANGUAGE = /^\s*#\s*language\s*:\s*([A-Za-z-]+)/m

/** Whether a `.feature` is written in English, the only language read. @param {string} text */
export const english = (text) => (LANGUAGE.exec(text)?.[1] ?? 'en') === 'en'

/**
 * @typedef {{ text: string }} Step
 * @typedef {{
 *   feature: string, scenarios: Array<Scenario & { steps: Step[] }>, current: (Scenario & { steps: Step[] }) | null,
 *   primary: string | null, step: Step | null, examples: 'header' | 'rows' | null, doc: string | null,
 * }} Reading
 */

/** @param {Reading} state @param {string} title */
const opened = (state, title) => {
  const current = { feature: state.feature, scenario: title, thens: [], examples: [], steps: [] }
  return { ...state, scenarios: [...state.scenarios, current], current, primary: null, step: null, examples: null }
}

/** @param {Reading} state @param {string} line */
const stepOf = (state, line) => {
  const [, keyword, text] = /** @type {RegExpExecArray} */ (STEP.exec(line))
  const primary = ['And', 'But', '*'].includes(keyword) ? state.primary : keyword
  const step = { text }
  if (state.current !== null && primary === 'Then') state.current.steps.push(step)
  return { ...state, primary, step }
}

/** A row of a table: a row of examples, or part of the step above it. @param {Reading} state @param {string} line */
const rowOf = (state, line) => {
  if (state.examples === 'header') return { ...state, examples: 'rows' }
  if (state.examples === 'rows') state.current?.examples.push(line.split('|').slice(1, -1).map((cell) => cell.trim()).join(' | '))
  else attached(state, line)
  return state
}

/** @param {Reading} state @param {string} line */
const attached = (state, line) => {
  if (state.step !== null) state.step.text = `${state.step.text} ${line}`
}

/** @param {Reading} state @param {string} line */
const docOpened = (state, line) => {
  attached(state, line)
  return { ...state, doc: line.slice(0, 3) }
}

const STEP = /^(Given|When|Then|And|But|\*)\s+(.*)$/
const READERS = Object.freeze([
  [/^Feature:\s*(.*)$/, (/** @type {Reading} */ state, /** @type {string} */ line) => ({ ...state, feature: line.slice('Feature:'.length).trim(), current: null, step: null })],
  [/^Background:/, (/** @type {Reading} */ state) => opened(state, 'Background')],
  [/^(?:Examples|Scenarios):/, (/** @type {Reading} */ state) => ({ ...state, examples: 'header', step: null })],
  [/^(?:Scenario Outline|Scenario Template|Scenario|Example):/, (/** @type {Reading} */ state, /** @type {string} */ line) => opened(state, line.slice(line.indexOf(':') + 1).trim())],
  [STEP, stepOf],
  [/^("""|```)/, docOpened],
  [/^\|/, rowOf],
])

/** @param {Reading} state @param {string} line */
const inDoc = (state, line) => {
  attached(state, line)
  return line.startsWith(/** @type {string} */ (state.doc)) ? { ...state, doc: null } : state
}

/** @param {Reading} state @param {string} raw */
const readLine = (state, raw) => {
  const line = raw.trim()
  if (state.doc !== null) return inDoc(state, line)
  const reader = READERS.find(([pattern]) => /** @type {RegExp} */ (pattern).test(line))
  return reader === undefined ? state : /** @type {any} */ (reader[1])(state, line)
}

/**
 * The scenarios of an English `.feature`, the background of a feature among them.
 * @param {string} text @returns {Scenario[]}
 */
export const scenariosOf = (text) => {
  /** @type {Reading} */
  const start = { feature: '', scenarios: [], current: null, primary: null, step: null, examples: null, doc: null }
  return text.split(/\r?\n/).reduce(readLine, start).scenarios.map(({ steps, ...scenario }) => ({ ...scenario, thens: steps.map(({ text }) => text) }))
}

/** @param {Scenario} scenario */
const keyOf = ({ feature, scenario }) => `${feature}\n${scenario}`

/** What the pull request holds of each scenario, by feature and title. @param {Scenario[]} scenarios */
const indexOf = (scenarios) => {
  const index = new Map()
  for (const scenario of scenarios) {
    const held = index.get(keyOf(scenario)) ?? { thens: new Set(), examples: new Set() }
    for (const then of scenario.thens) held.thens.add(then)
    for (const row of scenario.examples) held.examples.add(row)
    index.set(keyOf(scenario), held)
  }
  return index
}

/** @param {string} file @param {Scenario} scenario @param {{ thens: Set<string>, examples: Set<string> } | undefined} held @returns {Finding[]} */
const weakened = (file, scenario, held) => {
  const found = (/** @type {Change} */ change, /** @type {string} */ detail) => ({ file, scenario: scenario.scenario, change, detail })
  if (held === undefined) return [found('scenario-removed', '')]
  return [
    ...scenario.thens.filter((then) => !held.thens.has(then)).map((then) => found('then-removed', then)),
    ...scenario.examples.filter((row) => !held.examples.has(row)).map((row) => found('example-removed', row)),
  ]
}

/**
 * What the pull request removes or changes of the base's scenarios.
 * @param {Array<{ file: string, scenarios: Scenario[] }>} based the base's files the pull request changes or deletes
 * @param {Scenario[]} held every scenario of the pull request's files it adds or changes
 * @returns {Finding[]}
 */
export const findingsOf = (based, held) => {
  const index = indexOf(held)
  return based.flatMap(({ file, scenarios }) => scenarios.flatMap((scenario) => weakened(file, scenario, index.get(keyOf(scenario)))))
}

/** @param {string} text */
const cell = (text) => text.replaceAll('|', '\\|')

const SAID = Object.freeze({
  'scenario-removed': () => 'the scenario',
  'then-removed': (/** @type {string} */ detail) => `a \`Then\`: ${cell(detail)}`,
  'example-removed': (/** @type {string} */ detail) => `a row of \`Examples\`: ${cell(detail)}`,
})

/** @param {Finding} finding */
const rowOfFinding = ({ file, scenario, change, detail }) => `| \`${file}\` | ${cell(scenario)} | ${SAID[change](detail)} |`

/** @param {number} compared @param {number} files */
const nothingWeakened = (compared, files) => {
  if (files === 0) return 'The pull request changes no `.feature` file.'
  if (compared === 0) return 'No `.feature` file of the base was compared.'
  return `Nothing is weakened: every scenario, \`Then\` and row of \`Examples\` of the ${compared} \`.feature\` file${compared === 1 ? '' : 's'} changed or deleted is still there.`
}

/** @param {Finding[]} findings @param {number} compared @param {number} files */
const findingLines = (findings, compared, files) => (findings.length === 0
  ? [nothingWeakened(compared, files)]
  : ['| File | Scenario | What the pull request removes or changes |', '| --- | --- | --- |', ...findings.map(rowOfFinding)])

/**
 * What a person reads of a comparison, in Markdown.
 * @param {{ branch: string, commit: string }} base
 * @param {{ findings: Finding[], compared: number, files: number, notExamined: string[] }} told compared: the base's files compared
 */
export const summaryOf = (base, { findings, compared, files, notExamined }) => [
  '## skraft: the scenarios the pull request weakens',
  '',
  `Base: ${base.branch} at ${base.commit.slice(0, 7)}. Each scenario of a \`.feature\` file the pull request changes or deletes is compared with the pull request: a scenario removed, a \`Then\` removed or changed, a row of \`Examples\` removed or changed. A person decides whether it was meant: the job does not fail on it.`,
  '',
  ...(notExamined.length === 0 ? [] : [`Not compared, written in another language than English: ${notExamined.map((file) => `\`${file}\``).join(', ')}.`, '']),
  ...findingLines(findings, compared, files),
  '',
].join('\n')
