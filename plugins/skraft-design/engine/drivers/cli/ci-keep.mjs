// The CI workflow's last step before it uploads the run (#662): the run's branch is pushed, so
// that the job a reply wakes checks it out, and the name the tracking folder is kept under is
// handed to the workflow, with the folder to upload. The name carries the commit the branch is
// at: ci-restore.mjs finds the kept run by it. Commits the remote did not take are bundled
// beside the run and the job fails. The outcome is printed, and its `name` and `path` are
// appended to the file the workflow names; both are empty when nothing is to keep.
// node ci-keep.mjs [--output <path>]
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

/** What the upload step reads; an outcome that keeps nothing names nothing. @param {string | undefined} line the outcome printed */
const outputsOf = (line) => {
  const { name, folder } = JSON.parse(line ?? '{}')
  return `name=${name ?? ''}\npath=${folder ?? ''}\n`
}

const main = async () => {
  const { values } = parseArgs({ options: { output: { type: 'string' } } })
  const cwd = process.cwd()
  const services = { cwd, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const printed = []
  const console = { out: (line) => { printed.push(line); process.stdout.write(`${line}\n`) }, err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-keep', '{}'], services, console)
  if (values.output) appendFileSync(values.output, outputsOf(printed.at(-1)))
}

await main()
