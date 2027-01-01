import { DELIVERY, DESIGN } from '../../domain/pipeline/run-kind.mjs'

/**
 * @typedef {import('../ports/workflow-source.mjs').WorkflowSource} WorkflowSource
 * @typedef {import('../../domain/pipeline/run-kind.mjs').RunKind} RunKind
 */

/** The kinds whose runs follow a workflow of their own, shipped under the kind's name. @type {ReadonlyArray<RunKind>} */
export const OWN_WORKFLOW = Object.freeze([DESIGN, DELIVERY])

/** The workflow of a fix, which no kind of run follows by its own name. */
export const FIX = 'fix'

/**
 * What a run of that kind is given: a design run follows the plugin's design workflow and a
 * delivery run its delivery workflow, `.skraft/design.skraft.dot` or `.skraft/delivery.skraft.dot`
 * when the working copy ejected it; any other kind, the workflow the host follows.
 * @template {{ workflowSource: WorkflowSource }} Deps
 * @param {Deps} deps @param {RunKind} kind @returns {Deps}
 */
export const following = (deps, kind) => (OWN_WORKFLOW.includes(kind) ? { ...deps, workflowSource: workflowsOf(deps.workflowSource, kind) } : deps)

/** What reads the fix workflow, `.skraft/fix.skraft.dot` when the working copy holds one. @template {{ workflowSource: WorkflowSource }} Deps @param {Deps} deps @returns {Deps} */
export const followingFix = (deps) => ({ ...deps, workflowSource: workflowsOf(deps.workflowSource, FIX) })

/** @param {WorkflowSource} source @param {string} workflow its base name @returns {WorkflowSource} */
const workflowsOf = (source, workflow) => Object.freeze({
  name: workflow,
  builtIn: async () => /** @type {string} */ (await source.called(workflow)),
  called: (/** @type {string} */ name) => source.called(name),
})
