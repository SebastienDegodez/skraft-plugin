import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { USAGE } from '../../../../plugins/skraft-framework/engine/drivers/cli/run-cli.mjs'
import { PLUGIN_ROOT, skraft, tempFolder } from '../support/workspace.mjs'

const SHIPPED = readFileSync(join(PLUGIN_ROOT, 'workflows', 'pipeline.skraft.dot'), 'utf8')
const REVIEW = readFileSync(join(PLUGIN_ROOT, 'workflows', 'review.skraft.dot'), 'utf8')
const DESIGN = readFileSync(join(PLUGIN_ROOT, 'workflows', 'design.skraft.dot'), 'utf8')
const DELIVERY_PHASES = 'phases DESIGN, DISTILL, DELIVER, PUBLISH'
const PHASES = 'phases RESEARCH, DESIGN, DISTILL, DELIVER, PUBLISH'
const DESIGN_PHASES = 'phases RESEARCH, DESIGN, PUBLISH'

test('skraft workflow eject copies the plugin workflow into the working copy, check validates it, diff compares it', async (t) => {
  const cwd = tempFolder(t)

  assert.deepEqual(await skraft(cwd, ['workflow', 'check']), { status: 0, stdout: `skraft is valid: ${PHASES}\n`, stderr: '' })
  assert.deepEqual(await skraft(cwd, ['workflow', 'eject']), {
    status: 0, stdout: '.skraft/pipeline.skraft.dot holds the skraft in-process pipeline; the run follows it\n', stderr: '',
  })
  const ejected = readFileSync(join(cwd, '.skraft/pipeline.skraft.dot'), 'utf8')
  assert.equal(ejected, SHIPPED.replace('goal="Deliver the story"]', 'goal="Deliver the story", skraft_version="in-process"]'))
  assert.deepEqual(await skraft(cwd, ['workflow', 'eject']), {
    status: 1, stdout: '', stderr: '.skraft/pipeline.skraft.dot already exists; edit it, or remove it\n',
  })

  writeFileSync(join(cwd, '.skraft/pipeline.skraft.dot'), ejected
    .replace('  exit     [shape=Msquare]', '  exit     [shape=Msquare]\n  security [shape=box, agent="acme-security-reviewer"]')
    .replace('research -> design -> design_review_lenses\n', 'research -> design -> security\n  security -> design_review_lenses\n'))
  assert.deepEqual(await skraft(cwd, ['workflow', 'check']), {
    status: 1,
    stdout: '',
    stderr: '.skraft/pipeline.skraft.dot is invalid: node security: agent acme-security-reviewer not found in the plugin, .claude/agents/ or .github/agents/\n',
  })
  mkdirSync(join(cwd, '.claude', 'agents'), { recursive: true })
  writeFileSync(join(cwd, '.claude', 'agents', 'acme-security-reviewer.md'), '---\nname: acme-security-reviewer\n---\nReview.\n')
  assert.deepEqual(await skraft(cwd, ['workflow', 'check']), { status: 0, stdout: `.skraft/pipeline.skraft.dot is valid: ${PHASES}\n`, stderr: '' })
  const json = await skraft(cwd, ['workflow', 'check', '--json'])
  assert.deepEqual([json.status, JSON.parse(json.stdout)], [0, { ok: true, name: '.skraft/pipeline.skraft.dot', errors: [], warnings: [], reason: `.skraft/pipeline.skraft.dot is valid: ${PHASES}` }])
  const checked = readFileSync(join(cwd, '.skraft/pipeline.skraft.dot'), 'utf8')
  writeFileSync(join(cwd, '.skraft/pipeline.skraft.dot'), checked.replace('agent="solution-researcher", phase="RESEARCH"]', 'agent="solution-researcher", phase="RESEARCH", model="frontier"]'))
  assert.deepEqual(await skraft(cwd, ['workflow', 'check']), {
    status: 0,
    stdout: `warning: node research: model="frontier" is masked by assign.agents.solution-researcher (researcher, the plugin's default); set "solution-researcher": null in assign.agents to let the workflow choose\n.skraft/pipeline.skraft.dot is valid: ${PHASES}\n`,
    stderr: '',
  })
  writeFileSync(join(cwd, '.skraft/pipeline.skraft.dot'), checked)

  assert.deepEqual(await skraft(cwd, ['workflow', 'diff']), {
    status: 0,
    stdout: [
      '+ node security (agent acme-security-reviewer)',
      '+ edge design -> security',
      '+ edge security -> design_review',
      '- edge design -> design_review',
      '.skraft/pipeline.skraft.dot: 4 changes from the skraft in-process workflow',
      '',
    ].join('\n'),
    stderr: '',
  })
  const diff = await skraft(cwd, ['workflow', 'diff', '--json'])
  assert.deepEqual([diff.status, JSON.parse(diff.stdout).changes.length], [0, 4])
})

test('skraft workflow eject review copies the plugin\'s .skraft/review.skraft.dot alone; check and diff then cover it, and a lens added to it runs', async (t) => {
  const cwd = tempFolder(t)

  assert.deepEqual(await skraft(cwd, ['workflow', 'eject', 'review']), {
    status: 0, stdout: '.skraft/review.skraft.dot holds the skraft in-process review; every call to review runs it\n', stderr: '',
  })
  const ejected = readFileSync(join(cwd, '.skraft/review.skraft.dot'), 'utf8')
  assert.equal(ejected, REVIEW.replace('input_trace="optional"]', 'input_trace="optional", skraft_version="in-process"]'))
  assert.deepEqual(await skraft(cwd, ['workflow', 'eject', 'review']), { status: 1, stdout: '', stderr: '.skraft/review.skraft.dot already exists; edit it, or remove it\n' })

  writeFileSync(join(cwd, '.skraft/review.skraft.dot'), ejected.replace('  lenses -> cold_reader -> refuter\n', '').replace('  cold_reader             [shape=note, lens="cold-reader"]\n', ''))
  assert.deepEqual(await skraft(cwd, ['workflow', 'check']), { status: 0, stdout: `skraft and .skraft/review.skraft.dot are valid: ${PHASES}\n`, stderr: '' })
  assert.deepEqual(await skraft(cwd, ['workflow', 'diff']), {
    status: 0, stdout: '.skraft/review.skraft.dot: - node cold_reader\n.skraft/review.skraft.dot: 1 changes from the skraft in-process workflow\n', stderr: '',
  })
})

test('skraft workflow eject design copies the plugin\'s .skraft/design.skraft.dot alone; check design and diff design then read it, the pipeline\'s check and diff never; delivery likewise', async (t) => {
  const cwd = tempFolder(t)
  const copy = join(cwd, '.skraft/design.skraft.dot')

  assert.deepEqual(await skraft(cwd, ['workflow', 'check', 'design']), { status: 0, stdout: `skraft is valid: ${DESIGN_PHASES}\n`, stderr: '' })
  assert.deepEqual(await skraft(cwd, ['workflow', 'diff', 'design']), {
    status: 1, stdout: '', stderr: "the working copy has no .skraft/design.skraft.dot; a design run follows the plugin's as shipped (skraft workflow eject design copies it)\n",
  })
  assert.deepEqual(await skraft(cwd, ['workflow', 'eject', 'design']), {
    status: 0, stdout: '.skraft/design.skraft.dot holds the skraft in-process design; a design run follows it\n', stderr: '',
  })
  const ejected = readFileSync(copy, 'utf8')
  assert.equal(ejected, DESIGN.replace('goal="Design the architecture"]', 'goal="Design the architecture", skraft_version="in-process"]'))
  assert.deepEqual(await skraft(cwd, ['workflow', 'eject', 'design']), { status: 1, stdout: '', stderr: '.skraft/design.skraft.dot already exists; edit it, or remove it\n' })

  writeFileSync(copy, ejected.replace('[label="NEEDS_REWORK", max_visits=2]', '[label="NEEDS_REWORK", max_visits=3]'))
  assert.deepEqual(await skraft(cwd, ['workflow', 'check', 'design']), { status: 0, stdout: `.skraft/design.skraft.dot is valid: ${DESIGN_PHASES}\n`, stderr: '' })
  assert.deepEqual(await skraft(cwd, ['workflow', 'check']), { status: 0, stdout: `skraft is valid: ${PHASES}\n`, stderr: '' })
  assert.deepEqual(await skraft(cwd, ['workflow', 'diff', 'design']), {
    status: 0, stdout: '~ edge design_review -> design: max_visits 2 → 3\n.skraft/design.skraft.dot: 1 changes from the skraft in-process workflow\n', stderr: '',
  })
  const diff = await skraft(cwd, ['workflow', 'diff', 'design', '--json'])
  assert.deepEqual([diff.status, JSON.parse(diff.stdout).name, JSON.parse(diff.stdout).changes.length], [0, '.skraft/design.skraft.dot', 1])
  assert.equal((await skraft(cwd, ['workflow', 'diff'])).status, 1)
  // A delivery run's workflow is designated the same way, apart from the design's.
  assert.deepEqual(await skraft(cwd, ['workflow', 'check', 'delivery']), { status: 0, stdout: `skraft is valid: ${DELIVERY_PHASES}\n`, stderr: '' })
  assert.deepEqual(await skraft(cwd, ['workflow', 'eject', 'delivery']), {
    status: 0, stdout: '.skraft/delivery.skraft.dot holds the skraft in-process delivery; a delivery run follows it\n', stderr: '',
  })
  assert.deepEqual(await skraft(cwd, ['workflow', 'diff', 'delivery']), { status: 0, stdout: '.skraft/delivery.skraft.dot: 0 changes from the skraft in-process workflow\n', stderr: '' })
  assert.equal((await skraft(cwd, ['workflow', 'diff', 'design'])).stdout.split('\n')[0], '~ edge design_review -> design: max_visits 2 → 3')
  // The fix workflow is checked with the regression review it calls.
  assert.deepEqual(await skraft(cwd, ['workflow', 'check', 'fix']), { status: 0, stdout: 'skraft is valid: phases DISTILL, DELIVER, PUBLISH\n', stderr: '' })
  for (const args of [['workflow', 'eject', 'design', '--json'], ['workflow', 'eject', 'review', 'design'], ['workflow', 'check', 'review'], ['workflow', 'check', '--json', 'design'], ['workflow', 'diff', 'design', 'design']]) {
    assert.deepEqual(await skraft(cwd, args), { status: 2, stdout: '', stderr: `${USAGE}\n` }, args.join(' '))
  }
})

test('skraft workflow diff is refused without a repository workflow; a malformed workflow command is a usage error', async (t) => {
  const cwd = tempFolder(t)

  assert.deepEqual(await skraft(cwd, ['workflow', 'diff']), {
    status: 1, stdout: '', stderr: "the working copy has neither .skraft/pipeline.skraft.dot nor .skraft/review.skraft.dot; the plugin's run as shipped (skraft workflow eject [review] copies them)\n",
  })
  const json = await skraft(cwd, ['workflow', 'diff', '--json'])
  assert.deepEqual([json.status, JSON.parse(json.stdout).ok], [1, false])
  for (const args of [['workflow'], ['workflow', 'run'], ['workflow', 'eject', '--json'], ['workflow', 'eject', 'review', '--json'], ['workflow', 'eject', 'other'], ['workflow', 'check', '--all']]) {
    assert.deepEqual(await skraft(cwd, args), { status: 2, stdout: '', stderr: `${USAGE}\n` }, args.join(' '))
  }
})
