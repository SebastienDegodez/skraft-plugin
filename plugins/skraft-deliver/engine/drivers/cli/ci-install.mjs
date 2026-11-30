// Puts the plugin's CI workflow in the project it is run in (#662): .github/workflows/skraft-deliver.yml,
// word for word, with the secrets and the variables it reads listed in the outcome. A file the
// project changed is replaced only with --force. --check writes nothing and fails when the
// project's file is missing or is not the plugin's: a project's own CI may run it.
// node ci-install.mjs [--check] [--force]
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createNodeAdapters } from '../../infrastructure/node-adapters.mjs'
import { runStandalone } from './standalone-run.mjs'

const pluginRoot = fileURLToPath(new URL('../../../', import.meta.url))

const OPTIONS = { check: { type: 'boolean' }, force: { type: 'boolean' } }

const main = async () => {
  const { values } = parseArgs({ options: OPTIONS })
  const cwd = process.cwd()
  const services = { cwd, pluginVersion: () => '0.1.0', pluginFolder: () => pluginRoot, adapters: () => createNodeAdapters({ cwd, pluginRoot }) }
  const console = { out: (line) => process.stdout.write(`${line}\n`), err: (line) => process.stderr.write(`${line}\n`) }
  process.exitCode = await runStandalone(['ci-install', JSON.stringify({ check: values.check === true, force: values.force === true })], services, console)
}

await main()
