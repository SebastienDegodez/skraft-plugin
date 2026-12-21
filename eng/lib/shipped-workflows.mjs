// The agents a plugin's shipped workflows name, read from the `.skraft.dot`
// files the engine runs (plugins/<plugin>/workflows/). In V2 the workflow, not
// an agent descriptor, says which phases run in which order, which agent each
// phase dispatches, and which lenses and refuter the engine starts: the
// catalogue reads that here instead of from descriptor metadata.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

import { readWorkflow } from '../../plugins/skraft-framework/engine/domain/workflow/workflow.mjs'
import { readWorkflow as readDesignWorkflow } from '../../plugins/skraft-design/engine/domain/workflow/workflow.mjs'
import { readWorkflow as readDeliveryWorkflow } from '../../plugins/skraft-deliver/engine/domain/workflow/workflow.mjs'

const REFUTER = 'finding-refuter'
const STANDALONE_READERS = { 'skraft-design': readDesignWorkflow, 'skraft-deliver': readDeliveryWorkflow }

/** The workflow a story's run starts from. */
const STORY_PIPELINE = 'pipeline.skraft.dot'

/** The agent the engine starts, beside a workflow's nodes, to read a reply to the question a node asks. */
const READS_A_REPLY = Object.freeze({ 'architecture-questions': 'reply-interpreter' })

/**
 * What one parsed workflow names.
 *
 * @param {{ order: string[], nodes: Record<string, { kind: string, phase: string|null, agent: string|null, lenses: string[], question?: string|null }> }} workflow
 * @returns {{ phases: Array<{ phase: string, specialist: string }>, agents: string[] }}
 *   phases: each phase in run order with the first agent it dispatches (none when only reviews and gates run in it);
 *   agents: every agent the workflow dispatches, its lenses (`<lens>-lens`) and the refuter included, those
 *   a standalone engine starts beside them (replay judge, reply interpreter), and the one the engine starts
 *   to read a reply to a question one of its nodes asks
 */
export function workflowAgents(workflow, prefix = '') {
  const nodes = workflow.order.map((id) => workflow.nodes[id])
  const phases = []
  for (const node of nodes) {
    if (node.kind !== 'agent' || !node.agent || !node.phase) continue
    if (!phases.some(({ phase }) => phase === node.phase)) phases.push({ phase: node.phase, specialist: node.agent })
  }
  const reviews = nodes.filter((node) => node.kind === 'review')
  const agents = [
    ...nodes.filter((node) => node.kind === 'agent' && node.agent).map((node) => node.agent),
    ...reviews.flatMap((node) => node.lenses.map((lens) => `${prefix}${lens}-lens`)),
    ...(reviews.length ? [`${prefix}${REFUTER}`] : []),
    ...(prefix && nodes.some((node) => node.agent === `${prefix}software-engineer`) ? [`${prefix}replay-judge`] : []),
    // The design engine starts the reply interpreter on a CI reply to the architect's open questions (#662).
    ...(prefix && nodes.some((node) => node.agent === `${prefix}solution-architect`) ? [`${prefix}reply-interpreter`] : []),
    ...nodes.flatMap((node) => (node.question && READS_A_REPLY[node.question] ? [`${prefix}${READS_A_REPLY[node.question]}`] : [])),
  ]
  return { phases, agents: [...new Set(agents)] }
}

/**
 * @param {string} root the repository root
 * @returns {Array<{ path: string, pluginDir: string, entry: boolean, phases: Array<{ phase: string, specialist: string }>, agents: string[] }>}
 *   path relative to root with `/`; entry: the workflow a story's run starts from, `pipeline.skraft.dot`;
 *   neither a workflow another one calls nor one a run of its own follows (`mutation.skraft.dot`)
 */
export function findShippedWorkflows(root) {
  const pluginsDir = join(root, 'plugins')
  if (!existsSync(pluginsDir)) return []
  return readdirSync(pluginsDir).sort().flatMap((pluginDir) => {
    const dir = join(pluginsDir, pluginDir, 'workflows')
    if (!existsSync(dir)) return []
    return readdirSync(dir).filter((file) => file.endsWith('.skraft.dot')).sort().flatMap((file) => {
      const text = readFileSync(join(dir, file), 'utf8')
      const reader = STANDALONE_READERS[pluginDir] ?? readWorkflow
      const asEntry = reader(text)
      const read = asEntry.ok ? asEntry : reader(text, { called: true })
      if (!read.ok) return []
      return [{
        path: relative(root, join(dir, file)).split('\\').join('/'),
        pluginDir,
        entry: asEntry.ok && file === STORY_PIPELINE && !STANDALONE_READERS[pluginDir],
        ...workflowAgents(read.workflow, STANDALONE_READERS[pluginDir] ? `${pluginDir.slice('skraft-'.length)}-` : ''),
      }]
    })
  })
}

