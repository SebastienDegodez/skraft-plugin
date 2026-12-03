import { researchComment, RESEARCH_MARKER } from '../../domain/architecture/research.mjs'
import { consentOf } from '../../domain/decisions/consents.mjs'
import { OPENS } from '../../domain/pipeline/forge-comment.mjs'
import { roleOf } from '../../domain/pipeline/roles.mjs'
import { forgeAdapters } from '../config/forge.mjs'
import { keptComment } from '../publish/forge-writes.mjs'

/**
 * @typedef {{
 *   files: import('../ports/tracking-files.mjs').TrackingFiles,
 *   hasher: Pick<import('../ports/hasher.mjs').Hasher, 'sha256'>,
 * } & import('../config/forge.mjs').ForgeDeps} ResearchDeps
 * @typedef {{
 *   deps: ResearchDeps, slug: string, journal: import('../journal/run-journal.mjs').OpenJournal,
 *   config: import('../../domain/config/skraft-config.mjs').SkraftConfig,
 *   loaded: { workflow: import('../../domain/workflow/workflow.mjs').Workflow },
 * }} ResearchRun
 * @typedef {{ ok: true } | { ok: false, reason: string }} Published
 */

/** The research as the comment holds it, and the JSON request a forge client sends, in the run's tracking folder. */
const RESEARCH_FILE = 'publish/research.md'
const RESEARCH_REQUEST_FILE = 'publish/research.json'

/** The event that says which research the issue holds. */
export const RESEARCH_PUBLISHED = 'architecture.research-published'

/**
 * The research of a design run kept on the issue it started from, on the repository that issue
 * is read on, in one comment the engine rewrites when the research changed; nothing is asked of
 * the forge for a research it already holds, nor without the developer's consent to publish.
 * @param {ResearchRun} run @returns {Promise<Published>}
 */
export const publishResearch = async (run) => {
  if (consentOf(run.config.publish, 'pullRequest') !== 'accepted') return { ok: true }
  const research = await researchOf(run)
  if (research === null) return { ok: false, reason: 'The run has no research to keep on its issue.' }
  const body = researchComment(research)
  const hash = await run.deps.hasher.sha256(body)
  const previous = run.journal.events.findLast((event) => event.type === RESEARCH_PUBLISHED)
  if (previous?.hash === hash) return { ok: true }
  return keep(run, { body, hash, url: previous?.url ?? null })
}

/** The document the researcher's last attempt left, null when there is none. @param {ResearchRun} run */
const researchOf = async ({ deps, slug, journal, loaded }) => {
  const started = journal.events.findLast((event) => event.type === 'step.started' && isResearch(loaded.workflow.nodes[event.step]))
  return started === undefined ? null : deps.files.read(slug, started.outputs[0])
}

/** @param {import('../../domain/workflow/workflow.mjs').WorkflowNode | undefined} node */
const isResearch = (node) => node !== undefined && node.kind === 'agent' && roleOf(node).citations === true

/**
 * @param {ResearchRun} run @param {{ body: string, hash: string, url: string | null }} comment
 * @returns {Promise<Published>}
 */
const keep = async ({ deps, slug, journal, config }, { body, hash, url }) => {
  const { number } = journal.events.find((event) => event.type === 'architecture.scope').root
  const { architecture } = await forgeAdapters(deps, config.forge)
  await deps.files.write(slug, RESEARCH_FILE, body)
  const asked = { number, marker: RESEARCH_MARKER, url, body, bodyFile: deps.files.location(slug, RESEARCH_FILE), requestFile: await requestFileOf(deps, { slug, architecture, body }) }
  const kept = await keptComment(journal, { write: 'research-comment', subject: String(number), marker: RESEARCH_MARKER, markerAt: OPENS }, {
    keep: () => architecture.keepResearch(asked),
    read: (at) => architecture.readComment(at),
  })
  if (kept.ok) await journal.append(RESEARCH_PUBLISHED, { url: kept.url, hash })
  return kept
}

/** The comment as JSON beside its body, written only for a forge whose client sends one; its path, else an empty one. @param {ResearchDeps} deps @param {{ slug: string, architecture: import('../ports/architecture-forge.mjs').ArchitectureForge, body: string }} comment */
const requestFileOf = async (deps, { slug, architecture, body }) => {
  if (!architecture.takesRequestFile) return ''
  await deps.files.write(slug, RESEARCH_REQUEST_FILE, JSON.stringify({ text: body }))
  return deps.files.location(slug, RESEARCH_REQUEST_FILE)
}
