// A design run on the in-memory host, driven through the agent loop: what the standalone run's
// operations do, without a process.
import { createHash, createHmac } from 'node:crypto'
import { pipelineHost } from './pipeline-host.mjs'
import { createDesignRun } from '../../../../plugins/skraft-design/engine/application/architecture/design-run.mjs'
import { createAgentLoop } from '../../../../plugins/skraft-design/engine/drivers/cli/agent-loop.mjs'
import { createObserve } from '../../../../plugins/skraft-design/engine/application/pipeline/observe-usecase.mjs'
import { createDecide, HOST_DIALOG } from '../../../../plugins/skraft-design/engine/application/decisions/decide-usecase.mjs'

export const STORY = Object.freeze({ number: 42, title: 'Card checkout', body: 'AC-1: the receipt is visible.', state: 'open', labels: [], story: true, forge: 'github', repository: 'shop/checkout' })

/** @param {Parameters<typeof pipelineHost>[0]} [options] */
export const loopSession = (options = {}) => {
  const host = pipelineHost({ slug: 'issue-42', ...options })
  const deps = { ...host.deps,
    hasher: { sha256: async (text) => createHash('sha256').update(text).digest('hex'), hmacSha256: async (key, text) => createHmac('sha256', key).update(text).digest('hex') },
    architectureForge: { read: async () => ({ ok: true, issue: STORY }), descendants: async () => ({ ok: true, stories: [STORY] }), research: async () => ({ ok: true, body: 'Previous investigation.' }) },
    architectureRepository: { branch: async () => ({ ok: true }), concurrent: async () => ({ ok: true, branches: [] }) },
  }
  const loop = createAgentLoop({ adapters: deps, log: () => {}, then: { next: 'next', record: 'record', review: () => 'review' } })
  return { host, deps, run: createDesignRun(deps), loop }
}

/** The run's operations as `standalone-run.mjs` offers them, for `createRunSteps`. */
export const operationsOf = ({ deps, run, loop }) => async (operation, args) => ({
  start: async () => {
    const prepared = await run.start(args)
    return prepared.status === 'ready' ? loop.next() : prepared
  },
  next: () => loop.next(),
  record: () => loop.record(),
  status: () => createObserve(deps).view(),
  answer: () => createDecide(deps).decide(args),
  'host-answer': () => createDecide({ ...deps, confirmation: HOST_DIALOG }).decide({ ...args, by: 'host' }),
})[operation]()
