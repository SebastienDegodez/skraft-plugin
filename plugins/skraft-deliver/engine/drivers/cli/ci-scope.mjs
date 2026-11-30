// The CI workflow's first step (#662): what the event that woke it asks of this plugin, decided
// before anything is installed. A launch by hand starts a run; a `/skraft-answer` comment resumes
// the run it answers, when its author has write access and the run is this plugin's; anything
// else runs nothing and fails no job. The outcome is printed, and its `run`, `kind` and `branch`
// are appended to the file the workflow names, for its next jobs. No model reads the comment.
// node ci-scope.mjs --event <name> [--author <login> --number <n> --comment-file <path> --pull-request] [--output <path>]
import { appendFileSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))
const OPTIONS = { event: { type: 'string' }, author: { type: 'string' }, number: { type: 'string' }, 'comment-file': { type: 'string' }, 'pull-request': { type: 'boolean' }, output: { type: 'string' } }

/** The event as the engine scopes it. @param {Record<string, any>} values */
const requestOf = (values) => ({
  event: values.event ?? '',
  author: values.author ?? '',
  number: Number(values.number),
  pullRequest: values['pull-request'] === true,
  body: values['comment-file'] ? readFileSync(values['comment-file'], 'utf8') : '',
})

/** What the next jobs read; an outcome that is no scope runs nothing. @param {string | undefined} line the outcome printed */
const outputsOf = (line) => {
  const { run, kind, branch } = JSON.parse(line ?? '{}')
  return `run=${run === true}\nkind=${kind ?? ''}\nbranch=${branch ?? ''}\n`
}

const main = async () => {
  const { values } = parseArgs({ options: OPTIONS })
  const cwd = process.cwd()
  const services = { cwd, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const printed = []
  const console = { out: (line) => { printed.push(line); process.stdout.write(`${line}\n`) }, err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-scope', JSON.stringify(requestOf(values))], services, console)
  if (values.output) appendFileSync(values.output, outputsOf(printed.at(-1)))
}

await main()
