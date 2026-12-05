import { designBranch } from '../architecture/concurrent-designs.mjs'
import { deliveryBranch } from '../architecture/merged-architecture.mjs'
import { DELIVERY, DESIGN } from './run-kind.mjs'

/**
 * Where a CI event goes. A project installs one workflow per kind of run, `design` and
 * `delivery`; each starts its own runs and resumes only its own, known by their branch
 * (`design/<run>`, `deliver/<run>`), so that a reply is taken by one workflow alone.
 * @typedef {'design' | 'delivery'} CiWorkflow
 */

export const CI_WORKFLOWS = Object.freeze(/** @type {CiWorkflow[]} */ (['design', 'delivery']))

const RUN_BRANCH = /^(design|deliver)\/(?:epic|issue)-[1-9][0-9]*(?:-run-[1-9][0-9]*)?$/

/** The branch a run of that kind works on. @param {import('./run-kind.mjs').RunKind} kind @param {string} slug */
export const runBranch = (kind, slug) => (kind === DESIGN ? designBranch(slug) : deliveryBranch(slug))

/** The workflow whose run a branch is; null for any other branch. @param {string} branch @returns {CiWorkflow | null} */
export const workflowOf = (branch) => {
  const word = RUN_BRANCH.exec(branch)?.[1]
  if (word === undefined) return null
  return word === 'design' ? 'design' : 'delivery'
}

/** The kind of run a workflow starts. @param {CiWorkflow} workflow */
export const kindOfWorkflow = (workflow) => (workflow === 'design' ? DESIGN : DELIVERY)

/** The run a branch is the work of, by its slug; null for any other branch. @param {string} branch */
export const runOnBranch = (branch) => (workflowOf(branch) === null ? null : branch.slice(branch.indexOf('/') + 1))

/**
 * What a CI job keeps a run under: its branch, which names the run's kind and slug, and the commit
 * the branch was at; a design and a delivery of the same issue kept at the same commit never take
 * each other's name.
 * @param {string} branch @param {string} sha
 */
export const keptName = (branch, sha) => `skraft-${branch.replace('/', '-')}-at-${sha}`
