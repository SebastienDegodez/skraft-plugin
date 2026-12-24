// What a lens or the refuter writes as its YAML answer, from a plain object: lens, verdict and
// findings, or verdict and reason. Words stay plain; every other text is double-quoted.

/** @param {unknown} value */
const scalar = (value) => (typeof value === 'string' && /^[\w.-]+$/.test(value) ? value : JSON.stringify(value))

/** @param {string} key @param {object[]} items */
const listLines = (key, items) => (items.length === 0
  ? [`${key}: []`]
  : [`${key}:`, ...items.flatMap((item) => Object.entries(item).flatMap(([field, value], index) => fieldLines(`${index === 0 ? '  - ' : '    '}${field}:`, value)))])

/** A field of an item: a value on its line, or a list of values, one `- <value>` line each under it. @param {string} head @param {unknown} value */
const fieldLines = (head, value) => (Array.isArray(value) ? [head, ...value.map((one) => `      - ${scalar(one)}`)] : [`${head} ${scalar(value)}`])

/** @param {Record<string, unknown>} document */
export const answerYaml = (document) => Object.entries(document)
  .flatMap(([key, value]) => (Array.isArray(value) ? listLines(key, value) : [`${key}: ${scalar(value)}`]))
  .join('\n')

/**
 * A lens's finding with the context every finding carries, unless given: why its severity, its
 * drift, where it holds (its location).
 * @param {Record<string, any>} given
 */
export const withContext = (given) => ({ severityReason: `${given.severity} by the criterion`, drift: 'structural', occurrences: given.location || 'nowhere:0', ...given })

/** The findings a refuter dispatch checks, as its label cites them: `consistency F1`, … @param {{ label: string }} dispatch */
export const citedBy = ({ label }) => label.split(' · ').find((part) => part.startsWith('refute ')).slice('refute '.length).split(', ')

/** One verdict of the refuter on one finding, as answerYaml writes it. */
const VERDICT = /^verdict: (\w+)\nreason: (.*)$/

/** @param {unknown} answer */
const isVerdict = (answer) => typeof answer === 'string' && VERDICT.test(answer)

/** @param {string} answer one verdict @returns {{ verdict: string, reason: string }} */
const verdictOf = (answer) => {
  const [, verdict, reason] = /** @type {RegExpExecArray} */ (VERDICT.exec(answer))
  return { verdict, reason: reason.startsWith('"') ? JSON.parse(reason) : reason }
}

/**
 * What a scripted refuter answers a check. On one finding, the next answer of the queue as it is. On
 * several, one check each from the next verdicts of the queue, in the order the check cites them;
 * an answer that is not one verdict (checks already written, a failure, an object) is given whole.
 * What the queue does not script is answered by `unscripted`, one verdict.
 * @param {Array<string | object>} queue @param {string[]} cited each finding as `<lens> <id>` @param {string} unscripted
 */
export const refuterAnswer = (queue, cited, unscripted) => {
  if (cited.length === 1 || !isVerdict(queue[0] ?? unscripted)) return queue.shift() ?? unscripted
  return answerYaml({ checks: cited.map((finding) => ({ finding, ...verdictOf(/** @type {string} */ (isVerdict(queue[0]) ? queue.shift() : unscripted)) })) })
}
