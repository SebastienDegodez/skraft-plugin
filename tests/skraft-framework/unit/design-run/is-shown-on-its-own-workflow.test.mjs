import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createObserve } from '../../../../plugins/skraft-framework/engine/application/pipeline/observe-usecase.mjs'
import { pipelineHost } from '../support/pipeline-host.mjs'
import { architect, designed, PUBLISHING } from './support.mjs'

const UNDECIDED = 'No component takes the payment yet.'
const where = ({ id, state, visits }) => [id, state, visits]
/** A design run that waits on the stories its architect cannot design. @param {object} [options] */
const waiting = (options = {}) => designed([architect({ blocked: { 42: UNDECIDED } })], { ...PUBLISHING, ...options })

test('a design run is shown on the design workflow: its phases, where it stands and the drawing of its steps', async () => {
  const design = await waiting()
  const observe = createObserve(design.deps)

  const view = await observe.view()
  const drawings = await observe.workflows()

  assert.deepEqual([view.status, view.current, view.question.kind], ['waiting', { step: 'blocked_stories', phase: 'DESIGN', agent: null, question: 'architecture-blocked', visit: 1, attempt: 1 }, 'architecture-blocked'])
  assert.deepEqual(view.phases, [{ phase: 'RESEARCH', state: 'closed' }, { phase: 'DESIGN', state: 'open' }, { phase: 'PUBLISH', state: 'pending' }])
  assert.deepEqual(view.graph.nodes.map(where), [
    ['contracts_location', 'done', 1], ['research', 'done', 1], ['design', 'done', 1], ['blocked_stories', 'open', 1], ['open_questions', 'pending', 0], ['design_review', 'pending', 0], ['adr', 'pending', 0],
    ['architecture_pass', 'pending', 0], ['concurrent_designs', 'pending', 0], ['pr_writer', 'pending', 0], ['publish', 'pending', 0],
  ])
  assert.deepEqual(drawings.map(({ name, file, goal }) => [name, file, goal]), [['design', null, 'Design the architecture']])
  assert.deepEqual(drawings[0].steps.map(where).slice(0, 5), [['contracts_location', 'done', 1], ['research', 'done', 1], ['design', 'done', 1], ['blocked_stories', 'open', 1], ['open_questions', 'pending', 0]])
})

test('a working copy that ejected the design workflow is shown its own, named by its file', async () => {
  const shipped = await pipelineHost().deps.workflowSource.called('design')
  const design = await waiting({ files: { '.skraft/design.skraft.dot': shipped.replace('goal="Design the architecture"', 'goal="Design ours"') } })

  const [drawing, ...more] = await createObserve(design.deps).workflows()

  assert.deepEqual([drawing.name, drawing.file, drawing.goal, more], ['design', '.skraft/design.skraft.dot', 'Design ours', []])
})
