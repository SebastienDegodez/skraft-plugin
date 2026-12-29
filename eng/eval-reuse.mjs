#!/usr/bin/env node
// Skip the pre-merge evaluation of a subject whose inputs did not move since the
// PR's latest evaluation, and leave the ledger the next push reads.
//
//   node eng/eval-reuse.mjs plan --matrix matrix.json [--previous <ledger-dir>] --out-dir eval-plan
//                                [--rev HEAD] [--attempt <run attempt>] [--base <sha>]
//     prints the matrix still to run; writes <out>/plan.json and the reused cells
//     under <out>/reused/<kind>-<name>/results.json, each stamped with its run.
//     plan.json also names, under `pending`, each subject left to run with the files
//     of its AI content changed since the evaluation that last measured it, or since
//     --base when this PR never measured it.
//     An attempt above 1 is a re-run of the workflow and reuses nothing.
//   node eng/eval-reuse.mjs record --plan eval-plan --results-dir eval-results --out-dir eval-ledger
//                                  --measured-sha <sha> --head-sha <sha> --run-id <id> --run-url <url>
//                                  [--measured-at <iso date, default now>]
//     writes <out>/ledger.json and <out>/cells/<kind>-<name>/results.json.
//
// Run from the repository root. Fingerprints are read from `git ls-tree -r <rev>`,
// so they describe a commit, never the working tree. A previous ledger or cell
// that cannot be read makes its subject run.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { parseTree, withBehaviourBlobs, planReuse, recordLedger, stampReused, subjectFingerprint, subjectKey } from './lib/eval-reuse.mjs'
import { subjectContent } from './lib/changed-skills.mjs'
import { subjectInputsAt } from './subject-inputs.mjs'

const USAGE = [
  'Usage: node eng/eval-reuse.mjs plan --matrix <file> [--previous <dir>] --out-dir <dir> [--rev <rev>] [--attempt <n>] [--base <sha>]',
  '       node eng/eval-reuse.mjs record --plan <dir> --results-dir <dir> --out-dir <dir>',
  '            --measured-sha <sha> --head-sha <sha> --run-id <id> --run-url <url> [--measured-at <iso>]',
].join('\n')

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    matrix: { type: 'string' },
    previous: { type: 'string' },
    'out-dir': { type: 'string' },
    rev: { type: 'string', default: 'HEAD' },
    plan: { type: 'string' },
    'results-dir': { type: 'string' },
    'measured-sha': { type: 'string' },
    'head-sha': { type: 'string' },
    'run-id': { type: 'string' },
    'run-url': { type: 'string' },
    'measured-at': { type: 'string' },
    attempt: { type: 'string', default: '1' },
    base: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
  strict: true,
})

const fail = (message) => {
  console.error(message)
  process.exit(2)
}

const git = (args) => spawnSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return null
  }
}

const writeJson = (file, value) => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}

const cellDir = ({ kind, name }) => `${kind}-${name}`

// A previous entry counts only when its cell can be carried: a ledger line whose
// results file is missing or unreadable is dropped, so that subject runs.
function readPrevious(dir) {
  if (!dir) return { ledger: null, cells: {} }
  const ledger = readJson(join(dir, 'ledger.json'))
  const subjects = {}
  const cells = {}
  for (const [key, entry] of Object.entries(ledger?.subjects ?? {})) {
    const [kind, ...rest] = key.split(':')
    const result = readJson(join(dir, 'cells', cellDir({ kind, name: rest.join(':') }), 'results.json'))
    if (!Array.isArray(result?.verdicts)) continue
    subjects[key] = entry
    cells[key] = result
  }
  return { ledger: ledger ? { ...ledger, subjects } : null, cells }
}

// The files changed between a commit and the planned one; null when that commit is
// gone, as after a force-push.
function changedSince(sha) {
  if (!sha) return null
  const diff = git(['-c', 'core.quotePath=false', 'diff', '--name-only', sha, values.rev, '--'])
  return diff.status === 0 ? diff.stdout.split('\n').filter(Boolean) : null
}

// Why each subject left to run is out of date: the commit whose evaluation it
// outgrew, if any, and the files of its AI content that moved since.
function pendingSubjects(run, inputs, ledger) {
  return run.map((entry) => {
    const { kind, name } = entry
    const since = ledger?.subjects?.[subjectKey(entry)]?.headSha ?? null
    const sinceEvaluation = changedSince(since)
    const content = subjectContent(entry, inputs[subjectKey(entry)])
    const files = (sinceEvaluation ?? changedSince(values.base) ?? []).filter((path) => content.some((pattern) => pattern.test(path)))
    return { kind, name, since: sinceEvaluation ? since : null, files }
  })
}

// What each subject reads is taken from its spec at the same commit
// (eng/subject-inputs.mjs). A spec that cannot be parsed throws, the plan fails,
// and the workflow runs every planned subject.
async function plan() {
  if (!values.matrix || !values['out-dir']) fail(USAGE)
  const { include } = JSON.parse(readFileSync(values.matrix, 'utf8'))
  const listing = git(['ls-tree', '-r', values.rev])
  if (listing.status !== 0) fail(`git ls-tree -r ${values.rev} failed: ${listing.stderr.trim()}`)
  const tree = withBehaviourBlobs(parseTree(listing.stdout), (blob) => {
    const shown = git(['cat-file', 'blob', blob])
    if (shown.status !== 0) fail(`git cat-file blob ${blob} failed: ${shown.stderr.trim()}`)
    return shown.stdout
  })
  const inputs = Object.fromEntries(
    await Promise.all(include.map(async (entry) => [subjectKey(entry), await subjectInputsAt(values.rev, entry)]))
  )
  const planned = include.map((entry) => ({
    ...entry,
    key: subjectKey(entry),
    fingerprint: subjectFingerprint(entry, { tree, ...inputs[subjectKey(entry)] }),
  }))
  const fingerprints = Object.fromEntries(planned.map(({ key, fingerprint }) => [key, fingerprint]))
  const previous = readPrevious(values.previous)
  const { run, reused } = planReuse({
    include,
    fingerprints,
    ledger: previous.ledger,
    now: new Date(),
    rerun: Number(values.attempt) > 1,
  })

  const out = resolve(values['out-dir'])
  for (const entry of reused) {
    writeJson(join(out, 'reused', cellDir(entry), 'results.json'), stampReused(previous.cells[entry.key], entry.from))
    console.error(`Reusing ${entry.key}: inputs unchanged since ${entry.from.headSha ?? entry.from.measuredSha} (run ${entry.from.runId}).`)
  }
  writeJson(join(out, 'plan.json'), {
    planned,
    reused: reused.map(({ kind, name, key, from }) => ({ kind, name, key, from })),
    pending: pendingSubjects(run, inputs, previous.ledger),
  })
  console.log(JSON.stringify({ include: run }))
}

function record() {
  for (const option of ['plan', 'results-dir', 'out-dir', 'measured-sha', 'head-sha', 'run-id', 'run-url']) {
    if (!values[option]) fail(USAGE)
  }
  const planned = readJson(join(values.plan, 'plan.json'))
  if (!Array.isArray(planned?.planned)) fail(`No readable plan under ${values.plan}; no ledger written.`)
  const reusedKeys = new Set(planned.reused.map(({ key }) => key))
  const cells = {}
  for (const entry of planned.planned) {
    cells[entry.key] = reusedKeys.has(entry.key)
      ? readJson(join(values.plan, 'reused', cellDir(entry), 'results.json'))
      : readJson(join(values['results-dir'], entry.name, 'results.json'))
  }
  const fresh = Object.fromEntries(Object.entries(cells).filter(([key]) => !reusedKeys.has(key)))
  const ledger = recordLedger({
    planned: planned.planned,
    reused: planned.reused.filter(({ key }) => cells[key]),
    fresh,
    run: {
      measuredSha: values['measured-sha'],
      headSha: values['head-sha'],
      runId: values['run-id'],
      runUrl: values['run-url'],
      measuredAt: values['measured-at'] ?? new Date().toISOString(),
    },
  })
  const out = resolve(values['out-dir'])
  for (const entry of planned.planned) {
    if (ledger.subjects[entry.key]) writeJson(join(out, 'cells', cellDir(entry), 'results.json'), cells[entry.key])
  }
  writeJson(join(out, 'ledger.json'), ledger)
  console.error(`Recorded ${Object.keys(ledger.subjects).length} reusable cell(s) of ${planned.planned.length} planned.`)
}

if (values.help) {
  console.log(USAGE)
  process.exit(0)
}
const command = { plan, record }[positionals[0]]
if (!command || positionals.length !== 1) fail(USAGE)
await command()
