import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPrecheck } from '../../../../plugins/skraft-framework/engine/application/pipeline/precheck-usecase.mjs'
import { agent } from '../support/pipeline-host.mjs'
import { briefOf, briefText, designAttempts, designHost, PUBLISHING } from './support.mjs'

const FOLDER = 'docs/architecture/runs/issue-42'
const told = ({ status, step, attempt, failures }) => ({ status, step, attempt, failures })

/**
 * A solution architect that pre-checks its pass before and after it writes the brief of its story,
 * as the tool lets it, and keeps each answer.
 * @param {ReturnType<typeof designHost>} design @param {object[]} answers
 */
const precheckingArchitect = (design, answers) => agent({ work: async ({ workspace, git, tracking, slug }) => {
  const { stories: [story] } = JSON.parse(await tracking.read(slug, 'plans/architecture-pass.json'))
  answers.push(await createPrecheck(design.deps).precheck())
  const path = `${FOLDER}/${story.number}-card-checkout.md`
  await workspace.write(path, briefText(briefOf(story)))
  git.change(path)
  answers.push(await createPrecheck(design.deps).precheck())
} })

test('the architect of a design run pre-checks its pass during its attempt: a story with no brief is named as the submission names it, and the pass is clear once the brief is written', async () => {
  const answers = []
  const design = designHost(PUBLISHING)
  await design.start({ issue: 42 })
  design.host.agentRunner.behaviours.push(agent()(design.host), precheckingArchitect(design, answers)(design.host))

  const outcome = await design.run()

  assert.equal(outcome.status, 'done', outcome.reason)
  assert.deepEqual(answers.map(told), [
    { status: 'failed', step: 'design', attempt: 1, failures: [{ code: 'design-records', line: `Story #42 has no architecture brief: write it in ${FOLDER}/, named 42-<title in kebab-case>.md.` }] },
    { status: 'passed', step: 'design', attempt: 1, failures: [] },
  ])
  assert.deepEqual(designAttempts(design.host), [[1, 'done', null, []]], 'a pre-check sends no attempt back')
})
