/**
 * How a CI job starts the host that conducts the agents: the program, the npm package the job
 * installs it from, its arguments and the prompt, the same in every project, so that no workflow
 * file holds a prompt, a list of tools or a version. The prompt is one line and the first
 * argument after `-p`, on both hosts. The package is pinned to the version the arguments were
 * read on: a project follows a new one by taking a new version of the plugin.
 *
 * Not measured by a CI run of this plugin yet. Claude Code: each flag is in the help of 2.1.332,
 * where a tool that is not listed is refused, a print run asking nothing. Copilot CLI: the
 * arguments skwad's workflows run on 1.0.115, each flag in the help of 1.0.111; the plugin is
 * installed in the CLI's home beforehand, and its MCP server `skraft` is allowed by its name.
 */

/** What a host is told in CI, whatever it is asked. */
const IN_CI = 'This is a CI run: never answer a question yourself. When the engine waits, report its result and stop. Run every agent in the foreground and wait for its final reply: never end your turn while an agent is still running.'

/** Claude Code names a plugin's MCP tools after the manifest's name and the server's (skraft, skraft), as measured on 2.1.319 and 2.1.325. */
const CLAUDE_TOOLS = Object.freeze(['mcp__plugin_skraft_skraft', 'Agent', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill',
  'Bash(git status:*)', 'Bash(git diff:*)', 'Bash(git log:*)', 'Bash(mkdir -p:*)'])

const COPILOT_RULES = Object.freeze(['--no-ask-user', '--trust-folder', '--disable-builtin-mcps', '--allow-tool=skraft', '--allow-tool=write',
  '--allow-tool=shell(git status:*)', '--allow-tool=shell(git diff:*)', '--allow-tool=shell(git log:*)', '--allow-tool=shell(mkdir:*)'])

/** What a delivery is told beyond every run: it deletes a tracked file with git rm, which only a resumed delivery is allowed. */
const DELIVERY_CARE = 'Keep every change on the delivery\'s branch: check it with git branch --show-current before you change a file. Delete a tracked file with git rm only, never with rm.'

/** @typedef {{ care: string, claude: string[], copilot: string[] }} Allowances */

/**
 * What a run is told and allowed beyond what every run is: a design writes documents and deletes
 * none; a delivery may delete tracked files once resumed, with git rm only.
 * @param {{ workflow: import('./ci-routes.mjs').CiWorkflow, kind: 'start' | 'resume', plugin: string }} request @returns {Allowances}
 */
export const allowances = ({ workflow, kind, plugin }) => {
  if (workflow === 'design') return { care: '', claude: [], copilot: [] }
  const deletes = kind === 'resume'
  return { care: DELIVERY_CARE, claude: deletes ? ['Bash(git rm:*)'] : [], copilot: ['--add-dir', plugin, '--deny-tool=shell(rm:*)', ...(deletes ? ['--allow-tool=shell(git rm:*)'] : [])] }
}

/** @typedef {{ prompt: string, plugin: string, more: Allowances }} Launch */

/** @param {Launch} launch */
const claude = ({ prompt, plugin, more }) => ({
  program: 'claude',
  install: '@anthropic-ai/claude-code@2.1.332',
  args: ['-p', prompt, '--plugin-dir', plugin, '--permission-mode', 'acceptEdits', '--allowedTools', [...CLAUDE_TOOLS, ...more.claude].join(',')],
})

/** @param {Launch} launch */
const copilot = ({ prompt, more }) => ({ program: 'copilot', install: '@github/copilot@1.0.115', args: ['-p', prompt, ...COPILOT_RULES, ...more.copilot] })

/** The hosts skraft launches in CI: the name a project gives chooses among them, and never a program. */
const HOSTS = Object.freeze({ claude, copilot })

/** Whether skraft launches that host. @param {unknown} host */
export const isHost = (host) => typeof host === 'string' && Object.hasOwn(HOSTS, host)

/** The one line the host is given: its task, where it works, what the run adds, and CI's rule. @param {{ task: string, workspace: string, care: string }} asked */
export const promptOf = ({ task, workspace, care }) => [task, `The workspace is ${workspace}.`, care, IN_CI].filter((part) => part !== '').join(' ')

/** @param {{ host: string } & Launch} launch @returns {{ program: string, install: string, args: string[] }} */
export const hostLaunch = ({ host, ...launch }) => HOSTS[/** @type {keyof typeof HOSTS} */ (host)](launch)

/** What a launch by hand asks the host. @param {import('./ci-routes.mjs').CiWorkflow} workflow @param {{ epic: boolean, number: number }} scope */
export const startTask = (workflow, { epic, number }) => (workflow === 'design'
  ? `Use the skraft-design skill to design ${epic ? 'epic' : 'issue'} #${number} with mode ci.`
  : `Use the skraft-deliver skill to deliver issue #${number} with mode ci.`)

/** What a reply asks the host. @param {import('./ci-routes.mjs').CiWorkflow} workflow */
export const resumeTask = (workflow) => (workflow === 'design'
  ? 'Use the skraft-design skill to resume the active design run: call skraft_next.'
  : 'Use the skraft-deliver skill to resume the active delivery: call skraft_next.')
