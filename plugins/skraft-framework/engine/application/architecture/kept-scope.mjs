import { normalBody } from '../../domain/architecture/brief.mjs'

/**
 * The stories a run works on, kept in its journal as the forge gave them when it started.
 *
 * @typedef {import('./readiness.mjs').Scope} Scope
 * @typedef {import('../journal/run-journal.mjs').OpenJournal} OpenJournal
 * @typedef {Pick<Scope, 'root' | 'excluded'> & { stories: Array<Scope['stories'][number] & { bodySha256: string }> }} KeptScope
 *   bodySha256: the story's body as it was when the run started, by which a document names what it designed.
 */

/** The scope the run journaled when it started. @param {Pick<OpenJournal, 'events'>} journal @returns {KeptScope | null} */
export const keptScope = (journal) => {
  const kept = journal.events.find((event) => event.type === 'architecture.scope')
  return kept === undefined ? null : { root: kept.root, stories: kept.stories, excluded: kept.excluded }
}

/** @param {{ hasher: Pick<import('../ports/hasher.mjs').Hasher, 'sha256'> }} deps @param {OpenJournal} journal @param {Scope} scope @returns {Promise<KeptScope>} */
export const keepScope = async (deps, journal, { root, stories, excluded }) => {
  const hashed = []
  for (const story of stories) hashed.push({ ...story, bodySha256: await deps.hasher.sha256(normalBody(story.body)) })
  const kept = { root, stories: hashed, excluded }
  await journal.append('architecture.scope', kept)
  return kept
}
