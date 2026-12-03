import { openJournal } from '../journal/run-journal.mjs'

/** The most runs one issue or epic is designed by. */
const RUN_LIMIT = 1000

/**
 * The run a design of that scope goes on with, or opens: the first of `<scope>`, `<scope>-run-2`,
 * `<scope>-run-3`… that is not finished; existing when it already has a journal.
 * @param {Parameters<typeof openJournal>[0]} deps @param {string} scope `issue-<number>` or `epic-<number>`
 * @returns {Promise<{ ok: true, slug: string, existing: boolean } | { ok: false, code: string, reason: string }>}
 */
export const runIdentity = async (deps, scope) => {
  for (let index = 1; index <= RUN_LIMIT; index += 1) {
    const slug = index === 1 ? scope : `${scope}-run-${index}`
    const opened = await openJournal(deps, slug)
    if (!opened.ok) return { ok: false, code: opened.code, reason: opened.reason }
    const { events } = opened.journal
    if (!events.some((event) => event.type === 'run.finished')) return { ok: true, slug, existing: events.length > 0 }
  }
  return { ok: false, code: 'run-limit', reason: `This scope has reached its ${RUN_LIMIT}-run limit.` }
}
