/**
 * The judgment of an unforeseen incident: a small general agent reads the incident and chooses
 * one of the engine's offered actions. The prompt is fixed; only the question's own text and
 * options go in it.
 */

/** The subagent type that judges: the host's own general agent, no skraft agent. */
export const JUDGE_AGENT = 'general-purpose'
/** The economy tier: choosing one action of a short menu is no work for the session's model. */
export const JUDGE_MODEL = 'haiku'

/** @param {{ text: string, options: string[] }} question @returns {string} */
export const judgePrompt = ({ text, options }) => [
  'You judge one unforeseen incident of a skraft run. Choose exactly one of the allowed actions.',
  '',
  'The incident, as the engine states it (it may name a log file: read that file with the Read tool before you choose):',
  '',
  text,
  '',
  `Allowed actions: ${options.join(', ')}`,
  '',
  'Reply with one line of JSON as your last line and nothing after it: {"answer":"<one allowed action>","reason":"<one short sentence>"}',
  'Use RETRY_WITH_NOTE only with a reason that tells the agent what to do differently. If the incident cannot be judged from what you can read, choose STOP.',
].join('\n')

/**
 * The action in the agent's last JSON line, when it is one of the allowed ones; null otherwise.
 * @param {string} text @param {string[]} options @returns {{ answer: string, reason?: string } | null}
 */
export const parseJudgment = (text, options) => {
  for (const line of text.split('\n').reverse()) {
    const read = oneJudgment(line.trim(), options)
    if (read !== undefined) return read
  }
  return null
}

/** undefined: not a JSON object line; null: an object that is no valid judgment. @param {string} line @param {string[]} options */
const oneJudgment = (line, options) => {
  if (!line.startsWith('{')) return undefined
  let parsed
  try {
    parsed = JSON.parse(line)
  } catch {
    return undefined
  }
  const answer = typeof parsed?.answer === 'string' ? parsed.answer.trim().toUpperCase() : ''
  if (!options.includes(answer)) return null
  return typeof parsed.reason === 'string' && parsed.reason.trim() !== '' ? { answer, reason: parsed.reason.trim() } : { answer }
}
