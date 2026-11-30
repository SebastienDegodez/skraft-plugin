// The CI workflow's step that brings back the run a reply resumes (#662), once the run's branch
// is checked out: the tracking folder a former job kept (ci-keep.mjs) at the newest commit of
// that branch that has one, unpacked where the engine reads it. Nothing kept there, an expired
// run, a rewritten branch: the job fails, saying which.
// node ci-restore.mjs --branch <branch>
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const main = async () => {
  const { values } = parseArgs({ options: { branch: { type: 'string' } } })
  const cwd = process.cwd()
  const services = { cwd, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const console = { out: (line) => process.stdout.write(`${line}\n`), err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-restore', JSON.stringify({ branch: values.branch ?? '' })], services, console)
}

await main()
