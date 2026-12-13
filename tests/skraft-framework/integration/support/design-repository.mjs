// The working copy a design run is driven in from end to end, and the solution architect its
// scenarios script: real git that pushes to a bare repository on disk, the fake gh of the design
// forge first on this process's PATH.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { designForge } from './design-forge.mjs'
import { fillOutputs, SETTLED_PUBLISH, writeResult } from './pipeline-repository.mjs'
import { commitAll, git, readJson } from './workspace.mjs'

export const SLUG = 'issue-42'
export const ADR = 'docs/adr/adr-001-card-provider.md'
export const CONTEXT_MAP = 'docs/architecture/context-map.md'
export const BRIEF = `docs/architecture/runs/${SLUG}/42-card-checkout.md`
export const STORY = Object.freeze({ title: 'Card checkout', body: 'AC-1: the receipt is visible.' })

/** @param {string} cwd @param {string} path @param {string} text */
const write = (cwd, path, text) => {
  mkdirSync(dirname(join(cwd, ...path.split('/'))), { recursive: true })
  writeFileSync(join(cwd, ...path.split('/')), text)
}

/**
 * The working copy of a developer who consented to publish, on the branch of a design run, that
 * of story 42 unless `slug` names another, with one Accepted ADR; its origin names the forge and
 * pushes to a bare repository beside it.
 * @param {import('node:test').TestContext} t @param {Parameters<typeof designForge>[1] & { slug?: string, publish?: { draft?: boolean }, team?: boolean, run?: 'design' | 'deliver' }} [options] publish: what skraft-config.json says of drafts;
 *   team: false for a working copy with no skraft-config.json, the developer's consent kept in skraft-config.local.json beside a package.json;
 *   run: the kind of run branch the working copy is on
 */
export const designRepository = (t, { slug = SLUG, publish = {}, team = true, run = 'design', ...options } = {}) => {
  const forge = designForge(t, { first: true, issues: { 42: STORY }, ...options })
  const { cwd, root } = forge
  git(root, 'init', '-q', '--bare', 'remote.git')
  git(cwd, 'config', 'remote.origin.pushurl', join(root, 'remote.git'))
  const consent = { publish: { ...SETTLED_PUBLISH, pullRequest: true, ...publish } }
  const config = { ...consent, components: [{ name: 'api', root: '.', stack: 'javascript', mocking: { strategy: 'inprocess' }, paths: { src: ['src'], tests: ['tests'] }, commands: { test: 'node --test' } }] }
  if (team) write(cwd, 'skraft-config.json', `${JSON.stringify(config, null, 2)}\n`)
  else write(cwd, 'package.json', `${JSON.stringify({ name: 'shop' })}\n`)
  write(cwd, 'skraft-config.local.json', `${JSON.stringify({ configurationConfirmed: true, ...(team ? {} : consent) })}\n`)
  write(cwd, '.gitignore', '.copilot-tracking/\nreports/\nskraft-config.local.json\n')
  write(cwd, ADR, '<!-- markdownlint-disable-file -->\n---\nstatus: Accepted\n---\n')
  commitAll(cwd)
  for (const [key, value] of [['user.name', 'skraft'], ['user.email', 'skraft@example.invalid'], ['commit.gpgsign', 'false']]) git(cwd, 'config', key, value)
  git(cwd, 'switch', '-q', '-c', `${run}/${slug}`)
  return forge
}

const GLOSSARY = '# Context map\n\n## Glossary\n\n| Term | Context | Meaning |\n| --- | --- | --- |\n| Receipt | Checkout | What the customer keeps of a payment |\n'

/**
 * A solution architect of a design run: its consistency matrix, one brief per story of its pass it
 * can design, the context map they rely on, and the list of the stories it cannot design.
 * @param {Record<number, string>} blocked why it cannot design a story, by issue number
 * @returns {import('./pipeline-repository.mjs').Act}
 */
export const architectWithout = (blocked) => (brief, { cwd, slug }) => {
  fillOutputs(brief, 'The card checkout lives in the api.\n')
  const tracking = join(cwd, '.copilot-tracking', 'skraft-plans', slug)
  const { stories } = readJson(join(tracking, 'plans', 'architecture-pass.json'))
  const listed = Object.entries(blocked).map(([issue, reason]) => ({ issue: Number(issue), reason }))
  if (listed.length > 0) writeFileSync(join(tracking, 'details', 'blocked-stories.json'), JSON.stringify(listed))
  for (const story of stories.filter(({ number }) => !(number in blocked))) {
    const header = { version: 1, issue: story.number, forge: story.forge, repository: story.repository, bodySha256: story.bodySha256, components: ['.'], criteria: [{ id: 'AC-1', components: ['.'], adrs: [ADR] }], adrs: [ADR], documents: [CONTEXT_MAP] }
    write(cwd, `docs/architecture/runs/${slug}/${story.number}-card-checkout.md`, `<!-- skraft-architecture-brief:v1\n${JSON.stringify(header)}\n-->\n\n# Checkout\n`)
  }
  write(cwd, CONTEXT_MAP, GLOSSARY)
  writeFileSync(join(dirname(brief.outputs[0]), `consistency-matrix-${slug}.md`), `| ADR | Verdict |\n- docs-relied-on: ${CONTEXT_MAP}\n- consistency-gate: PASS\n`)
  writeResult(brief, { status: 'done', summary: 'brief written' })
}

/** The solution architect that designs every story of its pass. */
export const architect = architectWithout({})
