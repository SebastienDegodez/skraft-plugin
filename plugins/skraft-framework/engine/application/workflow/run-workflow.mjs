import { DESIGN } from '../../domain/pipeline/run-kind.mjs'

/**
 * @typedef {import('../ports/workflow-source.mjs').WorkflowSource} WorkflowSource
 * @typedef {import('../../domain/pipeline/run-kind.mjs').RunKind} RunKind
 */

/**
 * What a run of that kind is given: a design run follows the plugin's design workflow,
 * `.skraft/design.skraft.dot` when the working copy ejected it; any other kind, the workflow the
 * host follows.
 * @template {{ workflowSource: WorkflowSource }} Deps
 * @param {Deps} deps @param {RunKind} kind @returns {Deps}
 */
export const following = (deps, kind) => (kind === DESIGN ? { ...deps, workflowSource: designWorkflows(deps.workflowSource) } : deps)

/** @param {WorkflowSource} source @returns {WorkflowSource} */
const designWorkflows = (source) => Object.freeze({
  name: DESIGN,
  builtIn: async () => /** @type {string} */ (await source.called(DESIGN)),
  called: (/** @type {string} */ name) => source.called(name),
})
