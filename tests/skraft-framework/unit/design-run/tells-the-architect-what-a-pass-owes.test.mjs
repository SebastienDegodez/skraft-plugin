import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agent, nominal, scripted } from '../support/pipeline-host.mjs'
import { architect, designed } from './support.mjs'

const HEADING = '- This run designs stories for the developers who deliver them later. Where these rules differ from your instructions, these hold:'

test('the architect of a design run is told the stories of its pass, the brief each one is owed and where the documents of a bounded context go, on every attempt', async () => {
  const { host, outcome } = await designed([agent(), architect()])

  assert.equal(outcome.status, 'done', outcome.reason)
  const at = (/** @type {string} */ path) => host.tracking.location('issue-42', path)
  const [researcher, first, second] = host.agentRunner.dispatches.map(({ prompt }) => prompt)
  const rules = [
    HEADING,
    `- Design the stories ${at('plans/architecture-pass.json')} lists, and no other: they are this pass's.`,
    '- Leave one brief per story at docs/architecture/runs/issue-42/<number>-<title in kebab-case>.md: the line <!-- skraft-architecture-brief:v1, a JSON header, a line -->, then the story\'s design.',
    `- The header holds version (1) and no pins, which the engine writes once every pass is designed; issue, forge, repository and bodySha256, copied character for character from the story's entry in that file, issue being its number; components, the roots among those ${at('plans/components.json')} lists that the story changes; criteria, one entry per acceptance criterion of the story with its id, its components and its adrs; adrs, the path of every ADR the brief or a criterion cites; documents, the path of every other document of docs/architecture, docs/adr or docs/domain/event-model it cites.`,
    `- Before placing a repository or gateway interface, load clean-architecture-<stack> once for each stack that ${at('plans/components.json')} gives a component the pass's stories change, not the stack RESEARCH names; a component whose stack has no such skill follows your own rules.`,
    `- A story you cannot design before a person decides something gets no brief: list it in ${at('details/blocked-stories.json')}, one JSON array of { "issue": <its number>, "reason": "<what a person must decide>" }, and design the others; never block the pass for it.`,
    '- The contracts between the components (OpenAPI, AsyncAPI, Arazzo, in .yaml, .yml or .json) live in docs/contracts/, one folder per component: write a contract there and nowhere else, and list in documents each one a story relies on.',
    '- Cite an ADR only when its status is Accepted or Proposed, and a document only when the working copy holds it.',
    '- Write a bounded context\'s tactical design in docs/architecture/contexts/<context>/tactical-design.md and each slice of its event model in docs/architecture/contexts/<context>/event-model/<slice>.md, named in kebab-case after its trigger; a document that already exists elsewhere keeps its path.',
    '- When you change docs/architecture/context-map.md, keep in it a ## Glossary table (term, context, meaning) that names once every term the documents share, and use each term verbatim everywhere.',
    '- Name a story, an issue or an acceptance criterion in a brief only: every other document states the architecture as it is.',
  ].join('\n')
  assert.ok(first.includes(`\n${rules}\n`) || first.endsWith(`\n${rules}`), first)
  // What refused the first attempt comes last, after the rules of the pass.
  assert.ok(second.indexOf(HEADING) > 0 && second.indexOf(HEADING) < second.indexOf('Refused in attempt 1 of 3:'), second)
  // The researcher writes no architecture: it is told none of it.
  assert.doesNotMatch(researcher, /This run designs stories/)
})

test('the architect of a pipeline run is told nothing of a design run', async () => {
  const host = scripted({}, (it) => nominal(it))

  assert.equal((await host.start()).status, 'done')

  const prompts = host.agentRunner.dispatches.filter(({ agent: name }) => name === 'solution-architect').map(({ prompt }) => prompt)
  assert.equal(prompts.length, 1)
  assert.doesNotMatch(prompts[0], /This run designs stories|architecture-pass\.json|docs\/architecture\/runs/)
})
