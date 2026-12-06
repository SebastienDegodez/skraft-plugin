import { test } from 'node:test'
import assert from 'node:assert/strict'
import { architect, designHost, PUBLISHING } from './support.mjs'
import { agent } from '../support/pipeline-host.mjs'
import { createRunPipeline } from '../../../../plugins/skraft-framework/engine/application/pipeline/run-pipeline-usecase.mjs'

const NOT_CONDUCTED = 'issue-42 is a design run: this host conducts only a pipeline run; go on with the skraft MCP server (skraft_next) or the command line (skraft next); nothing ran'

test('a host that conducts only pipelines refuses to resume a design run: no agent runs, nothing is journaled, and the run goes on where its kind is conducted', async () => {
  const design = designHost(PUBLISHING)
  await design.start({ issue: 42 })
  const journaled = design.host.events().length

  const refused = await createRunPipeline(design.deps).run({ kinds: ['pipeline'] })

  assert.deepEqual(refused, { status: 'refused', slug: 'issue-42', phase: null, code: 'run-not-conducted', reason: NOT_CONDUCTED })
  assert.deepEqual([design.host.events().length, design.host.agentRunner.dispatches.length], [journaled, 0])
  design.host.agentRunner.behaviours.push(agent()(design.host), architect()(design.host))
  const conducted = await createRunPipeline(design.deps).run({ kinds: ['pipeline', 'design'] })
  assert.notEqual(conducted.code, 'run-not-conducted')
  assert.ok(design.host.agentRunner.dispatches.length > 0)
})
