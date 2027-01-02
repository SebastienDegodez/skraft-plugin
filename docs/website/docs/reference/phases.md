---
title: "Phases"
description: "Each phase from DISCOVER to PUBLISH: who drives it, inputs, outputs and their paths, agents, lenses and gates, loop-back edges and human decisions."
persona: software-engineer
---

# Phases

For each phase: what goes in, what comes out and where, who produces, who checks, and what a human decides.

The role of each phase in the journey and the choice between journeys:
[The SKRAFT pipeline](../explanation/pipeline/index.mdx). The syntax of the
workflow that chains them: [The DOT workflow](./workflow-dot.mdx).
The detail of each gate cited: [Gates](./gates.md).

## Overview <!-- #overview -->

| Phase | Plugin | Driven by | Producing agent | Checks | Human decision |
| --- | --- | --- | --- | --- | --- |
| DISCOVER | `skraft-backlog` | the agent, started by the developer | `backlog-discoverer` | 3 lenses, verdict from `review-verdict.mjs` | target repository, capacity |
| DISCUSS | `skraft-backlog` | the agent, started by the developer | `backlog-planner` | 4 lenses, verdict from `review-verdict.mjs` | — |
| RESEARCH | `skraft` | the engine | `solution-researcher` | output filled, research records | — |
| DESIGN | `skraft` | the engine | `solution-architect` | DESIGN records, structural scan, 3-lens review | `adr-ratification` |
| DISTILL | `skraft` | the engine | `acceptance-designer` | `## Scenarios` table, delivery groups, one red commit, 4-lens review | `scenario-review` |
| DELIVER | `skraft` | the engine | `software-engineer` | one green commit for the story, the groups worked in plan order, in one dispatch, its gate runs traced; `review` | — |
| PUBLISH | `skraft` | the engine | `pr-writer` | pull request prose | — |

DISCOVER and DISCUSS do not go through the engine: no journal, no gate run. RESEARCH to
PUBLISH are the phases of `workflows/pipeline.skraft.dot`; an ejected workflow may add more. A
design run follows `workflows/design.skraft.dot` instead ([The design run](#design-run)). In
any engine phase, a human may get the `environment` and `blocked` questions
([below](#human-questions)).

Every relative path sits under the tracking folder `.copilot-tracking/skraft-plans/<slug>/`;
`{date}` is a `YYYY-MM-DD` folder. A path that starts with `docs/` sits in the repository, outside
the tracking folder: it is the repository's durable documentation
([Durable documentation](./run-journal.md#durable-docs)).

Every agent's brief says to send what the commands it runs print to files under `logs/` and to
keep its temporary files under `.tmp/`, writing nothing under `/tmp` nor outside the working copy.
Neither folder is a document of a phase: no lens nor review gets them
([Logs](./run-journal.md#logs)).

## DISCOVER <!-- #discover -->

| | |
| --- | --- |
| Agent | `backlog-discoverer` (`user-invocable`, outside the engineering pipeline) |
| Modes | `user-assigned` (default, `assignee:@me is:open is:issue`), `artifact-driven` (terms taken from `git log` of the last 7 days), `search-based` (labels, milestone, keywords) |
| Inputs | GitHub issues (GitHub MCP tools); context: milestones, `git log` |
| Outputs | `research/{date}/triage-{date}.md`, `research/{date}/sprint-proposal.md` |
| Review | `reviews/{date}/discover-lens-<lens>-<N>.yaml` (one answer per lens), `reviews/{date}/discover-review-<N>.md` |
| GitHub effects | type, priority and effort labels; `status/ready`; never creates an issue nor edits a body |
| Cap | 20 issues per run |

| Lens | Gates |
| --- | --- |
| `discovery-completeness-lens` | G1, G2 |
| `discovery-prioritization-lens` | G3, G4 |
| `discovery-duplicate-lens` | G5, G6 |

Verdict: `node <backlog-review-lenses skill>/scripts/review-verdict.mjs --phase discover …`.
`APPROVED` ends; `NEEDS_REWORK` or `REJECTED` runs the triage again, 3 attempts at most, then the
unresolved findings are reported to the developer.

## DISCUSS <!-- #discuss -->

| | |
| --- | --- |
| Agent | `backlog-planner` (`user-invocable`, outside the engineering pipeline) |
| Required inputs | `research/{date}/triage-{date}.md`, issues carrying the triage labels |
| Context | `research/{date}/sprint-proposal.md`, `research/{date}/triage-ingest-{date}.md` (DISCOVER skipped through an upstream handoff) |
| Outputs | `plans/{date}/stories-{milestone}.md`, `plans/{date}/ac-draft-{story}.md` |
| Review | `reviews/{date}/discuss-lens-<lens>-<N>.yaml`, `reviews/{date}/discuss-review-<N>.md` |
| GitHub effects | label `status/ready` (DoR passed) or `status/needs-refinement` |
| Stop | required input missing: `missing_artefact` blocker |

| Lens | Gates |
| --- | --- |
| `planning-invest-lens` | G1, G2 |
| `planning-ac-quality-lens` | G3, G4 |
| `planning-coherence-lens` | G5, G6 |
| `planning-dor-lens` | G7, G8 |

Verdict: `review-verdict.mjs --phase discuss`, same rules and same budget as DISCOVER.

`skraft init <slug> --from-artifacts` starts an engine run in DESIGN from
`plans/{date}/stories-{milestone}.md` ([CLI](./cli.md)).

## RESEARCH <!-- #research -->

| Node | Kind | Role |
| --- | --- | --- |
| `research` | agent `solution-researcher` | the research document |

| | |
| --- | --- |
| Inputs | the story (`plans/{date}/issue-<number>.md` when the run started with `--issue`); the durable documentation under `docs/`, read first |
| Output | `research/{date}/{slug}-research.md`, pre-created from `research.template.md` |
| Allowed writes | the tracking folder only |
| `docs/` already covers the story | the research document says so and cites the files of `docs/` with `#file:`; the engine reads those citations, so a file they name must exist |
| Check | output filled: not empty, different from the template, no `{{…}}` left. Research records after each attempt: the document cites a file of the working copy as `#file:<path from the repository root>[:start[-end]]` (an external source by its URL). Each `#file:` citation — forward or back slashes, a path named once however often it is cited — names a readable file of the working copy (an absolute path, a path with a `..` segment or one in `.copilot-tracking/` is read nowhere and fails the same way), and its `start` and `end` lines sit within that file's length. A path written from a component root (`#file:src/…` for the `web` component) fails with its path from the repository root (`#file:web/src/…`), every component inside the repository that holds it named. Text without `#file:` is no citation and is never checked. The template's required headings are present; external source URLs use HTTP(S) with a dotted host or `localhost`; exactly one approach is recommended and at least one rejected; each Existing tests name and Handoff name appears in its cited file (`research-records`) |
| Attempts | 3 (the `max_attempts` default), fewer when two attempts in a row are refused the same way; then the `blocked` question about `research`: an instruction runs the researcher again on a new pass, `STOP` ends the run with `missing-outputs`, or `research-records` when the document is there and its citations still fail |

## DESIGN <!-- #design -->

| Node | Kind | Role |
| --- | --- | --- |
| `design` | agent `solution-architect` | event model, strategic and tactical design, ADRs, consistency matrix |
| `design_review` | review | lenses `consistency`, `architecture-compliance`, `fitness` |
| `adr` | question `adr-ratification` | ratification of the `Proposed` ADRs |

| | |
| --- | --- |
| Inputs | the durable documentation under `docs/`, read first; research document; `details/{date}/structural-scan.json`, written by the engine before each attempt; story |
| Declared output | `details/{date}/consistency-matrix-{slug}.md` |
| Other outputs | in the tracking folder: `details/{date}/supersession-plan-{story}.md` (when an `Accepted` ADR is replaced); in the repository: `docs/architecture/context-map.md`, `docs/architecture/contexts/{bounded-context}/tactical-design.md`, `docs/architecture/contexts/{bounded-context}/event-model/{slice}.md` (a document the repository keeps at an older path, `docs/architecture/{bounded-context}.md` or `docs/domain/event-model/{bounded-context}.md`, stays there), `docs/adr/adr-{NNN}-{subject}.md`, `docs/adr/decisions-index.md`, `docs/adr/supersessions.md` |
| Allowed writes | the tracking folder, `docs/adr/`, `docs/architecture/` and `docs/domain/event-model/`; in a [design run](#design-run), also the folder of the contracts the run settled, when it is in the working copy |
| Commits | none by the architect, which has no shell: once `design` is done, the engine commits what it changed under its allowed paths as `docs(<story>): design <story>`, ending with `Refs: #<issue>` when the story has one, and journals it as `committed` on the step's `step.recorded` |
| Existing documentation | instruction to the agent: a file of `docs/` is completed, not rewritten. When `docs/` already covers the story, the consistency matrix says so and cites the files of `docs/`, and the phase moves on. Engine check: the matrix's `docs-relied-on:` line lists at least one file of `docs/adr`, `docs/architecture`, `docs/domain/event-model` or `docs/features`, or a `.feature` wherever its component keeps it, and each listed file exists in the working copy |
| Engine checks | DESIGN records after each attempt: a consistency matrix reading `consistency-gate: PASS` (G10), no ADR named `*-rejected.md`, `*-accepted.md`, `*-deprecated.md` or `*-superseded.md` (G14), each `**Supersedes:**` with its registry row (G2, G12), the `docs-relied-on:` line of the matrix (files of the durable `docs/` folders, and the `.feature` files wherever their component keeps them, that exist); an index row for each ADR written (`design-records`); draft ADRs: `Proposed`, no version, no code file, acceptance criterion identifier, ticket or other ADR cited (only the ADR it replaces, on its `Supersedes:`/`Amends:` line), a one-sentence `decision`, no draft history; ADRs on the base: only their status lines change, `Accepted` only to `Superseded by ADR-NNN` or `Deprecated`, never deleted; a status of the closed set (`adr-lifecycle`) |
| Persistent failure | after the last attempt, or two attempts in a row refused the same way, the `blocked` question about `design`; `STOP` ends the run with `missing-outputs` when the consistency matrix is missing, `design-records` otherwise |

| Lens | Gates |
| --- | --- |
| `consistency` | G1, G2, G10, G12, G14, C1 |
| `architecture-compliance` | G3, G4, G5, G6, G16 |
| `fitness` | G7, G8, G9, G11, G15, G17, G18, F1 |

| Edge | Label | `max_visits` |
| --- | --- | --- |
| `design_review -> design` | `NEEDS_REWORK` | 2 |
| `design_review -> adr` | `APPROVED` | — |
| `adr -> distill` | `RATIFIED` | — |
| `adr -> design` | `REJECTED` (reason required, sent back to the architect) | 1 |

`RATIFIED` turns each ADR `Accepted` (`status: Accepted`, `ratified_by: "human YYYY-MM-DD"`, the
`**Status:**` line, its row in `docs/adr/decisions-index.md`) and commits them alone as
`docs(adr): ratify ADR-001, ADR-002`. With no `Proposed` ADR, the question is skipped.

## DISTILL <!-- #distill -->

| Node | Kind | Role |
| --- | --- | --- |
| `distill` | agent `acceptance-designer` | one pass: every scenario of the story, the test plan with its `## Scenarios` table, the implementation plan with its `| Group | Scenarios |` table, the failing [walking skeleton](../explanation/deep-dive/walking-skeleton.md), the failing acceptance test of every scenario and the skeleton they call |
| `distill_review` | review | lenses `coverage`, `business-alignment`, `testability`, `boundary-enforcement`; they judge the criteria, the form of the Gherkin, the walking-skeleton tag and the groups; runs once, after the pass |
| `scenario_review` | question `scenario-review` | a human reads the scenarios, their groups and the red of their tests (or the exemption) before DELIVER builds them |

| | |
| --- | --- |
| Inputs | stories, DESIGN documents (in the tracking folder and under `docs/`) |
| Declared output | `details/{date}/test-plan-{slug}.md` |
| Other outputs | `details/{date}/impl-plan-{story}.md`, its `| Group | Scenarios | Rule | … |` table (no table: one scenario per group); the `.feature` beside the acceptance tests, in the feature's folder of the component's unit-test place, as `{feature}.feature` (Gherkin scenarios, keywords in English); in the components: the failing walking skeleton (integration-test place, `tests` paths), the failing acceptance test of every scenario, its name starting with the scenario's number (unit-test place, `tests` paths), and the skeleton they call (`src` paths) |
| Brief | the exact `git commit` of the red, the instruction to run the acceptance tests once through `skraft_repl` with the label `red`, a guard failing in a run of its own labelled `guard`, and the effective [infrastructure policy](./skraft-config.md#infrastructure) of each component |
| Allowed writes | the tracking folder, each component's `src` and `tests` paths, and the files at those components' roots |
| Commits | `red` mode, one per pass: `test(<story>): acceptance tests S1–S<n>`, the walking skeleton, every acceptance test, the skeleton they call and the `.feature` of their components together, in the components the scenarios name only, no `feat`, `fix` or `refactor` (a story exempt of a walking skeleton commits its acceptance tests alone) ([Commits](./gates.md#commits)); no test is run by the engine; a change to scenarios alone, outside the components' `src` and `tests` paths, in a `docs(<story>): …` commit; a change left uncommitted is refused (`uncommitted`) |
| Engine checks | a pass with no red committed, nor any from an earlier pass (`the story has no failing acceptance tests committed: …`); a group of the implementation plan that names no scenario (`scenarios`); where added test files sit (`testability#layout`, G11); the `## Scenarios` table of the test plan, read and refused only when unreadable ([below](#scenarios), `scenarios`). Not checked by the engine: acceptance criteria against scenarios (G1) and the form of the Gherkin (T4), which the lenses judge. |

| Lens | Gates |
| --- | --- |
| `coverage` | G1, G2 |
| `business-alignment` | G3, G4, B1 |
| `testability` | G5, G6, G11, T1, T2, T3, T4 |
| `boundary-enforcement` | G7, G8, E1, E2 |

| Edge | Label | `max_visits` |
| --- | --- | --- |
| `distill_review -> distill` | `NEEDS_REWORK` | 2 |
| `distill_review -> scenario_review` | `APPROVED` | — |
| `scenario_review -> deliver` | `APPROVED` | — |
| `scenario_review -> distill` | `REVISE` (corrections required, sent back to the acceptance designer) | 2 |

After `APPROVED`, no edge leads the groups: the engine runs `deliver` once for the story, the
software engineer working the groups in the plan's order; `deliver` then leaves by its edge to
`deliver_review`.

### One designer per component <!-- #distill-by-component -->

When the brief a delivery bound gives its criteria to several components, `distill` runs once per component, one after the other, in the same working copy. A story on a single component, or without a brief, keeps one pass for the whole story.

| | |
| --- | --- |
| Components | those a criterion of the brief names and `skraft-config.json` lists, in the order of the brief, the back ends before the front ends (stack `react`) |
| Allowed writes | the tracking folder, the `src` and `tests` paths of that component and the files at its root, no other component's |
| Outputs | `test-plan-{slug}-<component>.md`, and `impl-plan-{slug}-<component>.md` beside it |
| Scenario numbers | one numbering for the story: the second component goes on after the first. A number of another component is refused (`<plan>: S<n> is a scenario of another component; number yours from S<m>`), and so is a row out of order |
| Walking skeleton | one per back end, on its first scenario, or its own exemption; a React front end has none. When the back end sets [`contractTesting`](./skraft-config.md), DELIVER adds its contract test, on its own Microcks |
| Commits | one red per component: `test(<story>): acceptance tests of <component>, S<m>–S<n>` |
| Review | `distill_review` and `scenario_review` run once, after the last component; the question lists every scenario, every red and every traced run |
| `NEEDS_REWORK` | sends back the components whose files or plans the findings cite, each with its own findings; a finding in no component goes to all of them |
| `REVISE` | sends every component back with the corrections |
| `blocked` | an instruction runs the blocked component again, then the ones left |

DELIVER then makes the groups of every component pass, in the order of the components, in one pass. A run whose component left `skraft-config.json` stops with `component-gone`.

### The `## Scenarios` table <!-- #scenarios -->

The test plan lists the scenarios in the order DELIVER builds them:

```text
## Scenarios

| # | Scenario | Component | Tags |
|---|---|---|---|
| S1 | Customer pays an order by card | api | @walking-skeleton @happy-path @AC-1 |
| S2 | Customer is refused an expired card | api | @error-case @AC-2 |

Walking skeleton exemption: none
```

| Rule | Refused with |
| --- | --- |
| a `## Scenarios` heading followed by a table with the columns `#`, `Scenario`, `Component`, `Tags` | `<plan> lists no scenario: write …` |
| ids `S1`, `S2`, … in row order | `<plan>: row <n> is not S<n>; number the scenarios S1, S2, … in the order DELIVER builds them` |
| a title on each row | `<plan>: S<n> has no title` |
| `Component`: a component name of `skraft-config.json` | `<plan>: S<n> names component "<c>", which is none of <components>` |

The engine reads nothing more of the table. Whether S1 alone is tagged `@walking-skeleton`, whether the
walking skeleton sits in a back-end component, whether an exemption (`library`, `refactoring`, `docs-only`) is valid and
borne out by the story's commits, and whether two rows share a title are judged by the `boundary-enforcement` (G8) and
`testability` (G6) lenses.

The implementation plan beside it (`impl-plan-…` for `test-plan-…`) groups the scenarios DELIVER
makes pass, in its order, under any heading; the table gives the order of work, and the story takes one green commit:

```text
| Group | Scenarios | Rule |
|---|---|---|
| 1 | S1, S2 | card payment |
| 2 | S3–S5 | expired cards |
```

The engine reads the table for DELIVER's order of work and refuses it only when a group names no scenario
(`<plan>: group <g> names no scenario`). That every scenario sits in exactly one group, none the test plan does not list,
S1 in the first group, is the `testability` lens's (G6).

A plan with no table holding the `Group` and `Scenarios` columns works one scenario per group.

Each failure sends the agent of the pass back with the line; after its last attempt, or two
attempts in a row refused the same way, the run asks the `blocked` question, and `STOP` ends it
with `scenarios`. Why the walking skeleton walks S1: [Walking Skeleton](../explanation/deep-dive/walking-skeleton.md).

## DELIVER <!-- #deliver -->

| Node | Kind | Role |
| --- | --- | --- |
| `deliver` | agent `software-engineer` | one dispatch per story: works each group of the implementation plan in plan order and commits one green for the whole story (a second one is refused, `green-split`); that green makes the walking skeleton pass too; after the last, the passes the review sends back, on the whole story. The engineer runs every gate of each component the story changed through `skraft_repl`; the engine journals the traced runs and the DELIVER review judges them ([Gates](./gates.md#command-gates)) |
| `deliver_review` | call `workflow="review"` | lenses `test-integrity`, `architecture-boundaries`, `cold-reader`, `quality-gates` (`when="delivery"`), `mock-fidelity` (`when="mock"`), `contract-fidelity` (`when="contract"`) |
| `visuals` | publication `playwright-visuals`, `when="frontend"` | commits the screenshots of the last traced e2e run (`gate('e2e', …)`) of each front end |

| | |
| --- | --- |
| Brief | the groups, in the order the engineer works them (`- <g> of <G> — S1 "<title>" (component <c>, tags …); …`); the commit of the acceptance tests DISTILL committed, the walking skeleton included (`<sha> "<subject>": <files>`), which the agent never changes (a wrong one, or one failing on a build or setup error: it stops `blocked`, naming it); one commit line, exactly: `<the test command of each component> && git add <each file you changed> && git commit -s -m "feat(<story>): S1–S<n> <the rules of the story>" -m "Refs: #<issue>"`. A pass the review sent back lists no group: only the acceptance tests it never changes, and the commit rules of the cycle |
| Declared output | `changes/{date}/change-log.md` |
| Evidence | `logs/runs/<step>-<visit>-<attempt>/runs.jsonl` and the logs of the traced runs, handed to the review; the journal's `evidence.checked` ([Gates](./gates.md#command-gates)); `visuals/<component>/e2e-<n>.log` |
| Allowed writes | the tracking folder, each component's `src` and `tests` paths, and the files at their roots; a change outside it is refused |
| Commits | `deliver`, the story's pass: one `feat(<story>): …` (or `fix`) for the whole story, whatever its subject names, chained to the test command as the brief writes it, for sh or PowerShell 7 and for Windows PowerShell 5.1; a second one is refused (`green-split`); no `test`, `refactor`, `style` or `perf` commit, the inner TDD loop staying uncommitted; no change to the acceptance tests or the walking skeleton outside the component's `src` paths; the engine runs no test ([Commits](./gates.md#commits)). `deliver` sent back by the review: each cycle one `feat` or `fix` holding its test and its code, no `test(<story>): …` commit of its own (`test-apart`, `green-without-test`), `refactor` allowed. A DELIVER journal of an earlier V2 alpha, one dispatch per group, is not resumed. Each conventional message ends with `Refs: #<issue>` and closes no issue; a change left uncommitted is refused (`uncommitted`) |
| Mutation | none: neither the pipeline nor the engine runs mutation; it is a recipe of the developer's session ([Run mutation](../how-to/run-mutation.md)) |

| Lens (`review`) | Gates |
| --- | --- |
| `test-integrity` | G7, G9; plus the G9 findings the engine reads in the patch (`test-integrity#patch`) |
| `architecture-boundaries` | G4, G5, G10 |
| `cold-reader` | G11 |
| `quality-gates` | Q1, Q2, Q3, Q4 |
| `mock-fidelity` | M1, M2, M3, M4 |
| `contract-fidelity` | K1, K2, K3, K4, K5 |

| Edge | Label | `max_visits` |
| --- | --- | --- |
| `deliver_review -> deliver` | `NEEDS_REWORK` | 2 |
| `deliver_review -> visuals` | `APPROVED` | — |

## PUBLISH <!-- #publish -->

| Node | Kind | Role |
| --- | --- | --- |
| `pr_writer` | agent `pr-writer` | the pull request prose |
| `publish` | publication `pull-request` | pushes the branch, opens or updates the pull request |

| | |
| --- | --- |
| Declared output | `details/{date}/pull-request-prose-{slug}.md`, pre-created from `pull-request-prose.<language>.template.md` (`en` or `fr`, the story's language) |
| Allowed writes | the tracking folder only |
| Engine check | a summary line of at most 72 characters, no empty section |
| Publication | with `publish.pullRequest` accepted: a draft pull request (unless `publish.draft: false`), described from the journal; without consent, a remote or `gh`: `pull-request.md` stays, and `skraft publish` opens it later |
| End | `run.finished` `completed`, reason `PUBLISH closed` |

## The design run <!-- #design-run -->

A design run ([`skraft design`](./cli.md), the `skraft_design` tool) designs the architecture of
one story, or of the open stories of an epic, and publishes documents only. Its journal opens
with the kind `design`, and it follows `workflows/design.skraft.dot`
(`.skraft/design.skraft.dot` when the working copy holds one) instead of the pipeline: the phases
RESEARCH, DESIGN and PUBLISH, with the agents, the lenses and the checks described above, and
what this section adds.

| Node | Kind | Role |
| --- | --- | --- |
| `contracts_location` | question `contracts-location` | where the contracts between the components live (OpenAPI, AsyncAPI, Arazzo): the line `Contracts: <folder>` of `AGENTS.md`, a folder relative to the working copy. The engine goes on itself when that line names one, or when the working copy holds a single component, whose contracts live in `docs/contracts/`; else it asks once, before any agent, writes the line and commits `AGENTS.md` (`docs(<run>): record where the contracts live`) |
| `research` | agent `solution-researcher` | the research. Before the architect is dispatched, with `publish.pullRequest` accepted, the engine keeps it in one comment of the issue the run started from, whose first line is `<!-- skraft:research:v1 -->`, and rewrites that comment when the research changed; it keeps it there too whenever the run waits on a person, a researcher that cannot go on included; the next design run of that issue is handed it as `plans/prior-research.md`. A comment the forge refuses ends the call `blocked` (`research-publication-failed`) |
| `design` | agent `solution-architect` | the stories of the pass: the shared documents, the ADRs, one brief per story |
| `blocked_stories` | question `architecture-blocked` | the stories the architect lists in `details/blocked-stories.json`; the engine answers `CONTINUE` itself when the list is empty |
| `open_questions` | question `architecture-questions` | in a CI run only (`--mode ci`), the open questions the architect lists in `details/open-questions.json`, each with its options and the option it assumed; the engine answers `NONE` itself when there are none, in a developer's run, or when they are the ones a person answered already |
| `design_review` | review | lenses `consistency`, `architecture-compliance`, `fitness` |
| `adr` | question `adr-ratification` | ratification of the `Proposed` ADRs |
| `architecture_pass` | question `architecture-pass`, which the engine answers itself | accounts for the stories of the pass (`architecture.pass-completed`) and hands the architect the next ones: `NEXT` while stories are left, else `COMPLETE`. Before it accounts for the last pass, it pins in each brief of the run the documents it cites and commits the briefs (`docs(<run>): pin the documents its briefs cite`); when Git refuses that commit, the node asks a person to fix the machine (`RETRY`, `ABORT`) |
| `concurrent_designs` | question `architecture-concurrent` | the other `design/*` branches of `origin` that change a bounded context the run changes |
| `pr_writer`, `publish` | as in [PUBLISH](#publish) | the pull request, titled `docs: …`, starting with `Refs #<issue>` and never `Closes` |

| | |
| --- | --- |
| Scope | `plans/architecture-scope.json`: the issue the run started from, its stories (each as the forge gave it: number, title, body, state, labels, `forge`, `repository`; and `bodySha256`, the SHA-256 of the body with `\r\n` read as `\n`) and the stories left out because they were closed |
| Pass | `plans/architecture-pass.json`: the stories the architect designs now, twenty at most. A pass is designed, reviewed and ratified before the next starts |
| Layout | `docs/architecture/context-map.md` (the map and its `## Glossary` table); `docs/architecture/contexts/<context>/tactical-design.md`; `docs/architecture/contexts/<context>/event-model/<slice>.md`; names in kebab-case. A document the repository held at the run's base keeps its path |
| Brief | one per story, `docs/architecture/runs/<run>/<issue>-<title in kebab-case>.md`: the line `<!-- skraft-architecture-brief:v1`, a JSON header, a line `-->`, then the story's design |
| Brief header | `version`, `1` as the architect writes it, `2` once the engine pinned its documents; `issue`, `forge`, `repository`, `bodySha256`, copied from the story's entry in the pass file; `components`, at least one, each once; `criteria`, at least one, each `{ id, components, adrs }` with a unique `id` and only components and ADRs the header lists; `adrs`, files `docs/adr/adr-<number>-*.md`; `documents`, Markdown files of `docs/architecture/`, `docs/adr/` or `docs/domain/event-model/`, and contracts (`.yaml`, `.yml` or `.json`) of the folder where the contracts live; `pins`, which only the engine writes, with `version` `2`: the SHA-256 of each file of `documents` as the working copy holds it when the last pass ends, `\r\n` read as `\n`. A brief with no document keeps `version` `1`; the ADRs of `adrs` are not pinned |
| Contracts | OpenAPI, AsyncAPI and Arazzo files in the folder the `contracts_location` node settled, one subfolder per component that provides one, an Arazzo journey at the top of the folder. The architect writes one for each call or event between components. It may write them there and nowhere else, whatever it changes in `AGENTS.md` during the run. A brief that cites one pins it: a delivery whose base branch holds another version waits for a new design. Contracts kept out of the working copy (`../shop-contracts`) are neither written, cited nor pinned by the run |
| Blocked stories | `details/blocked-stories.json`: one JSON array of `{ "issue": <number>, "reason": "<what a person must decide>" }`, `[]` when the architect designs every story of the pass. A listed story gets no brief |
| Engine checks | on top of [DESIGN](#design)'s, after each attempt of the architect: the blocked list reads and names stories of the pass only; each other story of the pass has exactly one brief; its header reads and bears the identity the run read; each component it cites is one `plans/components.json` lists, by root or name; `details/open-questions.json`, when the architect leaves it, is a JSON array whose questions each have a unique id, a story of the pass, a criterion, a question, at least two options with an id, a label and a consequence, and an assumption that is one of them; each document it cites is in the working copy, each contract in the folder where the contracts live, each contract the run changed is cited by one of its briefs, each ADR it cites is `Accepted` or `Proposed`; an architecture document the run created sits in the layout; a shared document the run changed names no story, issue nor acceptance criterion; the context map, when the run changed it, holds its `## Glossary` table |
| Pull request | under "Decisions applied": the stories the run left out, each with its reason, and each shared document past 15 KB, to split |

| Edge | Label | `max_visits` |
| --- | --- | --- |
| `blocked_stories -> design_review_lenses` | `CONTINUE` | — |
| `design_review -> design` | `NEEDS_REWORK` | 2 |
| `design_review -> adr` | `APPROVED` | — |
| `adr -> architecture_pass` | `RATIFIED` | — |
| `adr -> design` | `REJECTED` (reason required, sent back to the architect) | 1 |
| `architecture_pass -> design` | `NEXT` | 50 |
| `architecture_pass -> concurrent_designs` | `COMPLETE` | — |
| `concurrent_designs -> pr_writer` | `CONTINUE` | — |

The engine's brief to each agent adds these rules to the agent's own instructions, which are a
pipeline run's too. How to start one and answer it:
[Design the architecture before delivery](../how-to/design-the-architecture.md).

## The delivery run <!-- #delivery-run -->

A delivery run ([`skraft deliver`](./cli.md), the `skraft_deliver` tool) delivers one story on
the architecture a design run merged for it on the base branch, else on a light design of its
own, as one pull request. Its journal opens with the kind `delivery`, and it follows
`workflows/delivery.skraft.dot` (`.skraft/delivery.skraft.dot` when the working copy holds one,
[`skraft workflow eject delivery`](./cli.md)): the phases DESIGN, DISTILL, DELIVER and PUBLISH,
with the agents, the lenses and the checks of the pipeline from DISTILL on, and what this
section adds.

| Node | Kind | Role |
| --- | --- | --- |
| `architecture_mode` | question `architecture-mode`, which the engine answers itself | reads the base branch as `origin` holds it (`baseBranch`, else `main`): `BRIEF` binds the brief merged for the story and what it cites; `ABSENT`, with none, writes the light design's plan; `WAIT` when the delivery cannot rely on what it holds (below); `CHANGED` when the brief was designed on another body of the issue. A base branch Git cannot read asks the `environment` question |
| `architecture_refresh` | question `architecture-refresh` | the issue changed since its brief was designed: `KEEP` reads the base branch again and binds the brief, `REDESIGN` waits for a new design |
| `design_wait` | question `architecture-wait` | why the delivery waits for a design: `RESUME` reads the base branch again, `CONTINUE` delivers with a light design, `STOP` ends the run |
| `light_design` | agent `light-designer` | the brief of the story at the path its plan names, and an ADR only for a decision that deserves one |
| `light_design_review` | question `light-design-review` | asked when the light design wrote an ADR, assumed something or goes beyond a light design; the engine answers `APPROVED` itself otherwise |
| `distill` … `publish` | as in the pipeline | before the pull request, the engine retires the brief from the branch (below); the pull request is titled `feat: … (#<issue>)` and closes the issue on the default branch |

| | |
| --- | --- |
| Binding | the brief and each document it cites, as the base branch holds them, kept under `architecture/` of the tracking folder, and `architecture/context.json` (`version`, `mode` `merged`, `light` or `absent`, `sha`, `brief`, `documents`: each `{ source, snapshot }`). Each agent whose inputs list it is told how to read it, and so is each lens of the run's reviews |
| Waits for a design | several briefs name the story; its brief has an invalid header, or names another issue, repository or forge; a document it cites is missing; an ADR it cites is not `Accepted`; a document it pins changed since the design (`<path> changed on the merged base since the design; design the story again before delivery.`); the working copy or a `design/*` branch holds a brief of the story the base branch does not (at most 100 designs read); after a wait, no brief at all. Each is told in the `architecture-wait` question |
| Light design plan | `plans/light-design.json`: `issue`, `forge`, `repository`, `bodySha256`, `brief` (`docs/architecture/runs/<run>/<issue>-<title in kebab-case>.md`), `components` (`name`, `root`, `stack`) |
| Light brief checks | after each attempt of the light designer, failure code `light-brief`: a brief at the plan's path that reads and bears the plan's identity; components `skraft-config.json` declares, by name or root; each document it cites in the working copy, each contract it cites in the folder where the contracts live; each ADR it cites `Accepted` or a `Proposed` one the run wrote; each ADR the run wrote cited; no ADR number an open design branch gives another ADR; no other file under `docs/architecture/`. Write scope: `docs/adr`, `docs/architecture/runs` |
| Beyond a light design | an ADR that supersedes or amends another; a bounded context marked `(new)` under `## Context`; more than 2 ADRs, 8 acceptance criteria, 3 components, 2 bounded contexts or 6 use cases (`## Use cases`). The review names each, and each item of `## Assumptions`, as many whole items as fit in 1500 characters |
| Brief retired | before the pull request, the engine removes the brief it bound from the branch in one commit, `docs(<run>): retire the architecture brief this story delivers` (`architecture.retired`); the documents it cites stay. A branch that no longer holds it publishes as it is; a removal Git refuses asks the `environment` question |

| Edge | Label | `max_visits` |
| --- | --- | --- |
| `architecture_mode -> distill` | `BRIEF` | — |
| `architecture_mode -> light_design` | `ABSENT` | — |
| `architecture_mode -> design_wait` | `WAIT` | — |
| `architecture_mode -> architecture_refresh` | `CHANGED` | — |
| `architecture_refresh -> architecture_mode` | `KEEP` | 50 |
| `architecture_refresh -> design_wait` | `REDESIGN` | — |
| `design_wait -> architecture_mode` | `RESUME` | 50 |
| `design_wait -> light_design` | `CONTINUE` | — |
| `light_design_review -> distill` | `APPROVED` | — |
| `light_design_review -> light_design` | `REVISE` (reason required, sent back to the light designer) | 2 |
| `light_design_review -> design_wait` | `DESIGN` | 2 |

How to start one and answer it: [Deliver a story](../how-to/deliver-a-story.md).

## Questions to a human <!-- #human-questions -->

| Question | Asked by | Options | Refusal (reason required) | Header |
| --- | --- | --- | --- | --- |
| `adr-ratification` | node `adr` | `RATIFIED`, `REJECTED` | `REJECTED` | `ADR` |
| `scenario-review` | node `scenario_review` | `APPROVED`, `REVISE` | `REVISE` | `Scenarios` |
| `contracts-location` | node `contracts_location` of a design run, before any agent, when the working copy holds several components and `AGENTS.md` does not say where their contracts live | `BESIDE` (`docs/contracts/`, beside `docs/architecture/`), a folder relative to the working copy (`../shop-contracts`, a repository of the contracts cloned beside this one), `STOP` | — | `Contracts` |
| `architecture-blocked` | node `blocked_stories` of a design run, before any review, when the architect lists stories it cannot design before a person decides something; its text names each story and the architect's reason | `CONTINUE` (the run goes on without them; they are designed by a later run, once refined), `REFRESH` (the run takes the base branch again and designs them again, [below](#refresh)), `STOP` | — | `Stories` |
| `architecture-questions` | node `open_questions` of a CI design run, before any review, when the architect left open questions | the answers, one per question by its id (an option or the person's own words; in a comment, one line per question `Q1: B`), which run the design once again with them (`ANSWERED`); a reply in the person's own words is read by the `reply-interpreter` agent when the run resumes, and answers only when it answers every question; `STOP` | — | `Questions` |
| `architecture-concurrent` | node `concurrent_designs` of a design run, once every story is designed and before the pull request is written, when another `design/*` branch of `origin` changes a bounded context (a folder of `docs/architecture/contexts/`) the run changes too; its text names each such branch and those contexts. A branch already merged into the base branch changes nothing, and a design that changes no bounded context asks `origin` nothing | `CONTINUE` (the design is published beside them), `STOP` (the run ends, to design again once they are merged) | — | `Concurrent` |
| `architecture-refresh` | node `architecture_refresh` of a delivery run, when the brief merged for the story was designed on another body of its issue; a `KEEP` holds for the reading of the base branch that follows it only | `KEEP`, `REDESIGN` | — | `Issue` |
| `architecture-wait` | node `design_wait` of a delivery run, naming why the delivery cannot rely on what the base branch holds, or that a person asked for a design | `RESUME`, `CONTINUE`, `STOP` | — | `Design` |
| `light-design-review` | node `light_design_review` of a delivery run, naming the brief, each ADR the light design wrote with its decision, what it assumed and what takes it beyond a light design | `APPROVED` (ratifies its ADRs, binds the brief), `REVISE`, `DESIGN` (waits for a design run), `STOP` | `REVISE` | `Light design` |
| `environment` | the engine, when a step cannot run on the machine or with what `skraft-config.json` gives it; its text names the cause and the log ([causes](./run-journal.md#environment-question)) | `RETRY`, `ABORT` | — | `Environment` |
| `blocked` | the engine, when an agent answers `blocked`, an agent is refused the same way on two attempts in a row or on its last attempt, a loop reaches its `max_visits` or a lens answers `inconclusive` | an instruction, or `STOP`; in a design run, `REFRESH` too, unless a review reached its ceiling ([below](#refresh)) | — | `Blocked` |
| `review-consent` | `skraft review --pr --publish` | `ACCEPTED`, `DECLINED` | — | `PR comment` |

No run asks for a publication consent: `/skraft-init` settles them before any run, in
`skraft-config.json` (`publish.pullRequest`, `publish.visuals`, each with the version of the
question it answers under `publish.questionVersions`). A run whose workflow publishes is refused
before its first agent while a consent it needs is unanswered, or answers an earlier version of
its question; `publish.visuals` is needed only when a component is a front end. Keys, answers and
journal: [Tracking folder and journal](./run-journal.md#human-questions).

### `REFRESH` in a design run <!-- #refresh -->

`REFRESH` answers a design run that waits on what the base branch now holds: a
component, a configuration, a document merged since the run left it. Its `blocked` question
offers it, and so does `architecture-blocked`, which leaves no story out on that answer. The engine fetches the base
branch (`baseBranch`, else `main`) from `origin` and merges it into the run's branch (a
fast-forward, else a commit `chore(<run>): take the base branch as it is now`), reads
`skraft-config.json` again, lists the components again, journals `run.refreshed` and designs
again from the first step of the workflow, each step on a new pass, in the same run and on the
same branch. A merge that stops on a conflict is undone and asks a new `blocked` question: merge
the base branch yourself, then answer `REFRESH` again, give an instruction or `STOP`; on
`architecture-blocked` it asks the `environment` question instead: merge the base branch
yourself, then answer `RETRY`. Until its node is worked again, the step of an
`architecture-blocked` question answered `REFRESH` shows the outcome `refreshed` in the run
report. A base
branch `origin` does not give, a merge Git does not start, a branch other than the run's checked
out or a configuration that no longer reads end the call (`architecture-repository-unavailable`,
`config-invalid`) with nothing journaled: the next `skraft next` takes the base branch again.

## See also <!-- #see-also -->

- [The SKRAFT pipeline](../explanation/pipeline/index.mdx)
- [The DOT workflow](./workflow-dot.mdx)
- [Gates](./gates.md)
- [Tracking folder and journal](./run-journal.md)
- [Agent and skill catalogue](pathname:///dashboard/)

Terms to know: **phase**, **lens**, **gate**, **ADR**, **DoR** — see the
[glossary](./glossary.md).
