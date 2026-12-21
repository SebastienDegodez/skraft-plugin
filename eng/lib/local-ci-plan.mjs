import { spawnSync } from 'node:child_process'

const GLOBAL_PATHS = ['package.json', '.github/workflows', 'scripts/local-ci.mjs']
const NO_FAST_GATE_PATHS = ['tests/CheckoutPricing.UnitTest']

const matchesPath = (file, watched) =>
  file === watched || file.startsWith(`${watched}/`)

export const changedFilesForRanges = (ranges, run = spawnSync, env = process.env) => {
  const files = new Set()
  for (const [base, head] of ranges) {
    const result = run('git', ['diff', '--name-only', '-z', base, head], { encoding: 'utf8', env })
    if (result.error || result.status !== 0) {
      return { ok: false, error: result.error?.message ?? result.stderr?.trim() ?? 'git diff failed' }
    }
    for (const file of result.stdout.split('\0').filter(Boolean)) files.add(file)
  }
  return { ok: true, files: [...files] }
}

const validRange = (range) =>
  range.length === 2 &&
  /^[a-f0-9]{40,64}$/i.test(range[0]) &&
  /^[a-f0-9]{40,64}$/i.test(range[1])

export const parseLocalCiRanges = (value) => {
  if (!value) return null
  const ranges = value.split(',').map((range) => range.split(':'))
  return ranges.every(validRange) ? ranges : null
}

export const selectLocalCiGates = (gates, changedFiles) => {
  if (changedFiles === null) return gates
  const relevantFiles = changedFiles.filter((file) =>
    !NO_FAST_GATE_PATHS.some((path) => matchesPath(file, path)))
  if (relevantFiles.length === 0) return []
  if (relevantFiles.some((file) => GLOBAL_PATHS.some((path) => matchesPath(file, path)))) return gates

  const selected = new Set()
  for (const file of relevantFiles) {
    const matches = gates.filter((gate) => gate.watches.some((path) => matchesPath(file, path)))
    if (matches.length === 0) return gates
    for (const gate of matches) selected.add(gate)
  }
  return gates.filter((gate) => selected.has(gate))
}

export const includeLocalCiTest = (directory, file) =>
  directory !== 'tests/tooling' ||
  file.replaceAll('\\', '/') !== 'host-probe/copilot-probe.test.mjs'
