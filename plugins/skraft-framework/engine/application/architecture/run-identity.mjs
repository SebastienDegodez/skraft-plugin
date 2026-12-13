import { kindOf } from '../../domain/pipeline/run-kind.mjs'
import { openJournal } from '../journal/run-journal.mjs'

/** The most runs one issue or epic has. */
const RUN_LIMIT = 1000

/**
 * The run a design or a delivery of that scope goes on with, or opens: the first of `<scope>`,
 * `<scope>-run-2`, `<scope>-run-3`… that is neither finished nor a run of another kind; existing
 * when it already has a journal.
 * @param {Parameters<typeof openJournal>[0]} deps @param {string} scope `issue-<number>` or `epic-<number>`
 * @param {import('../../domain/pipeline/run-kind.mjs').RunKind} kind
 * @returns {Promise<{ ok: true, slug: string, existing: boolean } | { ok: false, code: string, reason: string }>}
 */
export const runIdentity = async (deps, scope, kind) => {
  for (let index = 1; index <= RUN_LIMIT; index += 1) {
    const slug = index === 1 ? scope : `${scope}-run-${index}`
    const opened = await openJournal(deps, slug)
    if (!opened.ok) return { ok: false, code: opened.code, reason: opened.reason }
    const { events } = opened.journal
    if (goesOn(events, kind)) return { ok: true, slug, existing: events.length > 0 }
  }
  return { ok: false, code: 'run-limit', reason: `This scope has reached its ${RUN_LIMIT}-run limit.` }
}

/**
 * Whether a run of that kind takes the journal: an empty one, or an unfinished one of its kind.
 * @param {ReadonlyArray<any>} events @param {import('../../domain/pipeline/run-kind.mjs').RunKind} kind
 */
const goesOn = (events, kind) => events.length === 0 || (kindOf(events[0]) === kind && !events.some((event) => event.type === 'run.finished'))
