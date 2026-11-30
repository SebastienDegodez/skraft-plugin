/**
 * What the host that conducts the agents is asked in CI (#662), in skraft-deliver's own words.
 * skraft-design holds its own file of the same shape: what the two plugins ask differs.
 */

/** What a launch by hand must name. */
export const SCOPE = 'a delivery is started with one story issue, by its number'

/** What a reply has the host do. */
export const RESUME_TASK = 'Use the skraft-deliver skill to resume the active delivery: call skraft_deliver_next.'

/** @param {unknown} value */
const named = (value) => value !== undefined && value !== null

/** @param {unknown} value */
const numbered = (value) => Number.isInteger(value) && Number(value) > 0

/**
 * What a launch by hand delivers: one story; null when it names an epic, or no issue number.
 * @param {{ issue?: unknown, epic?: unknown }} request
 * @returns {{ number: number, slug: string, label: string, task: string } | null} `slug` names the run the launch opens
 */
export const started = ({ issue, epic }) => {
  if (named(epic) || !numbered(issue)) return null
  return { number: Number(issue), slug: `issue-${issue}`, label: `issue #${issue}`, task: `Use the skraft-deliver skill to deliver issue #${issue} with mode ci.` }
}

/** What a delivery is told, whatever the host: it changes the project's files, on its own branch only. */
const CARE = 'Keep every change on the delivery\'s branch: check it with git branch --show-current before you change a file. Delete a tracked file with git rm only, never with rm.'

/**
 * What a delivery is told and allowed beyond what every run is. A tracked file is deleted with
 * `git rm`, allowed only once the job works on the delivery's branch, which a resumed run does
 * from its first step; a start begins on the default branch. Copilot reads the plugin's folder,
 * where the skills' scripts are. Read in skwad's workflows (Copilot CLI 1.0.115), which deliver
 * with these rules; the Claude Code rule is their twin, not measured by a run yet.
 * @param {{ kind: string, plugin: string }} launch
 * @returns {{ care: string, claude: string[], copilot: string[] }}
 */
export const allowances = ({ kind, plugin }) => {
  const deletes = kind === 'resume'
  return {
    care: CARE,
    claude: deletes ? ['Bash(git rm:*)'] : [],
    copilot: ['--add-dir', plugin, '--deny-tool=shell(rm:*)', ...(deletes ? ['--allow-tool=shell(git rm:*)'] : [])],
  }
}
