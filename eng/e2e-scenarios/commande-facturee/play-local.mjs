#!/usr/bin/env node
// Plants this scenario on this machine alone: a bare origin on disk reached through a stand-in for
// ssh, and a stand-in for gh that shows the scenario's issue. No forge is reached.
//   node eng/e2e-scenarios/commande-facturee/play-local.mjs <dir to create> [<plugins/skraft-framework>, this tree's by default]
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { plantTree, readIssue } from '../seed.mjs'

const scenario = fileURLToPath(new URL('.', import.meta.url))
const [folder, tested = join(scenario, '../../../plugins/skraft-framework')] = process.argv.slice(2)
if (folder === undefined) throw new Error('usage: play-local.mjs <dir to create> [<plugins/skraft-framework>]')
const [root, plugin] = [resolve(folder), resolve(tested)]
if (existsSync(root)) throw new Error(`${root} exists`)
const ISSUE = 42, HOST = 'github.example.com', REPO = 'acme/shop'
const [bin, origin, work] = ['bin', 'origin.git', 'shop'].map((name) => join(root, name))
mkdirSync(bin, { recursive: true }); mkdirSync(work)
const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: work, encoding: 'utf8' })

const issue = readIssue(readFileSync(join(scenario, 'issue.md'), 'utf8'))
writeFileSync(join(bin, 'issue.json'), JSON.stringify({ number: ISSUE, ...issue, state: 'OPEN', labels: [], url: `https://${HOST}/${REPO}/issues/${ISSUE}` }))
writeFileSync(join(bin, 'gh'), `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs')
const args = process.argv.slice(2)
appendFileSync(__dirname + '/gh-calls.jsonl', JSON.stringify(args) + '\\n')
if (args[0] === '--version') { console.log('gh version 2.92.0'); process.exit(0) }
if (args[0] === 'auth') process.exit(0)
if (args[0] === 'repo' && args[1] === 'view') { console.log('main'); process.exit(0) }
if (args[0] === 'issue' && args[1] === 'view' && args[2] === '${ISSUE}') {
  const issue = JSON.parse(readFileSync(__dirname + '/issue.json', 'utf8'))
  const json = args.find((arg) => arg.startsWith('--json='))?.slice(7) ?? args[args.indexOf('--json') + 1]
  console.log(JSON.stringify(Object.fromEntries(json.split(',').map((field) => [field, issue[field]])))); process.exit(0)
}
process.stderr.write('not served by the stand-in\\n'); process.exit(1)
`)
writeFileSync(join(bin, 'ssh'), `#!/bin/sh\nfor last; do :; done\ncase "$last" in git-upload-pack*) exec git-upload-pack "${origin}";; git-receive-pack*) exec git-receive-pack "${origin}";; *) exit 1;; esac\n`)
for (const name of ['gh', 'ssh']) chmodSync(join(bin, name), 0o755)

plantTree({ seed: join(scenario, 'seed'), files: join(scenario, 'files'), target: work, plugin })
const brief = join(work, 'docs/architecture/runs/issue-42/42-commander-et-voir-sa-facture.md')
const header = { ...JSON.parse(readFileSync(join(scenario, 'brief-header.json'), 'utf8')), issue: ISSUE, forge: 'github', repository: `${HOST}/${REPO}`, bodySha256: createHash('sha256').update(issue.body).digest('hex') }
writeFileSync(brief, readFileSync(brief, 'utf8').replace('{{header}}', JSON.stringify(header, null, 2)))
// Every agent on the economy family: Haiku on Claude Code.
const phases = ['light-designer', 'acceptance-designer', 'software-engineer', 'solution-architect', 'solution-researcher', 'pr-writer']
writeFileSync(join(work, 'skraft-config.local.json'), JSON.stringify({ configurationConfirmed: true, assign: { default: 'economy', agents: Object.fromEntries(phases.map((agent) => [agent, 'economy'])) } }, null, 2))
git('init', '-q', '-b', 'main')
for (const [key, value] of [['user.name', 'skraft run'], ['user.email', 'skraft@example.invalid'], ['commit.gpgsign', 'false'], ['core.sshCommand', join(bin, 'ssh')], ['core.hooksPath', '/dev/null']]) git('config', key, value)
execFileSync('git', ['init', '-q', '--bare', '--initial-branch=main', origin])
git('remote', 'add', 'origin', `git@${HOST}:${REPO}.git`)
git('add', '-A'); git('commit', '-q', '-m', 'chore: the shop and its merged design'); git('push', '-q', '-u', 'origin', 'main')
console.log(work)
