import { briefFolder, briefName } from './brief.mjs'
import { writableFolder } from './contracts-location.mjs'
import { CONTEXT_MAP } from './layout.mjs'

const HEADING = '- This run designs stories for the developers who deliver them later. Where these rules differ from your instructions, these hold:'

/**
 * What the engine tells the architect of a design run on top of its own instructions, which are a
 * pipeline run's too: the stories of the pass, the brief each one is owed, and where the documents
 * of a bounded context go. Every rule here is one the engine checks on what the pass leaves.
 * @param {{ slug: string, pass: string, components: string, blocked: string, contracts: string | null, questions?: string | null }} run pass, components,
 *   blocked: the absolute paths of the pass file, of the components a document may name and of the
 *   list of the stories the architect cannot design; questions: of the open questions a CI run's
 *   architect leaves for a person, null in a developer's run, whose architect asks nothing in a batch;
 *   contracts: the folder of the contracts the run settled, null when it settled none
 * @returns {string[]} the lines of the dispatch brief
 */
export const passLines = ({ slug, pass, components, blocked, contracts, questions = null }) => [HEADING, ...[
  `Design the stories ${pass} lists, and no other: they are this pass's.`,
  `Leave one brief per story at ${briefFolder(slug)}/${briefName('<number>')}: the line <!-- skraft-architecture-brief:v1, a JSON header, a line -->, then the story's design.`,
  `The header holds version (1) and no pins, which the engine writes once every pass is designed; issue, forge, repository and bodySha256, copied character for character from the story's entry in that file, issue being its number; components, the roots among those ${components} lists that the story changes; criteria, one entry per acceptance criterion of the story with its id, its components and its adrs; adrs, the path of every ADR the brief or a criterion cites; documents, the path of every other document of docs/architecture, docs/adr or docs/domain/event-model it cites.`,
  `Before placing a repository or gateway interface, load clean-architecture-<stack> once for each stack that ${components} gives a component the pass's stories change, not the stack RESEARCH names; a component whose stack has no such skill follows your own rules.`,
  `A story you cannot design before a person decides something gets no brief: list it in ${blocked}, one JSON array of { "issue": <its number>, "reason": "<what a person must decide>" }, and design the others; never block the pass for it.`,
  ...questionLines(questions), ...contractLines(contracts),
  'Cite an ADR only when its status is Accepted or Proposed, and a document only when the working copy holds it.',
  'Write a bounded context\'s tactical design in docs/architecture/contexts/<context>/tactical-design.md and each slice of its event model in docs/architecture/contexts/<context>/event-model/<slice>.md, named in kebab-case after its trigger; a document that already exists elsewhere keeps its path.',
  `When you change ${CONTEXT_MAP}, keep in it a ## Glossary table (term, context, meaning) that names once every term the documents share, and use each term verbatim everywhere.`,
  'Name a story, an issue or an acceptance criterion in a brief only: every other document states the architecture as it is.',
].map((rule) => `- ${rule}`)]

/** Where the contracts live, and whether this run may write them. @param {string | null} folder */
const contractLines = (folder) => {
  if (folder === null) return []
  return writableFolder(folder) === null
    ? [`The contracts between the components live in ${folder}, out of this working copy: write none, here or there, and cite none in a header.`]
    : [`The contracts between the components (OpenAPI, AsyncAPI, Arazzo, in .yaml, .yml or .json) live in ${folder}, one folder per component: write a contract there and nowhere else, and list in documents each one a story relies on.`]
}

/** How a CI run's architect leaves the choices a person settles. @param {string | null} questions the file it leaves them in, null in a developer's run */
const questionLines = (questions) => (questions === null ? [] : [`A choice a story's criterion leaves open, which a person settles, blocks nothing: design the story with the option you assume, and list the choice in ${questions}, one JSON array of { "id": "Q1", "issue": <its number>, "criterion": "AC-1", "question": "…", "options": [{ "id": "A", "label": "…", "consequence": "…" }], "assumption": "<the option id you designed with>" }; write [] when none is left.`])
