// Copilot CLI extension entry, the only file of skraft-deliver that imports the SDK: hands
// defineWorkflow and joinSession to register (engine/drivers/copilot-workflow/register.mjs), which
// defines the `skraft-deliver` workflow and its `/skraft-deliver` command: code, not a model,
// conducts the delivery run (the host conductor). The MCP server stays the agents' toolbox and the
// fallback. Nothing else runs here, and nothing is written to stdout, the JSON-RPC channel.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as sdk from '@github/copilot-sdk/extension'
import { register } from '../../../engine/drivers/copilot-workflow/register.mjs'

const { defineWorkflow, joinSession } = sdk

const DESCRIPTION =
  'Deliver one story: RESEARCH, DESIGN, DISTILL and DELIVER, conducted by code and resumable. args: { issue: number }. ' +
  'The agents are the plugin\'s own and run on the models of skraft-config.json; a question is put to you in Copilot\'s dialog, ' +
  'and an unforeseen incident is judged by an agent of the session.'

await register({
  defineWorkflow,
  joinSession,
  name: 'skraft-deliver',
  description: DESCRIPTION,
  phases: [{ title: 'RESEARCH', detail: 'Solution Researcher' }, { title: 'DESIGN', detail: 'Solution Architect' }, { title: 'DISTILL', detail: 'Acceptance Designer' }, { title: 'DELIVER', detail: 'Software Engineer and gates' }, { title: 'PUBLISH', detail: 'PR Writer and the pull request' }],
  answerTool: 'skraft_deliver_answer',
  pluginRoot: join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'),
})
