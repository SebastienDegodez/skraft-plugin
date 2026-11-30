// The conductor's survey, in shadow (#662): for each card a person moved to Ready on a board of
// the repository, what the conductor would launch (a design, a delivery, nothing yet), compared
// with where the card's design stands. Nothing is launched, moved or written on the forge. The
// outcome is printed as one JSON line, and its summary, in Markdown, is appended to the file the
// workflow names: what a person reads on the run's page. A board, a branch or a card that cannot
// be read fails the job, and the summary says why.
// node ci-conduct.mjs [--summary <path>]
import { appendFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const OPTIONS = { summary: { type: 'string' } }

/** The summary of the outcome printed; none for an outcome that is no survey. @param {string | undefined} line */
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
  process.exitCode = await runStandalone(['ci-conduct', '{}'], services, console)
  if (values.summary) appendFileSync(values.summary, summaryOf(printed.at(-1)))
}

await main()
