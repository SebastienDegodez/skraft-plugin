// The conductor's survey (#662): for each card a person moved to Ready on a board of the
// repository, what the conductor launches (a design, a delivery, nothing yet), compared
// with where the card's design stands, and held past the guard rails the repository's variables
// set (a pause, the launches a day, the runs at once: each one empty for its default). In shadow,
// the default, nothing is launched; acting (--mode act), each workflow is started with gh. Nothing
// is moved or written otherwise. The
// outcome is printed as one JSON line, and its summary, in Markdown, is appended to the file the
// workflow names: what a person reads on the run's page. A board, a branch or a card that cannot
// be read fails the job, and the summary says why.
// node ci-conduct.mjs [--summary <path>] [--mode <shadow|act>] [--paused <true|false>] [--daily-launches <n>] [--running-runs <n>]
import { appendFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const OPTIONS = { 'summary': { type: 'string' }, 'mode': { type: 'string' }, 'paused': { type: 'string' }, 'daily-launches': { type: 'string' }, 'running-runs': { type: 'string' } }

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
  const rails = { mode: values.mode, paused: values.paused, dailyLaunches: values['daily-launches'], runningRuns: values['running-runs'] }
  process.exitCode = await runStandalone(['ci-conduct', JSON.stringify(rails)], services, console)
  if (values.summary) appendFileSync(values.summary, summaryOf(printed.at(-1)))
}

await main()
