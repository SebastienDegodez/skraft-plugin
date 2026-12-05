import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runSkraftPipelineWorkflow } from '../../../../plugins/skraft-framework/engine/drivers/copilot-workflow/skraft-pipeline-workflow.mjs'
import { copilotHost, simulatedContext } from '../copilot-workflow/simulated-host.mjs'
import { scriptedModHost } from '../claude-mod/support/scripted-mod-host.mjs'
import { designRepository as repository } from '../support/design-repository.mjs'
import { journal, skraft } from '../support/workspace.mjs'

const NOT_CONDUCTED = 'issue-42 is a design run: this host conducts only a pipeline run; go on with the skraft MCP server (skraft_next) or the command line (skraft next); nothing ran'

/** A working copy whose active run is the design of story 42, started from the command line. @param {import('node:test').TestContext} t */
const designing = async (t) => {
  const forge = repository(t)
  assert.equal((await skraft(forge.cwd, ['design', '--issue', '42'])).status, 0)
  return { ...forge, journaled: journal(forge.cwd, 'issue-42').length }
}

test('the Copilot workflow refuses to resume a design run with a fixed reason, and runs nothing of it', async (t) => {
  const { cwd, journaled } = await designing(t)
  const { ctx, calls } = simulatedContext()
  delete ctx.args

  const outcome = await runSkraftPipelineWorkflow(ctx, copilotHost(cwd))

  assert.deepEqual(outcome, { status: 'refused', slug: 'issue-42', phase: null, code: 'run-not-conducted', reason: NOT_CONDUCTED })
  assert.deepEqual([journal(cwd, 'issue-42').length, calls.filter(({ kind }) => kind === 'agent')], [journaled, []])
})

test('the Claude Code mod answers at once that it does not conduct the active design run, and spawns nothing', async (t) => {
  const { cwd, journaled } = await designing(t)
  const mod = await scriptedModHost({ cwd })
  t.after(() => mod.cleanup())

  const answered = await mod.tool({})

  assert.equal(answered, `skraft issue-42: refused (run-not-conducted) — ${NOT_CONDUCTED}`)
  assert.deepEqual([journal(cwd, 'issue-42').length, mod.spawns.length], [journaled, 0])
})
