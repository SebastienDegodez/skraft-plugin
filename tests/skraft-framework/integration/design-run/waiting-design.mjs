// The design of an epic whose architect cannot design one story, conducted from the command line
// until it asks a person what to do with that story.
import assert from 'node:assert/strict'
import { loop, startAgents } from '../agent-loop/simulated-conductor.mjs'
import { architectWithout, designRepository as repository, STORY } from '../support/design-repository.mjs'
import { scriptedLlm } from '../support/pipeline-repository.mjs'
import { skraft } from '../support/workspace.mjs'

export const SLUG = 'epic-7'
export const EPIC = Object.freeze({ 7: { title: 'Checkout', children: [42, 43] }, 42: STORY, 43: { ...STORY, title: 'Refund a payment' } })

/** The loop, conducted until the run needs something else than agents. @param {string} cwd @param {{ act: (prompt: string) => string | undefined }} llm */
const untilAPerson = async (cwd, llm) => {
  let { step } = await loop(cwd, ['next'])
  while (step.status === 'dispatch') {
    startAgents(step, llm)
    ;({ step } = await loop(cwd, ['record']))
  }
  return step
}

/**
 * The design of epic 7, whose architect cannot design story 43, conducted until it asks a person.
 * @param {import('node:test').TestContext} t @param {{ draft?: boolean }} [publish] what skraft-config.json says of drafts
 */
export const waitingDesign = async (t, publish = {}) => {
  const forge = repository(t, { slug: SLUG, issues: EPIC, publish })
  assert.equal((await skraft(forge.cwd, ['design', '--epic', '7'])).status, 0)
  const llm = scriptedLlm({ cwd: forge.cwd, slug: SLUG, acts: { 'solution-architect': [architectWithout({ 43: 'No one decided who owns a refund.' })] } })
  const step = await untilAPerson(forge.cwd, llm)
  assert.deepEqual([step.status, step.code], ['waiting', 'architecture-blocked'], JSON.stringify(step))
  return { ...forge, llm }
}
