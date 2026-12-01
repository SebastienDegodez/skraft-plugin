// The tests of a pull request, shown red on its base and green on it (#662): the review's stage
// that calls no model. For each component of skraft-config.json, its test command runs on the
// pull request, then on the base (where the pull request forks from origin/<base>) with the files
// the pull request adds or changes under its tests folders. They should pass here and fail
// there; only the command's exit code is read. The commands' output goes to stderr as it comes,
// the outcome to stdout as one JSON line, and its summary, in Markdown, is appended to the file
// the workflow names. The job fails when tests pass on the base too, fail here, or do not run.
// node ci-pr-tests.mjs --base <branch> [--summary <path>]
import { appendFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const OPTIONS = { base: { type: 'string' }, summary: { type: 'string' } }

/** The summary of the outcome printed; none for an outcome that is no check. @param {string | undefined} line */
const summaryOf = (line) => {
  const { summary } = JSON.parse(line ?? '{}')
  return typeof summary === 'string' ? summary : ''
}

const main = async () => {
  const { values } = parseArgs({ options: OPTIONS })
  const cwd = process.cwd()
  const testLog = { write: (text) => process.stderr.write(text) }
  const services = { cwd, testLog, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const printed = []
  const console = { out: (line) => { printed.push(line); process.stdout.write(`${line}\n`) }, err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-pr-tests', JSON.stringify({ base: values.base ?? '' })], services, console)
  if (values.summary) appendFileSync(values.summary, summaryOf(printed.at(-1)))
}

await main()
