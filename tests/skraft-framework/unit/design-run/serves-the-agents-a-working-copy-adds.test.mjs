import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPrecheck } from '../../../../plugins/skraft-framework/engine/application/pipeline/precheck-usecase.mjs'
import { createRepl } from '../../../../plugins/skraft-framework/engine/application/repl/repl-usecase.mjs'
import { InMemoryRunLock } from '../support/in-memory-host.mjs'
import { HasherDigests, InMemoryOrphans, ScriptedKernelHost, ScriptedLauncher } from '../support/in-memory-repl.mjs'
import { agent, pipelineHost } from '../support/pipeline-host.mjs'
import { architect, designHost, PUBLISHING } from './support.mjs'

/** The plugin's design workflow with a step of the working copy's own after the design: an agent that commits code. */
const withSpike = async () => (await pipelineHost().deps.workflowSource.called('design'))
  .replace('  blocked_stories [shape=hexagon', '  spike    [shape=box, agent="software-engineer", phase="DESIGN"]\n  blocked_stories [shape=hexagon')
  .replace('research -> design -> blocked_stories', 'research -> design -> spike -> blocked_stories')

/** The REPL of a server over the design run's working copy, whose one cell answers. @param {ReturnType<typeof designHost>} design */
const replOf = (design) => {
  const kernels = new ScriptedKernelHost()
  kernels.script.set('spike', async () => 'ran')
  design.deps.repl = { root: '/work', kernels, launcher: new ScriptedLauncher(), orphans: new InMemoryOrphans(), locks: new InMemoryRunLock(design.host.tracking, 'a'), server: { pid: 100, created: 'server-start' }, budgetMs: 40, digests: new HasherDigests(design.deps.hasher) }
  return createRepl(design.deps, { entry: null, reaped: false })
}

test('an agent a working copy adds to its design workflow pre-checks its attempt and runs cells in it, as on the pipeline', async () => {
  const design = designHost({ ...PUBLISHING, files: { ...PUBLISHING.files, '.skraft/design.skraft.dot': await withSpike() } })
  const repl = replOf(design)
  const answers = { precheck: null, cell: null }
  await design.start({ issue: 42 })
  const spiking = agent({ work: async () => Object.assign(answers, { precheck: await createPrecheck(design.deps).precheck(), cell: await repl.call({ code: 'spike' }) }) })
  design.host.agentRunner.behaviours.push(agent()(design.host), architect()(design.host), spiking(design.host))

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  const { status, step, attempt, code } = answers.precheck
  assert.deepEqual({ status, step, attempt, code }, { status: 'passed', step: 'spike', attempt: 1, code: null })
  assert.deepEqual([answers.cell.ok, answers.cell.text], [true, '=> ran'])
})
