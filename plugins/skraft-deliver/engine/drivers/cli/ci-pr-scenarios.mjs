// The scenarios a pull request weakens (#662): the review's stage that calls no model compares each
// scenario of the .feature files the pull request changes or deletes, on its base (where it forks
// from origin/<base>), with the pull request's. A scenario removed, a Then removed or changed, a
// row of Examples removed or changed are listed for a person, who decides whether it was meant:
// they fail nothing. The outcome is printed as one JSON line, and its summary, in Markdown, is
// appended to the file the workflow names. A base or a file git cannot read fails the job.
// node ci-pr-scenarios.mjs --base <branch> [--summary <path>]
import { appendFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const OPTIONS = { base: { type: 'string' }, summary: { type: 'string' } }

/** The summary of the outcome printed; none for an outcome that is no comparison. @param {string | undefined} line */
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
  process.exitCode = await runStandalone(['ci-pr-scenarios', JSON.stringify({ base: values.base ?? '' })], services, console)
  if (values.summary) appendFileSync(values.summary, summaryOf(printed.at(-1)))
}

await main()
