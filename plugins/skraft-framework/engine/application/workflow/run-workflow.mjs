import { DELIVERY, DESIGN } from '../../domain/pipeline/run-kind.mjs'

/**
 * @typedef {import('../ports/workflow-source.mjs').WorkflowSource} WorkflowSource
 * @typedef {import('../../domain/pipeline/run-kind.mjs').RunKind} RunKind
 */

/** The kinds whose runs follow a workflow of their own, shipped under the kind's name. @type {ReadonlyArray<RunKind>} */
export const OWN_WORKFLOW = Object.freeze([DESIGN, DELIVERY])

/**
 * What a run of that kind is given: a design run follows the plugin's design workflow and a
 * delivery run its delivery workflow, `.skraft/design.skraft.dot` or `.skraft/delivery.skraft.dot`
 * when the working copy ejected it; any other kind, the workflow the host follows.
 * @template {{ workflowSource: WorkflowSource }} Deps
 * @param {Deps} deps @param {RunKind} kind @returns {Deps}
 */
export const following = (deps, kind) => (OWN_WORKFLOW.includes(kind) ? { ...deps, workflowSource: workflowsOf(deps.workflowSource, kind) } : deps)

/** @param {WorkflowSource} source @param {RunKind} kind @returns {WorkflowSource} */
const workflowsOf = (source, kind) => Object.freeze({
  name: kind,
  builtIn: async () => /** @type {string} */ (await source.called(kind)),
  called: (/** @type {string} */ name) => source.called(name),
})
