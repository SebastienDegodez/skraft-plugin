import { passesOf } from '../pipeline/component-turns.mjs'
import { statusLine } from './run-status.mjs'
import { drawnOrder } from './workflow-drawing.mjs'

/**
 * WORKFLOW.md: the workflow a run follows, phase by phase, each step marked done `[x]`, in
 * progress `[>]` or to come `[ ]`, in the order the steps are drawn (each detour right after the
 * step it leaves); what a host with no pane (the VS Code fallback) reads.
 *
 * @typedef {import('../workflow/workflow.mjs').Workflow} Workflow
 * @typedef {import('../workflow/workflow.mjs').WorkflowNode} WorkflowNode
 * @typedef {import('../journal/run-state.mjs').RunState} RunState
 * @typedef {import('../journal/run-state.mjs').NodeState} NodeState
 */

export const WORKFLOW_FILE = 'WORKFLOW.md'

/** @param {{ slug: string, workflow: Workflow, run: RunState }} view */
export const renderWorkflowView = ({ slug, workflow, run }) => [
  '<!-- markdownlint-disable-file -->',
  `# Workflow — ${slug}`,
  '',
  statusLine(run),
  '',
  ...workflow.phases.flatMap((phase) => phaseLines(workflow, run, phase)),
].join('\n')

/** @param {Workflow} workflow @param {RunState} run @param {string} phase */
const phaseLines = (workflow, run, phase) => [
  `## ${phase}`,
  '',
  ...drawnOrder(workflow).filter((id) => workflow.nodes[id].phase === phase && workflow.nodes[id].kind in WHAT).map((id) => nodeLine(workflow.nodes[id], run.nodes[id])),
  '',
]

/** @param {WorkflowNode} node @param {NodeState | undefined} state */
const nodeLine = (node, state) => `- [${markOf(state)}] ${node.id} — ${WHAT[node.kind](node)}${progressOf(state)}`

/** @param {NodeState | undefined} state */
const markOf = (state) => {
  if (state?.open) return '>'
  return state?.last ? 'x' : ' '
}

/** What a step is, by its kind; start and exit are no steps. @type {Readonly<Record<string, (node: WorkflowNode) => string>>} */
export const WHAT =Object.freeze({
  __proto__: null,
  agent: (node) => /** @type {string} */ (node.agent),
  review: (node) => node.lenses.join(', '),
  call: (node) => node.lenses.join(', '),
  ask: (node) => /** @type {string} */ (node.question),
  publish: (node) => `publish ${node.publish}`,
})

/** A step REFRESH ended on a question has no outcome, and shows none. @param {NodeState | undefined} state */
const progressOf = (state) => {
  const outcome = state?.open ? 'in progress' : state?.last?.outcome
  if (state === undefined || outcome === undefined) return ''
  return `: ${outcome}${passesOf(state) > 1 ? `, pass ${passesOf(state)}` : ''}`
}
