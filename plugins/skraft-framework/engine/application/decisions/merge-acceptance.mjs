import { ADR_INDEX } from '../../domain/decisions/adr.mjs'
import { deriveRun } from '../../domain/journal/run-state.mjs'
import { issueOf } from '../../domain/pipeline/commits.mjs'
import { CI, modeOf } from '../../domain/pipeline/run-mode.mjs'
import { changedSinceBase } from '../pipeline/design-records.mjs'
import { commitRefusal } from '../pipeline/refused-commits.mjs'
import { acceptOnMerge } from './adr-ratification.mjs'

/**
 * A CI run asks no one to ratify the ADRs it wrote: they are accepted on its branch and take
 * effect when its pull request merges. A Proposed ADR it did not write is not its to accept, so
 * a person is asked about every Proposed ADR then, as a developer's run asks.
 * @param {{ deps: any, journal: import('../journal/run-journal.mjs').OpenJournal, slug: string }} context
 * @param {string} step the node that asks @param {string[]} adrs the Proposed ADRs of the working copy
 * @returns {Promise<{ answered: { answer: string, reason: string, subjects: string[] } } | { environment: string } | null>} null: ask a person
 */
export const acceptedInCi = async (context, step, adrs) => {
  if (modeOf(context.journal.events[0]) !== CI) return null
  const run = deriveRun(context.journal.events)
  const changed = await changedSinceBase(context.deps, run.base)
  if (typeof changed === 'string') return { environment: changed }
  return adrs.every((path) => changed.includes(path)) ? accepted(context, { step, adrs, issue: issueOf(run.story) }) : null
}

/**
 * The acceptance committed; one Git refuses leaves the ADRs and the index as they were, so that the
 * node finds them Proposed when it is run again.
 * @param {{ deps: any, journal: any, slug: string }} context @param {{ step: string, adrs: string[], issue: number | null }} acceptance
 */
const accepted = async (context, { step, adrs, issue }) => {
  const before = await textsOf(context.deps.workspace, [...adrs, ADR_INDEX])
  const commit = await acceptOnMerge(context.deps, { adrs, issue })
  if (commit.ok) return { answered: { answer: 'RATIFIED', reason: `accepted when the pull request merges: ${adrs.join(', ')}`, subjects: adrs } }
  for (const [path, text] of before) await context.deps.workspace.write(path, text)
  return commitRefusal({ ...context, step }, /** @type {any} */ (commit))
}

/** The files the working copy holds of those paths, as they are. @param {any} workspace @param {string[]} paths @returns {Promise<Array<[string, string]>>} */
const textsOf = async (workspace, paths) => {
  const texts = []
  for (const path of paths) texts.push([path, await workspace.read(path)])
  return /** @type {Array<[string, string]>} */ (texts.filter(([, text]) => text !== null))
}
