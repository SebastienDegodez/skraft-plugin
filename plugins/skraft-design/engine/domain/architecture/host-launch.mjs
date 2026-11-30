import { PLUGIN } from './reply-route.mjs'

/**
 * How a CI job starts the host that conducts the agents (#662): the program, the npm package the
 * job installs it from, its arguments and the prompt, the same in every project, so that no
 * workflow file holds a prompt, a list of tools or a version. The prompt is one line and the
 * first argument after `-p`, on both hosts. The package is pinned to the version the arguments
 * were read on: a project follows a new one by taking a new version of the plugin.
 *
 * Neither list is measured by a CI run yet. Claude Code: each flag is in the help of 2.1.332,
 * where a tool that is not listed is refused, a print run asking nothing. Copilot CLI: the
 * arguments skwad's workflows run on 1.0.115, each flag in the help of 1.0.111; the plugin is
 * installed in the CLI's home beforehand, and its MCP server is allowed by the plugin's name.
 */

/** What a host is told in CI, whatever it is asked. */
const IN_CI = 'This is a CI run: never answer a question yourself. When the engine waits, report its result and stop. Run every agent in the foreground and wait for its final reply: never end your turn while an agent is still running.'

const CLAUDE_TOOLS = Object.freeze([`mcp__plugin_${PLUGIN}_${PLUGIN}`, 'Agent', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'Skill',
  'Bash(git status:*)', 'Bash(git diff:*)', 'Bash(git log:*)', 'Bash(mkdir -p:*)'])

const COPILOT_RULES = Object.freeze(['--no-ask-user', '--trust-folder', '--disable-builtin-mcps', `--allow-tool=${PLUGIN}`, '--allow-tool=write',
  '--allow-tool=shell(git status:*)', '--allow-tool=shell(git diff:*)', '--allow-tool=shell(git log:*)', '--allow-tool=shell(mkdir:*)'])

/** @typedef {{ prompt: string, plugin: string, more: { claude: string[], copilot: string[] } }} Launch */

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

/**
 * The one line the host is given: its task, where it works, what the plugin adds, and CI's rule.
 * @param {{ task: string, workspace: string, care: string }} asked
 */
export const promptOf = ({ task, workspace, care }) => [task, `The workspace is ${workspace}.`, care, IN_CI].filter((part) => part !== '').join(' ')

/**
 * The program a known host is started as, the npm package it is installed from, and its arguments.
 * @param {{ host: string } & Launch} launch
 * @returns {{ program: string, install: string, args: string[] }}
 */
export const hostLaunch = ({ host, ...launch }) => HOSTS[/** @type {keyof typeof HOSTS} */ (host)](launch)
