import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BUILT_IN_DELIVERY, BUILT_IN_DESIGN, BUILT_IN_REVIEW, BUILT_IN_WORKFLOW } from '../support/in-memory-host.mjs'
import { loadWorkflow } from '../../../../plugins/skraft-framework/engine/application/workflow/load-workflow.mjs'
import { edit, host, reviewWithLenses } from './support.mjs'

const STAMPED_REVIEW = edit(BUILT_IN_REVIEW, ['input_trace="optional"]', 'input_trace="optional", skraft_version="2.0.0"]'])
const REVIEW = { pluginVersion: '2.0.0', workflow: 'review' }

const PIPELINE = '.skraft/pipeline.skraft.dot'
const REVIEW_COPY = '.skraft/review.skraft.dot'
const VALID = 'phases RESEARCH, DESIGN, DISTILL, DELIVER, PUBLISH'
const STAMPED = edit(BUILT_IN_WORKFLOW, ['graph [version="2", goal="Deliver the story"]', 'graph [version="2", goal="Deliver the story", skraft_version="2.0.0"]'])

test('eject copies the plugin\'s pipeline into .skraft/pipeline.skraft.dot, stamped, the configuration untouched; the run follows it; a second eject is refused', async () => {
  const { commands, workspace } = host({ files: { 'skraft-config.json': '{ "baseBranch": "develop" }' } })

  assert.deepEqual(await commands.eject({ pluginVersion: '2.0.0' }), { ok: true, path: PIPELINE, reason: `${PIPELINE} holds the skraft 2.0.0 pipeline; the run follows it` })
  assert.deepEqual([...workspace.files.keys()], ['skraft-config.json', PIPELINE])
  assert.equal(await workspace.read(PIPELINE), STAMPED)
  assert.equal(await workspace.read('skraft-config.json'), '{ "baseBranch": "develop" }')
  assert.deepEqual(await commands.check(), { ok: true, name: PIPELINE, errors: [], warnings: [], reason: `${PIPELINE} is valid: ${VALID}` })

  assert.deepEqual(await commands.eject({ pluginVersion: '2.1.0' }), { ok: false, path: PIPELINE, reason: `${PIPELINE} already exists; edit it, or remove it` })
  assert.equal(await workspace.read(PIPELINE), STAMPED)
})

test('eject review copies the plugin\'s review alone into .skraft/review.skraft.dot, stamped; every call to review runs it and check names it; a second eject is refused', async () => {
  const { commands, workspace } = host()

  assert.deepEqual(await commands.eject(REVIEW), { ok: true, path: REVIEW_COPY, reason: `${REVIEW_COPY} holds the skraft 2.0.0 review; every call to review runs it` })
  assert.deepEqual([...workspace.files.keys()], [REVIEW_COPY])
  assert.equal(await workspace.read(REVIEW_COPY), STAMPED_REVIEW)
  assert.deepEqual(await commands.check(), { ok: true, name: 'skraft', errors: [], warnings: [], reason: `skraft and ${REVIEW_COPY} are valid: ${VALID}` })
  await commands.eject({ pluginVersion: '2.0.0' })
  assert.equal((await commands.check()).reason, `${PIPELINE} and ${REVIEW_COPY} are valid: ${VALID}`)

  assert.deepEqual(await commands.eject(REVIEW), { ok: false, path: REVIEW_COPY, reason: `${REVIEW_COPY} already exists; edit it, or remove it` })
  assert.equal(await workspace.read(REVIEW_COPY), STAMPED_REVIEW)
})

const DESIGN = { pluginVersion: '2.0.0', workflow: 'design' }
const DESIGN_COPY = '.skraft/design.skraft.dot'
const DESIGN_VALID = 'phases RESEARCH, DESIGN, PUBLISH'
const STAMPED_DESIGN = edit(BUILT_IN_DESIGN, ['goal="Design the architecture"]', 'goal="Design the architecture", skraft_version="2.0.0"]'])
const MORE_REWORK = ['design_review -> design  [label="NEEDS_REWORK", max_visits=2]', 'design_review -> design  [label="NEEDS_REWORK", max_visits=3]']

test('eject design copies the plugin\'s design workflow alone into .skraft/design.skraft.dot, stamped; check design and diff design then read it, the pipeline\'s check and diff never; a second eject is refused', async () => {
  const { commands, workspace } = host()
  assert.deepEqual(await commands.check(DESIGN), { ok: true, name: 'skraft', errors: [], warnings: [], reason: `skraft is valid: ${DESIGN_VALID}` })
  assert.deepEqual(await commands.diff(DESIGN), {
    ok: false, name: 'skraft', changes: [], reason: `the working copy has no ${DESIGN_COPY}; a design run follows the plugin's as shipped (skraft workflow eject design copies it)`,
  })

  assert.deepEqual(await commands.eject(DESIGN), { ok: true, path: DESIGN_COPY, reason: `${DESIGN_COPY} holds the skraft 2.0.0 design; a design run follows it` })
  assert.deepEqual([...workspace.files.keys()], [DESIGN_COPY])
  assert.equal(await workspace.read(DESIGN_COPY), STAMPED_DESIGN)
  assert.deepEqual(await commands.check(DESIGN), { ok: true, name: DESIGN_COPY, errors: [], warnings: [], reason: `${DESIGN_COPY} is valid: ${DESIGN_VALID}` })
  assert.deepEqual(await commands.diff(DESIGN), { ok: true, name: DESIGN_COPY, changes: [], reason: `${DESIGN_COPY}: 0 changes from the skraft 2.0.0 workflow` })
  assert.equal((await commands.check()).reason, `skraft is valid: ${VALID}`)
  assert.equal((await commands.diff({ pluginVersion: '2.0.0' })).ok, false)

  await workspace.write(DESIGN_COPY, edit(STAMPED_DESIGN, MORE_REWORK))
  assert.deepEqual(await commands.diff({ ...DESIGN, pluginVersion: '2.1.0' }), {
    ok: true,
    name: DESIGN_COPY,
    changes: ['skraft_version 2.0.0 → 2.1.0', '~ edge design_review -> design: max_visits 2 → 3'],
    reason: `${DESIGN_COPY} carries skraft_version 2.0.0, this plugin is 2.1.0; 1 changes from the skraft 2.1.0 workflow`,
  })
  await workspace.write(DESIGN_COPY, edit(STAMPED_DESIGN, ['agent="solution-architect"', 'agent="acme-architect"']))
  assert.deepEqual(await commands.check(DESIGN), {
    ok: false, name: DESIGN_COPY, warnings: [],
    errors: ['node design: agent acme-architect not found in the plugin, .claude/agents/ or .github/agents/'],
    reason: `${DESIGN_COPY} is invalid: node design: agent acme-architect not found in the plugin, .claude/agents/ or .github/agents/`,
  })

  assert.deepEqual(await commands.eject({ ...DESIGN, pluginVersion: '2.1.0' }), { ok: false, path: DESIGN_COPY, reason: `${DESIGN_COPY} already exists; edit it, or remove it` })
})

const DELIVERY = { pluginVersion: '2.0.0', workflow: 'delivery' }
const DELIVERY_COPY = '.skraft/delivery.skraft.dot'
const DELIVERY_VALID = 'phases DESIGN, DISTILL, DELIVER, PUBLISH'
const STAMPED_DELIVERY = edit(BUILT_IN_DELIVERY, ['graph [version="2", goal="Deliver the story"]', 'graph [version="2", goal="Deliver the story", skraft_version="2.0.0"]'])

test('eject delivery copies the plugin\'s delivery workflow alone into .skraft/delivery.skraft.dot, stamped; check delivery and diff delivery then read it, neither the pipeline\'s nor the design\'s', async () => {
  const { commands, workspace } = host()
  assert.deepEqual(await commands.check(DELIVERY), { ok: true, name: 'skraft', errors: [], warnings: [], reason: `skraft is valid: ${DELIVERY_VALID}` })
  assert.deepEqual(await commands.diff(DELIVERY), {
    ok: false, name: 'skraft', changes: [], reason: `the working copy has no ${DELIVERY_COPY}; a delivery run follows the plugin's as shipped (skraft workflow eject delivery copies it)`,
  })

  assert.deepEqual(await commands.eject(DELIVERY), { ok: true, path: DELIVERY_COPY, reason: `${DELIVERY_COPY} holds the skraft 2.0.0 delivery; a delivery run follows it` })
  assert.deepEqual([...workspace.files.keys()], [DELIVERY_COPY])
  assert.equal(await workspace.read(DELIVERY_COPY), STAMPED_DELIVERY)
  assert.deepEqual(await commands.check(DELIVERY), { ok: true, name: DELIVERY_COPY, errors: [], warnings: [], reason: `${DELIVERY_COPY} is valid: ${DELIVERY_VALID}` })
  assert.deepEqual(await commands.diff(DELIVERY), { ok: true, name: DELIVERY_COPY, changes: [], reason: `${DELIVERY_COPY}: 0 changes from the skraft 2.0.0 workflow` })
  assert.deepEqual([(await commands.check(DESIGN)).name, (await commands.diff(DESIGN)).ok, (await commands.check()).name], ['skraft', false, 'skraft'])

  await workspace.write(DELIVERY_COPY, edit(STAMPED_DELIVERY, ['agent="light-designer"', 'agent="acme-designer"']))
  assert.deepEqual((await commands.check(DELIVERY)).errors, ['node light_design: agent acme-designer not found in the plugin, .claude/agents/ or .github/agents/'])
  assert.deepEqual(await commands.eject(DELIVERY), { ok: false, path: DELIVERY_COPY, reason: `${DELIVERY_COPY} already exists; edit it, or remove it` })
})

test('a workflow anywhere but in .skraft/ under its own name is never read: a stray review.dot or skraft-workflow.dot changes nothing', async () => {
  const stray = reviewWithLenses(['cold-reader'])
  const { commands, deps } = host({ files: { 'review.dot': stray, 'review.skraft.dot': stray, '.skraft/review.dot': stray, 'skraft-workflow.dot': 'digraph mine {}' } })

  assert.deepEqual((await commands.check()).reason, `skraft is valid: ${VALID}`)
  assert.equal((await loadWorkflow(deps, {})).workflow.called.review.path, null)
})

test('eject stamps the version whatever graph statement the plugin workflow has', async () => {
  const stamp = async (builtIn) => {
    const { commands, workspace } = host({ builtIn })
    await commands.eject({ pluginVersion: '2.0.0' })
    return workspace.read('.skraft/pipeline.skraft.dot')
  }

  assert.equal(
    await stamp('digraph skraft {\n  graph [goal="skraft_version"]\n  graph [skraft_version="1.9.0"] // shipped\n  start [skraft_version="1.9.0"]\n}\n'),
    'digraph skraft {\n  graph [goal="skraft_version"]\n  graph [skraft_version="2.0.0"] // shipped\n  start [skraft_version="1.9.0"]\n}\n',
  )
  assert.equal(await stamp('digraph skraft {\n  graph []\n}\n'), 'digraph skraft {\n  graph [skraft_version="2.0.0"]\n}\n')
  assert.equal(await stamp('digraph skraft {\n  graph [\n    version="2"\n  ]\n}\n'), 'digraph skraft {\n  graph [\n    version="2", skraft_version="2.0.0"\n  ]\n}\n')
  assert.equal(
    await stamp('/* { graph [x=1] } */ digraph skraft {\n  "graph" [shape=box]\n}\n'),
    '/* { graph [x=1] } */ digraph skraft {\n  graph [skraft_version="2.0.0"]\n  "graph" [shape=box]\n}\n',
  )
})
