// Where the design of an issue stands (#662), for a conductor to read before it starts a design or
// a delivery: delivered, in-progress, designed, stale or absent, as one JSON line with what was
// examined. An issue with stories below it answers for its open stories. Nothing is written,
// launched or moved. What cannot be read fails the job.
// node ci-design-state.mjs --issue <number>
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'
import { numberOf } from './workflow-inputs.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const OPTIONS = { issue: { type: 'string' } }

const main = async () => {
  const { values } = parseArgs({ options: OPTIONS })
  const cwd = process.cwd()
  const services = { cwd, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const console = { out: (line) => process.stdout.write(`${line}\n`), err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-design-state', JSON.stringify({ issue: numberOf(values.issue) })], services, console)
}

await main()
