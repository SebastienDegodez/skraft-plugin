// The CI workflow's step before it starts the host (#662): the program that conducts the agents,
// its arguments and its prompt, to start a run or to resume the one a reply answers. Nothing is
// started here: the outcome is printed, and the launch is written to the file the workflow
// names, the program on the first line and one argument on each line after it, which the
// workflow reads and runs as it is (bash: `mapfile -t launch < file; "${launch[@]}"`). A launch
// that is refused writes no file and fails the job: a host skraft does not launch, a start
// while the remote holds a branch of a run of the same issue, a resume where no run is restored.
// node ci-run.mjs --kind <start|resume> --host <claude|copilot> [--issue <n>] [--epic <n>] --launch-file <path>
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))
const OPTIONS = { kind: { type: 'string' }, host: { type: 'string' }, issue: { type: 'string' }, epic: { type: 'string' }, 'launch-file': { type: 'string' } }

/** An issue number as a workflow input gives it: absent when left empty; 0, which no issue has, when it is not written as one. @param {string | undefined} text */
const numberOf = (text) => {
  if (text === undefined || text === '') return undefined
  return /^[1-9][0-9]*$/.test(text) ? Number(text) : 0
}

/** The launch as the engine decides it. @param {Record<string, any>} values @param {string} cwd */
const requestOf = (values, cwd) => ({ kind: values.kind ?? '', host: values.host ?? '', issue: numberOf(values.issue), epic: numberOf(values.epic), workspace: cwd, plugin: pluginRoot })

/** The launch as the workflow reads it, null when nothing is launched. @param {string | undefined} line the outcome printed */
const launchOf = (line) => {
  const { ok, program, args } = JSON.parse(line ?? '{}')
  return ok === true ? `${[program, ...args].join('\n')}\n` : null
}

const main = async () => {
  const { values } = parseArgs({ options: OPTIONS })
  const cwd = process.cwd()
  const services = { cwd, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const printed = []
  const console = { out: (line) => { printed.push(line); process.stdout.write(`${line}\n`) }, err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-run', JSON.stringify(requestOf(values, cwd))], services, console)
  const launch = launchOf(printed.at(-1))
  if (values['launch-file'] && launch !== null) writeFileSync(values['launch-file'], launch)
}

await main()
