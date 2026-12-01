// The messages a merge keeps (#662): the review's stage that calls no model reads the pull request,
// its commits and its repository's merge settings with gh, and judges each message the merge would
// keep, by the ways the repository allows: `type(scope): subject`, and a feat or a fix that cites
// its issue. The outcome is printed as one JSON line, and its summary, in Markdown, is appended to
// the file the workflow names. A message that breaks the convention fails the job.
// node ci-pr-messages.mjs --pull-request <number> [--summary <path>]
import { appendFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'
import { numberOf } from './workflow-inputs.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const OPTIONS = { 'pull-request': { type: 'string' }, 'summary': { type: 'string' } }

/** The summary of the outcome printed; none for an outcome that is no check. @param {string | undefined} line */
const summaryOf = (line) => {
  const { summary } = JSON.parse(line ?? '{}')
  return typeof summary === 'string' ? summary : ''
}

const main = async () => {
  const { values } = parseArgs({ options: OPTIONS })
  const cwd = process.cwd()
  const services = { cwd, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const printed = []
  const console = { out: (line) => { printed.push(line); process.stdout.write(`${line}\n`) }, err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-pr-messages', JSON.stringify({ pullRequest: numberOf(values['pull-request']) })], services, console)
  if (values.summary) appendFileSync(values.summary, summaryOf(printed.at(-1)))
}

await main()
