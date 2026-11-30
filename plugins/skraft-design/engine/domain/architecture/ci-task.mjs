/**
 * What the host that conducts the agents is asked in CI (#662), in skraft-design's own words.
 * skraft-deliver holds its own file of the same shape: what the two plugins ask differs.
 */

/** What a launch by hand must name. */
export const SCOPE = 'a design is started with one issue or one epic, by its number'

/** What a reply has the host do. */
export const RESUME_TASK = 'Use the skraft-design skill to resume the active architecture run: call skraft_design_next.'

/** @param {unknown} value */
const named = (value) => value !== undefined && value !== null

/** @param {unknown} value */
const numbered = (value) => Number.isInteger(value) && Number(value) > 0

/**
 * What a launch by hand designs: one issue or one epic; null when it names neither, both, or
 * something that is no issue number.
 * @param {{ issue?: unknown, epic?: unknown }} request
 * @returns {{ number: number, slug: string, label: string, task: string } | null} `slug` names the run the launch opens
 */
export const started = ({ issue, epic }) => {
  const given = [['issue', issue], ['epic', epic]].filter(([, value]) => named(value))
  if (given.length !== 1 || !numbered(given[0][1])) return null
  const [[kind, number]] = given
  return { number: Number(number), slug: `${kind}-${number}`, label: `${kind} #${number}`, task: `Use the skraft-design skill to design the architecture of ${kind} #${number} with mode ci.` }
}

/**
 * What a design is told and allowed beyond what every run is: nothing. A design writes documents,
 * and deletes none outside the engine's own commits.
 * @returns {{ care: string, claude: string[], copilot: string[] }}
 */
export const allowances = () => ({ care: '', claude: [], copilot: [] })
