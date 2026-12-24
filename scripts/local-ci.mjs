#!/usr/bin/env node
// Zero-dependency local CI runner — mirrors .github/workflows/skraft-framework-ci.yml
// and the checks of .github/workflows/skraft-backlog-ci.yml and skraft-brownfield-ci.yml,
// so a change can be controlled locally before it ever reaches the pipeline.
//
//   node scripts/local-ci.mjs            # fast gates: tests + drift guards
//   node scripts/local-ci.mjs --mutation # optional, on explicit request: changed engine lines
//   node scripts/local-ci.mjs --dotnet   # also run the .NET gate scripts on real Stryker.NET
//   node scripts/local-ci.mjs --docs     # also build the handbook (docs/website), check its layout
//                                        # and run the Playwright site suite on it (tests/site)
//
// Cross-platform: spawns `node` directly, no shell globbing, no dependency.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { withoutRepositoryEnv } from '../eng/lib/repository-env.mjs'
import { missingInstalls } from '../eng/lib/missing-installs.mjs'
import { changedFilesForRanges, includeLocalCiTest, parseLocalCiRanges, selectLocalCiGates } from '../eng/lib/local-ci-plan.mjs'

const flags = new Set(process.argv.slice(2))
const withMutation = flags.has('--mutation') || flags.has('-m')
const withDotnet = flags.has('--dotnet')
const withDocs = flags.has('--docs')

const ENGINE = join('plugins', 'skraft-framework', 'engine')

// Enumerate test files ourselves (no shell glob expansion). An absent folder has no tests.
const testFiles = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .map(String)
        .filter((f) => f.endsWith('.test.mjs') && includeLocalCiTest(dir, f))
        .sort()
        .map((f) => join(dir, f))
    : []
// A bare `node --test` would auto-discover every test in the repository: an empty suite
// spawns a no-op instead.
const testArgs = (dir) => {
  const files = testFiles(dir)
  return files.length > 0 ? ['--test', ...files] : ['-e', `console.log('no test files under ${dir.split('\\').join('/')}')`]
}

// Each gate watches the inputs that can affect it. Unknown or shared changes run every gate.
const fastGates = [
  { name: 'Engine unit tests (node --test)', watches: ['tests/skraft-framework/unit', 'plugins/skraft-framework/engine'], cmd: 'node', args: testArgs(join('tests', 'skraft-framework', 'unit')) },
  { name: 'Engine integration tests (node --test)', watches: ['tests/skraft-framework/integration', 'plugins/skraft-framework/engine'], cmd: 'node', args: testArgs(join('tests', 'skraft-framework', 'integration')) },
  { name: 'Pipeline canvas browser tests (Playwright)', watches: ['playwright.pipeline-canvas.config.mjs', 'tests/skraft-framework/integration/pipeline-canvas', 'plugins/skraft-framework/engine/drivers/copilot-workflow'], cmd: 'node', args: [join('node_modules', '@playwright', 'test', 'cli.js'), 'test', '-c', 'playwright.pipeline-canvas.config.mjs'] },
  // Needs ESLint from the engine's node_modules, like the skill script tests need Stryker.
  { name: 'Engine lint (ESLint)', watches: ['plugins/skraft-framework/engine'], cmd: 'node', args: [join(ENGINE, 'node_modules', 'eslint', 'bin', 'eslint.js'), '--config', join(ENGINE, 'eslint.config.mjs'), ENGINE] },
  { name: 'Repository tooling tests (node --test)', watches: ['tests/tooling', 'scripts', 'eng', 'docs/website', 'plugins'], cmd: 'node', args: testArgs(join('tests', 'tooling')) },
  // The JavaScript quality-gates runner tests resolve Stryker from the engine's node_modules.
  { name: 'Skill script tests (node --test)', watches: ['tests/skill-scripts', 'plugins/skraft-framework/skills', 'plugins/skraft-backlog/skills', 'plugins/skraft-brownfield/skills', 'plugins/skraft-framework/engine'], cmd: 'node', args: testArgs(join('tests', 'skill-scripts')) },
  { name: 'Dashboard tooling tests (node --test)', watches: ['tests/dashboard', 'tests/agents', 'eng', 'plugins'], cmd: 'node', args: testArgs(join('tests', 'dashboard')) },
  { name: 'Plugin catalogue scan', watches: ['plugins', 'tests/agents', 'eng/catalog'], cmd: 'node', args: ['eng/catalog/scan.mjs'] },
  { name: 'Skill copies in sync', watches: ['plugins/skraft-framework/skills', 'plugins/skraft-backlog/skills', 'plugins/skraft-brownfield/skills', 'scripts/sync-skill-copies.mjs'], cmd: 'node', args: ['scripts/sync-skill-copies.mjs', '--check'] },
  { name: 'Plugin adapters in sync', watches: ['plugins', 'scripts/project-plugin-adapters.mjs'], cmd: 'node', args: ['scripts/project-plugin-adapters.mjs', '--check'] },
  { name: 'Copilot skills', watches: ['plugins/skraft-framework/com.github.copilot/agents', 'scripts/agent-policy'], cmd: 'node', args: ['scripts/agent-policy/build-config-bin.mjs'] },
  { name: 'Claude Code skills', watches: ['plugins/skraft-framework/com.anthropic.claude-code/agents', 'scripts/agent-policy'], cmd: 'node', args: ['scripts/agent-policy/build-config-bin.mjs', '--dir', 'plugins/skraft-framework/com.anthropic.claude-code/agents'] },
  { name: 'Agent model policy', watches: ['plugins/skraft-framework/com.github.copilot/agents', 'plugins/skraft-framework/com.anthropic.claude-code/agents', 'scripts/agent-policy', 'eng/lib/model-family-policy.mjs'], cmd: 'node', args: ['scripts/agent-policy/resolve-model-bin.mjs', '--check', '--forbid-model'] },
  // skraft-backlog: its own tests, agent trees, dispatch tree and model policy.
  { name: 'Backlog plugin tests (node --test)', watches: ['tests/skraft-backlog', 'plugins/skraft-backlog', 'eng/lib', 'scripts/project-plugin-adapters.mjs'], cmd: 'node', args: testArgs(join('tests', 'skraft-backlog')) },
  { name: 'Backlog canvas browser tests (Playwright)', watches: ['playwright.backlog-canvas.config.mjs', 'tests/skraft-backlog/canvas', 'plugins/skraft-backlog/canvas'], cmd: 'node', args: [join('node_modules', '@playwright', 'test', 'cli.js'), 'test', '-c', 'playwright.backlog-canvas.config.mjs'] },
  { name: 'Backlog plugin adapters in sync', watches: ['plugins/skraft-backlog', 'scripts/project-plugin-adapters.mjs'], cmd: 'node', args: ['scripts/project-plugin-adapters.mjs', '--check', '--plugin-root', 'plugins/skraft-backlog'] },
  { name: 'Backlog Copilot skills', watches: ['plugins/skraft-backlog/com.github.copilot/agents', 'scripts/agent-policy'], cmd: 'node', args: ['scripts/agent-policy/build-config-bin.mjs', '--dir', 'plugins/skraft-backlog/com.github.copilot/agents'] },
  { name: 'Backlog Claude Code skills', watches: ['plugins/skraft-backlog/com.anthropic.claude-code/agents', 'scripts/agent-policy'], cmd: 'node', args: ['scripts/agent-policy/build-config-bin.mjs', '--dir', 'plugins/skraft-backlog/com.anthropic.claude-code/agents'] },
  { name: 'Backlog copies in sync', watches: ['plugins/skraft-backlog/skills', 'scripts/sync-backlog-copies.mjs'], cmd: 'node', args: ['scripts/sync-backlog-copies.mjs', '--check'] },
  { name: 'Backlog agent model policy', watches: ['plugins/skraft-backlog/com.github.copilot/agents', 'scripts/agent-policy', 'eng/lib/model-family-policy.mjs'], cmd: 'node', args: ['scripts/agent-policy/resolve-model-bin.mjs', '--check', '--dir', 'plugins/skraft-backlog/com.github.copilot/agents'] },
  // skraft-brownfield: agent trees, dispatch tree and model policy (its validator twins run
  // with the skill script tests above).
  { name: 'Brownfield plugin adapters in sync', watches: ['plugins/skraft-brownfield', 'scripts/project-plugin-adapters.mjs'], cmd: 'node', args: ['scripts/project-plugin-adapters.mjs', '--check', '--plugin-root', 'plugins/skraft-brownfield'] },
  { name: 'Brownfield Copilot skills', watches: ['plugins/skraft-brownfield/com.github.copilot/agents', 'scripts/agent-policy'], cmd: 'node', args: ['scripts/agent-policy/build-config-bin.mjs', '--dir', 'plugins/skraft-brownfield/com.github.copilot/agents'] },
  { name: 'Brownfield Claude Code skills', watches: ['plugins/skraft-brownfield/com.anthropic.claude-code/agents', 'scripts/agent-policy'], cmd: 'node', args: ['scripts/agent-policy/build-config-bin.mjs', '--dir', 'plugins/skraft-brownfield/com.anthropic.claude-code/agents'] },
  { name: 'Brownfield agent model policy', watches: ['plugins/skraft-brownfield/com.github.copilot/agents', 'scripts/agent-policy', 'eng/lib/model-family-policy.mjs'], cmd: 'node', args: ['scripts/agent-policy/resolve-model-bin.mjs', '--check', '--forbid-model', '--dir', 'plugins/skraft-brownfield/com.github.copilot/agents'] },
]

for (const notice of missingInstalls(existsSync)) process.stdout.write(`\nℹ ${notice.text}\n`)

// Run from the pre-push hook, GIT_DIR would send every test's own git repository into this one.
const env = withoutRepositoryEnv(process.env)

const rangeValue = process.env.SKRAFT_LOCAL_CI_RANGES
const changedRanges = process.env.SKRAFT_LOCAL_CI_FULL === 'true'
  ? null
  : parseLocalCiRanges(rangeValue)
if (rangeValue && changedRanges === null) {
  process.stderr.write('\n⚠ Invalid pushed diff range; running all fast gates.\n')
}
const changedResult = changedRanges === null ? null : changedFilesForRanges(changedRanges, spawnSync, env)
if (changedResult && !changedResult.ok) {
  process.stderr.write(`\n⚠ Could not read pushed diff (${changedResult.error}); running all fast gates.\n`)
}
const changedFiles = changedResult?.ok ? changedResult.files : null
const gatesToRun = selectLocalCiGates(fastGates, changedFiles)
if (changedFiles !== null) {
  process.stdout.write(`\nℹ local CI scope: ${gatesToRun.length}/${fastGates.length} gates for ${changedFiles.length} changed files\n`)
  if (gatesToRun.length === 0) process.stdout.write('↷ no fast gates match this pushed diff.\n')
}

const run = (gate) => {
  process.stdout.write(`\n▶ ${gate.name}\n`)
  const result = spawnSync(gate.cmd, gate.args, { cwd: gate.cwd, env: { ...env, ...gate.env }, stdio: gate.quiet ? ['inherit', 'ignore', 'inherit'] : 'inherit' })
  return { name: gate.name, ok: result.status === 0 }
}

const results = gatesToRun.map(run)

// Engine mutation is opt-in only, never an automatic gate.
if (withMutation && results.every((r) => r.ok)) {
  results.push(
    run({
      name: 'Engine mutation testing (Stryker, changed lines)',
      cmd: 'node',
      args: [join('eng', 'mutation-scope.mjs'), '--base', 'origin/integration/v2-next', '--run'],
    }),
  )
} else if (withMutation) {
  process.stdout.write('\n⏭  Mutation skipped — fast gates failed\n')
}

// Needs the .NET 10 SDK and NuGet access, which the fast gates never do.
if (withDotnet) {
  results.push(run({ name: '.NET quality-gate scripts (real Stryker.NET)', cmd: 'node', args: ['scripts/dotnet-quality-gates-smoke.mjs'] }))
}

// Mirrors docs-website.yml's build and e2e jobs; needs `npm ci --prefix docs/website` first, and
// a Chromium for Playwright (`npx playwright install chromium`, or PLAYWRIGHT_CHROMIUM_PATH).
if (withDocs) {
  const site = join('docs', 'website')
  // Built from its own folder, as `npm run docs:build` does: built from the repository root, the
  // stylesheet came out different and failed the axe contrast checks (Docusaurus 3.10.2).
  const docusaurus = join('node_modules', '@docusaurus', 'core', 'bin', 'docusaurus.mjs')
  const dashboardData = join(site, 'static', 'dashboard', 'data', 'dashboard.json')
  results.push(run({ name: 'Catalogue scan', cmd: 'node', args: [join('eng', 'catalog', 'scan.mjs')], quiet: true }))
  results.push(run({ name: 'Dashboard data', cmd: 'node', args: [join('eng', 'dashboard', 'build.mjs'), '--out', dashboardData] }))
  results.push(run({ name: 'Handbook build (Docusaurus, both locales)', cmd: 'node', args: [docusaurus, 'build'], cwd: site }))
  results.push(run({ name: 'Handbook build layout', cmd: 'node', args: [join('eng', 'docs', 'check-build.mjs'), join(site, 'build'), '--versions', join(site, 'versions.json')] }))
  const playwright = join('node_modules', '@playwright', 'test', 'cli.js')
  results.push(run({ name: 'Handbook site suite (Playwright)', cmd: 'node', args: [playwright, 'test'], env: { SKRAFT_SITE_PREBUILT: '1' } }))
}

process.stdout.write('\n── local CI summary ──\n')
for (const { name, ok } of results) process.stdout.write(`${ok ? '✓' : '✗'} ${name}\n`)

const failed = results.filter((r) => !r.ok)
if (failed.length > 0) {
  process.stdout.write(`\n✗ local CI failed (${failed.length}) — push blocked\n`)
  process.exit(1)
}
process.stdout.write(results.length === 0
  ? '\n↷ no applicable local CI checks for this pushed diff\n'
  : '\n✓ local CI passed — safe to push\n')
