# Changelog

Toutes les modifications notables de ce projet sont documentées ici.
Format basé sur [Conventional Commits](https://www.conventionalcommits.org/) — versionnage [SemVer](https://semver.org/).

## [2.0.3](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.2...v2.0.3) (2027-01-01)

### 🐛 Bug Fixes

* **agents:** keep scenario numbers out of the .feature titles ([dba9aea](https://github.com/SebastienDegodez/skraft-plugin/commit/dba9aea5c02f1704dca828ffa72f0f32447566bb))

## [2.0.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.1...v2.0.2) (2026-12-31)

### 🐛 Bug Fixes

* **skraft-framework:** accept a test already green before the code as a proven guard ([#713](https://github.com/SebastienDegodez/skraft-plugin/issues/713)) ([34c1999](https://github.com/SebastienDegodez/skraft-plugin/commit/34c1999adfb58270bbef592cca2307dd5c6646c4))

### 📝 Documentation

* describe the proven guard in the released 2.x handbook ([46f9158](https://github.com/SebastienDegodez/skraft-plugin/commit/46f915893256365dc2cf52da6c5063de0fb3c783))

## [2.0.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0...v2.0.1) (2026-12-24)

### 🐛 Bug Fixes

* **agents:** skip a mandatory skill only on the line that shows its preload ([34b532c](https://github.com/SebastienDegodez/skraft-plugin/commit/34b532c599ea49219237ec658ea4376d41c875b9))

### ⚡ Performance

* **agents:** load a preloaded skill once and group independent calls in one turn ([05390ec](https://github.com/SebastienDegodez/skraft-plugin/commit/05390ece31f3b1c7ffd3fba5fcd13eff6eabdf21)), closes [#211](https://github.com/SebastienDegodez/skraft-plugin/issues/211)

# [2.0.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.18.2...v2.0.0) (2026-12-24)

**skraft 2 replaces the v1 orchestration with a tested engine.** The pipeline keeps its four phases, RESEARCH → DESIGN → DISTILL → DELIVER, and ends with a pull request. You can run them in one go, or design first and deliver later. What changes is who runs it: a program decides every step, the same one under Claude Code, GitHub Copilot CLI and VS Code, and the agents do the work.

![The skraft canvas in Copilot at the end of a run: 13 steps out of 13, five phases closed, each with its agent and its review lenses](https://github.com/SebastienDegodez/skraft-plugin/raw/v2.0.0/docs/website/static/img/screenshots/shared/pipeline-canvas-done.png)

_Screenshots come from the handbook and were taken during the alphas: a step may since have moved._

> [!IMPORTANT]
> Coming from v1? Go to [Upgrade from v1](#upgrade-from-v1): one command converts your configuration and your runs in progress.

**Contents:** [Why a v2](#why-a-v2) · [The pipeline](#the-pipeline) · [Before the code](#before-the-code-the-backlog) · [Legacy code](#legacy-code) · [Skills](#skills) · [Breaking changes](#breaking-changes) · [Upgrade from v1](#upgrade-from-v1) · [Known limits](#known-limits)

## Why a v2

In v1 the method lived in the agents' instructions and in hooks. Each model applied it its own way, each host ran the hooks differently, and a run could take 8 hours on a near-empty .NET project under VS Code.

| | v1 | v2 |
|---|---|---|
| Who decides the next step | The orchestrator agent | The engine, a tested program |
| What runs on each tool call | Command hooks | Nothing |
| Who starts an agent | Other agents too | Only the host's driver |
| Who gives the review verdict | One reviewer agent per phase | The engine, from isolated lenses and a refuter |
| Where the state lives | `state.json` | `events.jsonl`, a chained and signed journal |
| What describes your project | Guessed from the repository | Components and commands in `skraft-config.json` |

## The pipeline

### One run, or one per part

You no longer have to run everything at once. A story can be split into two runs, each with its own pull request:

| You start | It runs | It ends with |
|---|---|---|
| `/skraft-design <issue>` | RESEARCH, DESIGN, PUBLISH | A pull request of documents: the architecture and its ADRs |
| `/skraft-deliver <issue>` | DISTILL, DELIVER, PUBLISH | A pull request of tests and code |
| `/skraft <slug>` | Every phase, PUBLISH included | One pull request with everything |

The team can review the architecture before any code exists, and `/skraft-design` also takes a whole epic. A delivery starts from the merged design, or writes a light one when there is none.

### One workflow you can read and change

The workflow is a graph shipped with the plugin. `skraft workflow eject` copies it into your repository, where you can add an agent, a lens or a question. Reviews stay mandatory.

| Phase | Who works | Who reviews |
|---|---|---|
| RESEARCH | `solution-researcher` | |
| DESIGN | `solution-architect` | consistency, architecture compliance, fitness, then you ratify the ADRs |
| DISTILL | `acceptance-designer` | coverage, business alignment, testability, boundary enforcement, then you approve the scenarios |
| DELIVER | `software-engineer` | test integrity, architecture boundaries, cold reader, quality gates, and mock and contract fidelity when they apply |
| PUBLISH | `pr-writer`, then the engine | |

A phase sent back by its review returns at most twice. When a run is blocked or needs a decision, it asks you and resumes where it stopped.

### Reviews computed in code

Each lens looks at one concern and sees nothing of the others. A refuter then checks the findings that would block, and the engine computes the verdict.

`/skraft review <number>` runs the same review on any pull request, from skraft or not, on GitHub or Azure Repos. From a terminal or under VS Code, type `skraft review --pr <number>`. With `--publish`, it keeps the verdict in one comment.

![A review comment on a pull request: verdict NEEDS_REWORK, two findings to address with their file and line, four findings refuted](https://github.com/SebastienDegodez/skraft-plugin/raw/v2.0.0/docs/website/static/img/screenshots/shared/github-pr-review-comment.png)

### A journal you can audit

Every step, review and human decision is one line of `events.jsonl`, chained to the line before and signed. A hand edit breaks the chain, and the engine says so. The same journal lets a run resume after an interruption.

![The Journal tab of the canvas: hash chain intact, one row per step, and the two human decisions highlighted](https://github.com/SebastienDegodez/skraft-plugin/raw/v2.0.0/docs/website/static/img/screenshots/shared/pipeline-canvas-journal.png)

### Your commands, traced

`skraft init` detects your components in .NET, Java, Python, TypeScript, JavaScript and React. You write their build, format, lint, test, architecture and coverage commands. The agents run them through `skraft_repl`, which keeps a signed trace of each run, and the quality-gates lens judges those traces.

### A pull request at the end

Every run ends with the PUBLISH phase. An agent of its own, `pr-writer`, writes what changes, why and what is left out; the engine adds the proof from the journal and, with your consent, asked once per repository, opens a draft pull request. If it could not be opened, `skraft publish` does it later.

The pull request of a delivery holds what changed and why, the test plan, the result of each scenario and the front end's screenshots in light and dark. The story's issue gets one progress comment.

![A draft pull request opened by skraft on GitHub: what changes, layer by layer, then why, with the story it closes](https://github.com/SebastienDegodez/skraft-plugin/raw/v2.0.0/docs/website/static/img/screenshots/shared/github-pr-published.png)

### Runs in CI

`skraft ci install` adds the design and the delivery as GitHub Actions workflows. They ask their questions in issue comments and resume on your reply.

### Models by role

Each agent belongs to a model family, from economical for the lenses to stronger for planning. Choose the model and the effort of each family per host, for the team or for yourself, and check the result with `skraft doctor`.

## Before the code: the backlog

`skraft-backlog` turns a PRD into epics and stories, and refines the issues you already have.

- It reads the PRD as it was written, by skraft, HVE, BMad or by hand, and never rewrites it.
- You approve the epics, then the stories. Each story is reviewed against INVEST and the Definition of Ready.
- It publishes to GitHub Issues or Azure Boards, without duplicates.
- On GitHub, the `skraft:prd-slicer` label on an issue starts the slicing in a workflow and asks its questions in a comment.

![The backlog canvas: 2 epics and 4 stories, with ready, held back and refused stories and their points](https://github.com/SebastienDegodez/skraft-plugin/raw/v2.0.0/docs/website/static/img/screenshots/en/backlog-canvas-progress.png)

`/skraft-refine <issue>` answers in one comment: ready or not, the size, what is missing and the proposed story.

![A refinement comment on an issue: 3 points, Definition of Ready 3 out of 8, and what keeps the story from being ready](https://github.com/SebastienDegodez/skraft-plugin/raw/v2.0.0/docs/website/static/img/screenshots/en/github-refine-comment.png)

## Legacy code

`skraft-brownfield` is now a plugin of its own, with three agents to call in order:

1. `brownfield-analyst` describes the system and drafts its PRD.
2. `brownfield-harness-builder` pins today's behaviour under tests, bugs included.
3. `brownfield-refactorer` changes the code step by step, with the Mikado Method or a Strangler Fig.

## Skills

**New**
- `accessible-ui-tests`: UI tests, in React Testing Library or Playwright, find elements by role and accessible name. When one is not found, the markup is fixed, not the test. Each fix cites its criterion of the RGAA 4.1.2, the French accessibility standard: names, labels, headings, errors, status messages, keyboard, language and page title.
- `clean-architecture-typescript`: a Node and TypeScript back end.
- `prune-tests`: find the tests that no longer earn their place.
- `contract-testing-java`: check that a Spring Boot service honours its OpenAPI or AsyncAPI contract.
- `mocking-inprocess-java` and `mocking-microcks-java`.
- `github-forge-writes` and `azure-devops-forge-writes`: the only way an agent writes to your forge.

**Contract testing and mocks, checked against a real Microcks**
- One Microcks ensemble is shared by the mocks and the contract tests, in .NET and in Java, with or without Kafka.
- The examples and dispatchers the skills teach now load in Microcks. JavaScript replaces Groovy, which the native image cannot run.
- The contract can live in another repository, even a private one.
- No version is hard-coded: the skills say how to find the latest. Microcks needs its native image, 1.16.0 or later.

**Stricter**
- An ADR states one decision, ranks its drivers and says how it is confirmed. What the project already decides gets no ADR.
- A use case never depends on another use case, in every language.
- In .NET, only domain repositories may be asynchronous in the core, and a folder layout is now described for it.
- The researcher reads official pages and says what each finding rests on.

## Breaking changes

| v1 | v2 | What to do |
|---|---|---|
| Hooks, and the state and artifact command line | The engine | Remove any script of yours that calls them |
| `state.json` | `events.jsonl` | `skraft migrate` converts the runs in progress |
| `trackingLayout`, `observability`, `depthTier` in `skraft-config.json` | `components`: root, stack, paths, commands | `skraft migrate`, then write your commands |
| Brownfield agents and skills inside `skraft` | The `skraft-brownfield` plugin | Install it if you use them |
| `acceptance-designer-reviewer`, `solution-architect-reviewer`, `software-engineer-reviewer` | One lens per concern, plus `finding-refuter` | Update any reference to them |
| `contract-testing-worker`, `mock-integration-worker` | Removed: no agent starts another | Update any reference to them |
| Skills `adr-eligibility-gate`, `contract-testing-roster`, `github-publication`, `mutation-testing`, `qa-reporting`, `quality-gates-evidence-contract`, `resolving-stack-commands` | Removed: the engine or another skill does their work | Drop them from your own agents |

## Upgrade from v1

You need Node 22 or later. Commit your work first: the configuration is rewritten in place.

1. Update the `skraft` plugin in your host. Install `skraft-brownfield` if you use it.
2. At the root of your repository, look at what would change, then convert:

   ```console
   $ skraft migrate --dry-run
   $ skraft migrate
   ```

3. Run `/skraft-init` in your host to settle the commands, the models and the publication consent.
4. Check with `skraft doctor`.
5. Resume a migrated run with `skraft init <slug>`, then from your host.

`skraft` is short for `node "<plugin folder>/engine/drivers/cli/skraft.mjs"`. `state.json` is never changed. The [migration guide](https://github.com/SebastienDegodez/skraft-plugin/blob/v2.0.0/docs/website/docs/how-to/migrate-from-v1.md) explains each message and how to fix it.

New to skraft? Start with the [first run tutorial](https://github.com/SebastienDegodez/skraft-plugin/blob/v2.0.0/docs/website/docs/tutorials/getting-started.md).

## Known limits

- The Microcks code of the .NET and Java skills was run for real; the Python one was not.
- Under VS Code, a full engineering run is tested on a simulated host, not yet on a real one.
- Runs in CI need GitHub: on Azure DevOps, an answer in a comment is not read.
- Turning a whole PRD into a backlog from your editor needs Copilot CLI.
- Mutation testing is not part of the pipeline. Run it on your branch when you want, with the `skraft-mutation` skill.

**Every change, alpha by alpha:** [CHANGELOG.md](https://github.com/SebastienDegodez/skraft-plugin/blob/v2.0.0/CHANGELOG.md).

## [2.0.0-alpha.126](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.125...v2.0.0-alpha.126) (2026-12-24)

### 🐛 Bug Fixes

* **skills:** make contract-testing work with a real Microcks, on Spring Boot and .NET ([#696](https://github.com/SebastienDegodez/skraft-plugin/issues/696)) ([deee1d6](https://github.com/SebastienDegodez/skraft-plugin/commit/deee1d6e109a3c5edfe5e09142bdc769d9c48053))

### 📝 Documentation

* **skills:** folder-layout convention for the .NET core and its architecture guards ([#682](https://github.com/SebastienDegodez/skraft-plugin/issues/682)) ([c7b8bc0](https://github.com/SebastienDegodez/skraft-plugin/commit/c7b8bc0f42b473c7123e16a2a4584b258081ece5))

## [2.0.0-alpha.125](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.124...v2.0.0-alpha.125) (2026-12-22)

### ✨ Features

* **skills:** accessible UI tests, by role and name (RGAA) ([#695](https://github.com/SebastienDegodez/skraft-plugin/issues/695)) ([17a1531](https://github.com/SebastienDegodez/skraft-plugin/commit/17a1531eaeaf7cdfa99f8c9e86c2f2f05b261dd0))

## [2.0.0-alpha.124](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.123...v2.0.0-alpha.124) (2026-12-21)

### ✨ Features

* **agents:** sourced research, ADRs with ranked drivers and confirmation, shorter architect ([#694](https://github.com/SebastienDegodez/skraft-plugin/issues/694)) ([660e0ea](https://github.com/SebastienDegodez/skraft-plugin/commit/660e0ea98f0e6eb78fc5f6bff723c1a9b086e86f)), closes [#655](https://github.com/SebastienDegodez/skraft-plugin/issues/655) [#649](https://github.com/SebastienDegodez/skraft-plugin/issues/649)

## [2.0.0-alpha.123](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.122...v2.0.0-alpha.123) (2026-12-13)

### ✨ Features

* **skills:** only domain repositories may be async in clean-architecture-dotnet ([#689](https://github.com/SebastienDegodez/skraft-plugin/issues/689)) ([e7f795c](https://github.com/SebastienDegodez/skraft-plugin/commit/e7f795c67e24211ab9edc46bb7c0c0ddab855bab))

## [2.0.0-alpha.122](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.121...v2.0.0-alpha.122) (2026-12-13)

### ✨ Features

* **skills:** forbid a use case that takes a use case, in every language ([#688](https://github.com/SebastienDegodez/skraft-plugin/issues/688)) ([3d709d7](https://github.com/SebastienDegodez/skraft-plugin/commit/3d709d759a396bbb76ca8b1facc4febcc219ace8))

### 📝 Documentation

* **backlog:** add a product owner page for slicing a PRD ([#687](https://github.com/SebastienDegodez/skraft-plugin/issues/687)) ([39a10d5](https://github.com/SebastienDegodez/skraft-plugin/commit/39a10d588797d72766b6432858bb5c2226ca4d37))

## [2.0.0-alpha.121](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.120...v2.0.0-alpha.121) (2026-12-07)

### 🐛 Bug Fixes

* **engine:** create the light brief's folder before the light designer starts ([#685](https://github.com/SebastienDegodez/skraft-plugin/issues/685)) ([074af7a](https://github.com/SebastienDegodez/skraft-plugin/commit/074af7ae96d72fbe997c4af6f38acc6018ecb32a)), closes [#498](https://github.com/SebastienDegodez/skraft-plugin/issues/498)

## [2.0.0-alpha.120](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.119...v2.0.0-alpha.120) (2026-12-07)

### 🐛 Bug Fixes

* **agents:** grant light designer terminal access ([#684](https://github.com/SebastienDegodez/skraft-plugin/issues/684)) ([7ee3eba](https://github.com/SebastienDegodez/skraft-plugin/commit/7ee3eba60b5bb200b98908a64bb0a24d2c414b8e))

## [2.0.0-alpha.119](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.118...v2.0.0-alpha.119) (2026-12-06)

### ✨ Features

* **engine:** design and deliver stories from skraft-framework, interactively and in CI ([#681](https://github.com/SebastienDegodez/skraft-plugin/issues/681)) ([0f6c8eb](https://github.com/SebastienDegodez/skraft-plugin/commit/0f6c8ebf0d9e0b3aec845354f8ec8c20cd68dcd5)), closes [#621](https://github.com/SebastienDegodez/skraft-plugin/issues/621) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#1](https://github.com/SebastienDegodez/skraft-plugin/issues/1) [#669](https://github.com/SebastienDegodez/skraft-plugin/issues/669) [#669](https://github.com/SebastienDegodez/skraft-plugin/issues/669) [#621](https://github.com/SebastienDegodez/skraft-plugin/issues/621) [#621](https://github.com/SebastienDegodez/skraft-plugin/issues/621) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#669](https://github.com/SebastienDegodez/skraft-plugin/issues/669) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#42](https://github.com/SebastienDegodez/skraft-plugin/issues/42) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#2](https://github.com/SebastienDegodez/skraft-plugin/issues/2) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662) [#662](https://github.com/SebastienDegodez/skraft-plugin/issues/662)

## [2.0.0-alpha.118](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.117...v2.0.0-alpha.118) (2026-12-01)

### ✨ Features

* **skraft-backlog:** prd-slicer cuts one epic per run, shared component for GitHub Enterprise ([#680](https://github.com/SebastienDegodez/skraft-plugin/issues/680)) ([d422ff1](https://github.com/SebastienDegodez/skraft-plugin/commit/d422ff1e0209d981a27fcba521119d2cf2b81571)), closes [#677](https://github.com/SebastienDegodez/skraft-plugin/issues/677)

## [2.0.0-alpha.117](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.116...v2.0.0-alpha.117) (2026-11-30)

### ♻️ Refactoring

* **pre-push:** improve comments for clarity on commit checks ([ebb7d0e](https://github.com/SebastienDegodez/skraft-plugin/commit/ebb7d0e18b6221532835f4e23c951c53c04c2010))
* **tests:** remove obsolete test for DISCOVER / DISCUSS phases in layer separation ([984b6e4](https://github.com/SebastienDegodez/skraft-plugin/commit/984b6e47f300dc771550d16de79c204f980964d4))
* **tests:** remove obsolete tests for native Claude agent and acceptance review skills ([bd4b047](https://github.com/SebastienDegodez/skraft-plugin/commit/bd4b047133e36abca5608fe519fac27614421d19))

## [2.0.0-alpha.116](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.115...v2.0.0-alpha.116) (2026-11-29)

### ✨ Features

* **local-ci:** enhance pre-push hook and local CI logic to handle changed files and ranges ([5204184](https://github.com/SebastienDegodez/skraft-plugin/commit/52041849cc427da5f0b8628510e37f33ab183ef4))

### ♻️ Refactoring

* **tests:** remove LoyaltyDiscountAcceptanceTests as they are no longer needed ([ce612eb](https://github.com/SebastienDegodez/skraft-plugin/commit/ce612ebe045a842cfe9333c22dfd882971314070))

## [2.0.0-alpha.115](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.114...v2.0.0-alpha.115) (2026-11-29)

### ⚡ Performance

* **skraft-framework:** each DISTILL lens loads the shared criteria and a skill of its own gates ([#659](https://github.com/SebastienDegodez/skraft-plugin/issues/659)) ([d7cc9c4](https://github.com/SebastienDegodez/skraft-plugin/commit/d7cc9c40d2309d41b4ebe2cc4150c8ca750b4845)), closes [#543](https://github.com/SebastienDegodez/skraft-plugin/issues/543)

## [2.0.0-alpha.114](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.113...v2.0.0-alpha.114) (2026-11-27)

### ✨ Features

* **backlog:** skraft-prd-slicer, a GitHub Agentic Workflow that slices the PRD of an issue ([#679](https://github.com/SebastienDegodez/skraft-plugin/issues/679)) ([aa4406c](https://github.com/SebastienDegodez/skraft-plugin/commit/aa4406c6c39a8df86dd36acefb7d8fb7943ebcd4))

## [2.0.0-alpha.113](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.112...v2.0.0-alpha.113) (2026-11-27)

### ✨ Features

* **backlog:** take a context beside the PRD and follow the cut it imposes ([#678](https://github.com/SebastienDegodez/skraft-plugin/issues/678)) ([0165221](https://github.com/SebastienDegodez/skraft-plugin/commit/0165221884b26cc9733e0e2ecf10084c78d9054e))

## [2.0.0-alpha.112](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.111...v2.0.0-alpha.112) (2026-11-27)

### ✨ Features

* **backlog:** read any PRD as written, slice in two levels, publish to Azure Boards ([#677](https://github.com/SebastienDegodez/skraft-plugin/issues/677)) ([ba5f5f0](https://github.com/SebastienDegodez/skraft-plugin/commit/ba5f5f0828bf8d9b58ff88b01bd24d37c7757741))

## [2.0.0-alpha.111](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.110...v2.0.0-alpha.111) (2026-11-26)

### ✨ Features

* **reporting:** the QA report holds no red commit ([#674](https://github.com/SebastienDegodez/skraft-plugin/issues/674)) ([34d168e](https://github.com/SebastienDegodez/skraft-plugin/commit/34d168e081d0a1b2742e906e0f9db9bf6e90a3df)), closes [#648](https://github.com/SebastienDegodez/skraft-plugin/issues/648) [#648](https://github.com/SebastienDegodez/skraft-plugin/issues/648) [#647](https://github.com/SebastienDegodez/skraft-plugin/issues/647)

## [2.0.0-alpha.110](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.109...v2.0.0-alpha.110) (2026-11-26)

### 🐛 Bug Fixes

* **repl:** Windows behaves as macOS — a stopped kernel is gone, paths have one separator, CI jobs stop after their time ([#675](https://github.com/SebastienDegodez/skraft-plugin/issues/675)) ([1719481](https://github.com/SebastienDegodez/skraft-plugin/commit/1719481c8ae1707a7ed832a110bbe43a08afecd9)), closes [#647](https://github.com/SebastienDegodez/skraft-plugin/issues/647)

## [2.0.0-alpha.109](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.108...v2.0.0-alpha.109) (2026-11-23)

### 🐛 Bug Fixes

* **engine:** the local CI names the installs a fresh checkout lacks, and absent is described as the brief gives it ([#650](https://github.com/SebastienDegodez/skraft-plugin/issues/650)) ([fbf837e](https://github.com/SebastienDegodez/skraft-plugin/commit/fbf837e31bf061f9882c5515fc35b2953548a302)), closes [#647](https://github.com/SebastienDegodez/skraft-plugin/issues/647)

## [2.0.0-alpha.108](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.107...v2.0.0-alpha.108) (2026-11-22)

### ⚠ BREAKING CHANGES

* **engine:** skraft init --mutation and the mutation argument of skraft_init are removed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine)!: init detects stack, root and paths and writes no command

The engine holds no command line of any stack: they break when a tool or
a version changes. init writes each component with its stack and paths
and an empty commands object; the developer's commands come from
/skraft-init.
* **engine:** skraft init no longer proposes build, test, lint, format or mutation commands.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* refactor(engine): remove the commit-replay port and its Git adapter

Nothing starts a commit replay any more: the port, its Git worktree adapter, their wiring in the Node adapters and the Claude Code mod driver, their tests and the hand-written replay double go.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): the pull request and the QA report list the reds without a replay exit code

The RED evidence table of the pull request and the TDD red commits of the QA report show the commit and its subject: no replay ran, so no exit code is shown. A red commit the rules refused stays out of both.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(config): tdd.replay is gone

No command replays a commit, so the configuration has nothing to choose: ReplayMode, its reader and both schemas go, and a leftover tdd key in a file is ignored without a word. The V1 migration no longer counts tdd among the keys V2 holds.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(agents): remove the replay judge

The engine replays no commit, so no agent judges a replay: both descriptors, the manifest entry, the baseline pair, the model-assignment default, the Vally real-agent suite and the executor's allowlist entry go.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): the scenario review tells the groups DELIVER makes pass in one pass

The question says DELIVER makes the groups pass in one pass, one commit per group, in the plan's order; names the commit of the acceptance tests, tells the human that skraft does not run them, and gives the designer's run log to read: the review is where a red that fails on its own assertion is checked.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine)!: the story's passes follow the agents' roles; each="scenario" is gone
* **engine:** each="scenario" is refused in a workflow. The engine dispatches the acceptance designer once and the software engineer once per story, whatever the node is named: the scenario review needs the node that writes the scenarios and the node that delivers them. The plugin's workflow drops both attributes; remove them from an ejected workflow (skraft workflow diff shows the plugin's).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): DELIVER makes every group of the story pass in one dispatch

The software engineer is dispatched once per story and makes the groups of the implementation plan pass itself, in the plan's order: the brief lists every group with its test command and the exact commit of each, the walking skeleton and the reds DISTILL committed (every plan's, a REVISE included) are files no green changes, and the verdicts are at least one green, at most one per remaining group, each subject naming its group (green-out-of-order, green-beyond-groups). A pass after the story is delivered (the gates or the review sent it back) keeps the TDD cycle rules and the immutable acceptance tests. A visit a human reopened after a block counts the greens committed since the node's first visit.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine)!: doctor checks each command parses and no longer looks its program up on the PATH

Without --run a command is parsed and shown as written; with --run it
runs as parsed, and a program that does not start fails with a fixed
reason naming the component and the command.
* **engine:** doctor no longer reports where a command's program is found.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs: the scenario review text in the tutorial is the engine's, word for word

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine)!: start a command's program as written

The engine no longer replaces python by a virtual environment's
interpreter or python3: a program starts as the developer wrote it, in
the gates, the replays and doctor --run. A program that does not start
is named in a fixed reason.
* **engine:** python is no longer resolved from .venv or python3; write the interpreter the machine needs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(skills): skraft-init proposes the commands, init writes none

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs: the engine holds no stack command line

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): a person's commit never counts as the engineer's on a reopened delivery

A delivery pass reopened after a block counts the commits the earlier visits' attempts made (a blocked attempt records its commits now), plus its own: a commit made while the run waited is judged by no rule. The reopened brief tells the groups that already have a green and lists no commit line for them. A journal written by the engine that delivered one group per pass, stopped between two groups, is refused at its resume with a fixed reason. Scenarios: the person's commits, the S1 against S12 group names, the review reading the designer's run log.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* refactor(engine): the journal types, comments and test data say what the engine does now

Group typedef, delivered, firstHeads and the plan reader are described as they are; the Codex description no longer says the engine replays; a leftover key in two configuration tests is a neutral one; a test that asserted an event no engine writes is gone.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* docs: a journal of the per-group DELIVER is refused at its resume; no precheck in DISTILL and DELIVER

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(agents): DISTILL and DELIVER follow v1, without the precheck tool

The software engineer and the acceptance designer lose skraft_precheck in both trees. The engineer's inner loop is v1's: acceptance test as first red, one test or one parametrized test per rule it does not pin down, a stated rule written whole, the new test filtered then its project, git diff --name-only after each inner green, deletion test, placement check and Object Calisthenics once per group, the change log written once from git log. The designer takes v1's reconciliation quote, markdown header, self-check list, e2e plan line and formatting before the red commit. The eval brief is the engine's.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): route a doctor without gate command to /skraft-init and name a refused program

doctor --run tells a program the system refuses to start (EACCES, EPERM)
from one it does not find; a component without gate command names
/skraft-init; the MCP instructions send that case to the skraft-init
skill; the mutation refusal names /skraft-init mutation again.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(skills): skraft-init names the mutation reports and the Java gate lines

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs: forward-slash interpreter forms, doctor wording and screenshot

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(agents): the acceptance-designer writes one scenario per acceptance criterion and never merges two

Each criterion gets its own scenario tagged @AC-n; a Scenario Outline holds the examples of one criterion; the self-check lists criterion and scenario pairs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): a live process launcher with group kill, caps and an orphan journal

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine): DELIVER expects exactly one green commit from the engineer, whatever its subject names

Before: one feat or fix commit per group of the implementation plan, each subject starting with its group's scenarios, in the plan's order (green-out-of-order, green-beyond-groups); the brief marked the groups an earlier pass had committed and gave one test line per group, filtered to leave later groups out. After: the first feat or fix commit of the pass is judged by its place (it touches no acceptance test); a second one is refused as green-split; the brief gives one commit line, the whole test command of each component of the story, subject S1-Sn. The implementation plan's group table is still read and checked, as the order of work.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(agents): the software-engineer makes one green commit and runs tests once per commit, as v1 1.17

Filtered run per RED and GREEN only; gates and the whole suite once before the story's commit; no confirmation re-run, no build apart from a compiling test run.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): the designer's brief calls a group what DELIVER works, not a green it commits

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): a JavaScript kernel per agent attempt

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): a REPL cell that ends after its budget still reports its end

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine): skraft_repl binds a kernel to the open attempt

A JavaScript REPL per attempt of an agent that commits code: the MCP server
holds the kernel, starts the programs a cell asks for through run(), and
answers outside the tool queue, so skraft_status and skraft_precheck stay
available while a cell runs. The tool is refused outside an open attempt.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine): every run is traced and signed under logs/runs

The server, not the cell, writes a signed line when a run starts and when it
ends: command, argv, folder, exit, signal, HEAD before and after, whether the
tree was clean, and the hash of the log file beside it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(probe): measure skraft_repl permission prompts and reach per host

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(handbook): the REPL of an attempt, skraft_repl (EN and FR)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs: AGENTS.md rules for skraft_repl

The REPL is the one tool whose argument may start any program: the argument,
message, bound and portability rules name it, and which layers start programs.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(agents): software-engineer and acceptance-designer run their commands through skraft_repl

Both descriptors name the tool and send every build, format, lint and test
run through it; the acceptance designer's red run is a gate('test') run
labelled red, whose output it writes to the log the review reads.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(agents): no sentence says that only the runs of skraft_repl count as proof, nothing requires it yet

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(handbook): DELIVER takes one green commit per pass, the group table is the order of work, a second green is refused

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): a cancellation that arrives before the call has launched its cell is no longer lost

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine): the awaited handle of skraft_repl gives the HEAD its line holds

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs: head of the handle, the early cancellation, the orphan journal under .copilot-tracking/skraft-repl

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine): every acceptance criterion of a story has exactly one scenario in the test plan's table

Before: the engine counted the story's criteria against the scenarios of the .feature files, never looked at which criterion a scenario holds. After: when the story's ac-draft documents head criteria `## AC-<n>`, each row of the `## Scenarios` table cites its criterion by the `@AC-<n>` tag in its Tags column; a criterion cited by no scenario or by two, or a scenario citing two, sends the designer back (`scenarios`), the criteria named. A story with no readable identifier, or numbering one twice across its documents, is not checked.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(agents): the designer cites each row's criterion by its @AC tag, and the coverage lens leaves to the engine what it refuses

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* docs(handbook): the Scenarios table cites one criterion per scenario, and the engine refuses a criterion with none or two

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine)!: a DELIVER attempt must hold the traced runs of its gates

The engine reads the signed trace of skraft_repl for the attempt: for each
component the story changed, the last run of build, format, lint, test,
architecture and coverage under its folder must exit 0 on the final commit,
or be declared absent (test never). The run of the commit line, labelled
green, is the test run. Refusal code: evidence. evidence.checked journals the
runs by id and hash.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(agents): the software engineer runs its gates on its last commit through skraft_repl, and only those runs count as proof

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(engine): the workflow comment says DELIVER makes every group pass in one green commit

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(handbook): DISTILL commits every acceptance test red at once, and mutation runs apart from the pipeline

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs!: the handbook describes quality evidence, not the gates node, skraft_gate nor the engine's mutation (EN and FR)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine)!: the engine runs no gate and no mutation

Removes the gates node and goal_gate/locked/unlock, the skip step, skraft_gate,
skraft mutation and skraft_mutation (workflow, use case, reports, mutation-plan
question), doctor --run and its docker check. An ejected workflow that still
holds a gate node or one of those attributes is refused with a migration message
per attribute; a run in progress on a retired node blocks as node-retired.
Visuals commit the screenshots of the last traced e2e run. Reports, canvas and
pane show Quality evidence read from evidence.checked. skraft-mutation becomes a
recipe of the session; quality-gates, craft-discipline and the engineer's
descriptors run the gates through skraft_repl.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(engine)!: the DISTILL review reads the designer's traced red run, not a red.log

The acceptance designer runs its acceptance tests through skraft_repl with the label red;
the engine journals that run (evidence.checked with red), the scenario review names its log,
the review inputs of DISTILL list it, and logs/<node>-<visit>-red.log is no document any more.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(skills): outside-in-tdd drops the ordered TPP test list

The ordered test list made GREEN apply one declared transformation at a time and forbade two failing tests besides the outer one. It contradicted writing a stated rule whole, DISTILL committing every acceptance test red at once, and the single filtered run per RED and GREEN. The filtered run per RED and GREEN stays as V2 has it.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(agents): an acceptance test green on the stubs is noted and keeps its scenario, as v1 1.17

V2 told the acceptance designer to fold such a test into another scenario's Examples, which merges two criteria and breaks one scenario per criterion. v1 notes it and keeps the scenario. The software engineer confirms an already-green scenario with the deletion test before writing no code for it.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): an exception of skraft_repl goes to the run's logs/unexpected.log, which the refusal names

A kernel that cannot start, or any exception of skraft once the call is
bound to an attempt, is appended to <slug>/logs/unexpected.log; the
refusal (repl-failed, the new repl-unexpected) names that file and never
quotes the exception. A kernel started but not recorded is ended. An
exception before the call is bound stays on the server's stderr with a
fixed text.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): after the story is delivered each cycle is one feat or fix holding its test, as v1 1.17

On a pass the gates or the review send back, the engine now refuses a test commit made apart (test-apart) and a feat or fix that holds no file of a component's test paths (green-without-test); on a pass the gates sent back their failure stands for the test of the first green. The brief, the software engineer, outside-in-tdd and the handbook (EN, FR) say the same. A pass on no scenario (mutant kills, a workflow without scenarios) keeps the red then green cycle.

Red seen: the review-rerun and acceptance-tests-first rework scenarios, sharpened, failed on their verdict and step assertions before the engine change.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): two calls at once share one kernel

Two skraft_repl calls that arrived together both found no entry and each
started a kernel; the first one leaked, with its lease and its journal
line overwritten. The lookup of the entry is now chained (state.starting),
so the second call waits for the kernel the first starts and is told the
cell runs. The flight of a call is kept per request id (state.flights),
so a cancellation reaches only the request it names.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* docs(handbook): the phases reference says a DELIVER rework cycle is one feat or fix holding its test

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): a lease whose holder cannot be read is never taken over

A holder whose start time ps or PowerShell could not read counted as
gone, so a second server took over the REPL of a running one. Whether a
process runs is now read with a signal 0 (ESRCH alone says none does);
a start time that cannot be read never proves the holder gone. The lease
carries renewedAt, renewed by the sweep every 30 seconds; a lease not
renewed for five minutes is taken over, and a server whose lease was
taken ends its kernel.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): the green line comes for sh or PowerShell 7 and for Windows PowerShell 5.1, as v1 1.17

The brief told the engineer to run the green in bash, never PowerShell, which a Windows machine without bash cannot follow. Like v1, it now gives the && line for sh and PowerShell 7 and the $? line for Windows PowerShell 5.1, which has no &&; the software engineer, outside-in-tdd and the handbook (EN, FR) follow.

Red seen: the brief scenarios of acceptance-tests-first and four-phases, sharpened with both lines, failed on the prompt text before the change.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(agents): the software engineer loads playwright-evidence for a react @visual scenario, as v1 1.17

v1 loaded playwright-evidence for a front-end story and captured the screenshots during the real e2e run. V2's engineer no longer listed it. The on-demand row is back in both trees: capture during the real Playwright run, publish nothing, the engine's visuals step publishes in the pull request, as the skill already says.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(agents): the acceptance designer stops blocked as soon as a case the story needs is undecided, as v1 1.17

V2 only named the undecided case as an open question and went on, blocking only when a decided criterion depended on it. v1 stops and escalates as soon as a needed case is a business decision absent from the acceptance criteria.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(agents): the software engineer changes no CI/CD or deployment file without instruction, as v1 1.17

v1's constraint was lost in V2's rules. A group that needs such a change stops blocked instead.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(agents): DISTILL and DELIVER wording agrees with one green commit and one scenario per criterion

The acceptance designer's plan orders every group into one green commit, and a rework pass edits only what its feedback names. G1 of acceptance-review-criteria keeps orphan scenarios and values, the engine checking one scenario per criterion; G2 takes an edge case as an Examples row of its criterion's scenario or a criterion of its own. bdd-methodology says exactly one scenario per criterion; the walking-skeleton strategy writes the acceptance tests in the same pass; craft-discipline C4 puts format and lint fixes in the story's one commit, style only on a rework pass. The software engineer keeps one run rule: one filtered run per RED and per GREEN, a group's acceptance tests once before its green, the whole suite once in the commit line.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): tracking the REPL's processes never blocks the server

Each journal write ran ps (PowerShell under Windows) synchronously for
every live process, holding every other call of the server, skraft_status
included, for as long as the system took. The start time is now read by
an asynchronous child (10 s at most), once per pid and cached in the
entry; the journal writes are chained so the last one wins, and retiring
waits for them before forgetting. This server's own start time is asked
once, in the background.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* docs(engine): the tool says what await handle gives, head included

The handle's result carries head since 02ba900f3; the description the
agent reads still listed { exitCode, output, durationMs, log }.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): the kernel starts within ten seconds, with a fixed command line of its own

A kernel child that never sent ready held the call forever, and fork
handed it the server's own execArgv (a test runner's or an inspector's
flags). The kernel now gets a fixed --max-old-space-size=2048 and is
ended when it has not said it is ready within ten seconds, which the
call answers as repl-failed.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(agents): the coverage lens takes an edge case as an Examples row of its criterion's scenario, as acceptance-review-criteria G2 says

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): the kernel ends with every process its cells started

A cell can start a program itself, through child_process, outside run();
ending the kernel with SIGKILL left that program running. Under POSIX
the kernel now leads a process group of its own, watched like a command's
group (ended when the server exits or is signalled), and ending it ends
the group; under Windows taskkill /T /F ends its tree. The orphan sweep
already ends the group of a recorded pid.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): the one-scenario-per-criterion check reads the criteria the backlog writes, **AC-01:** and ### AC-<n>

The criteria parser recognised only ## AC-<n>, while the backlog's story template opens each criterion **AC-01:**; criteriaOf returned nothing and the check silently skipped every story refined by the backlog. It now also reads ### AC-<n> and **AC-<n>:**. A criterion and a tag match by their number, so AC-01 is cited by @AC-1, @AC-01 or @ac-01; the handbook (EN, FR) and the acceptance designer say so.

Red seen: the uncited-criterion case of one-scenario-per-criterion, given a backlog-formatted ac-draft, went on done instead of failing on scenarios before the fix.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* fix(engine): a run asked for while its kernel ends never starts, and ending the kernel waits ten seconds at most

A run whose git facts were still being read when the kernel was ended
started its program afterwards, which nothing would end, and retire then
waited for it without bound. The entry is now marked retired before its
runs are ended; a run re-reads the mark after the git facts and just
before the launcher, and ends as not started ("the attempt's REPL was
ended"); a program launched in the race is killed as soon as the
launcher returns. Retire waits ten seconds at most for its runs.

The concurrent-calls scenario of the MCP server no longer depends on
which of the two requests the server reads first.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): skraft_repl takes reset

reset: true ends the attempt's kernel and its runs, even while a cell
runs (a synchronous loop included), starts a fresh kernel and runs code
there; the result starts with the fixed notice repl-reset. An agent no
longer has to wait for a cancellation the host may never send.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): a cell lives two hours at most: it is interrupted, then its kernel restarted

A cell that never ends (an await on nothing) held its kernel forever. The
entry now keeps when the cell in flight started; the sweep interrupts a
cell past 7260 s (the longest run and a minute), the kernel ends it three
seconds later if it still runs, and the next call answers repl-restarted.
A cell in flight also keeps the kernel from counting as idle.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): run() refuses an option it does not know, and a request id the server did not expect

run('npm test', { timout: 5 }) silently ran with the default timeout of
600 s. The kernel now forwards the names of the options a cell gave, and
the server refuses any but cwd, timeout, gate and label with a fixed text;
the run is traced as not started. A request id that is no positive
integer, was already seen, or is far ahead of the highest one seen is
ignored before any trace line, and unexpected.log keeps the fact; the
writes of unexpected.log are serialised so that none is lost.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): a kill a cell asks for is bounded and never disarms the run's timeout

kill('SIGTERM', 2e6) let a program that ignores SIGTERM outlive its
timeout by weeks: the kill marked the program ended, and the timeout
then did nothing. A kill now takes SIGTERM, SIGINT or SIGKILL and a grace
of 0 to 30 whole seconds; any other is refused with a fixed text, by the
kernel (the handle returns it) and by the server. When the timeout passes
while a kill's grace runs, the program is timed out and its group gets
SIGKILL at once.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): at most eight runs of an attempt live at once

A cell in a loop could start programs without bound. A run asked for
while eight of the attempt's still run does not start, the cell reads a
fixed reason, and the trace notes it as not started.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): a run's log is written as it runs, trace lines are appended, and a trace line that cannot be written is told

The log of a run was written whole at its end, from up to 64 MiB of
output kept in memory, and each trace line rewrote runs.jsonl whole; a
write that failed was swallowed. TrackingFiles gains appendText. The log
is now appended as the output arrives, up to its first 64 MiB, and its
SHA-256 is fed as it is written (RunDigests, node:crypto); the launcher
keeps only a 1 MiB tail in memory, and a finished run lets go of its
program. Trace lines are appended. The first failed write of the trace or
a log goes to unexpected.log, and every next result starts with
repl-trace-failed naming that file. unexpected.log is appended too.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): a run's folder is traced relative to the working copy

The trace held cwd as the cell wrote it: an absolute path on the
developer's machine, api/./src/ or, under Windows, backslashes. The
launcher now returns the folder it started in, relative to the working
copy with / between its parts (. for the working copy itself), and the
trace holds that.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): the kernel's memory is bounded

Every handle kept up to 1 MiB of output for the kernel's whole life, and
what a cell printed was held whole by the kernel's channel, the server
and cell-<n>.log. The kernel now lets go of the output of all but its
last 50 runs (an older handle's output() names the run's log), and prints
per window (a cell, or the time between two) its first 512 KiB as they
come and its last 512 KiB, after a fixed marker, when the window closes.
The server bounds what it holds of a window again, a cell being able to
write to the channel itself.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): what a cell writes to process.stdout and process.stderr comes back with it

The kernel's standard streams go nowhere, so a cell's process.stdout.write
(or a library that writes there) was lost. The kernel's own process now
prints them as it prints console.log, through the same bounded window.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): a run's log starts empty, even when a fresh kernel reuses its id

A kernel started again in the same attempt numbers its runs from 1, and
since logs are appended (previous commit) the new r1 added its output to
the old 1.log, whose hash then matched neither run. Each run's log is
emptied when the run opens.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* fix(engine): a run a gone server left open is closed as lost when the next server takes the attempt

A server killed while a run went on left a start line with no end line,
which stayed open in the trace for good. When a kernel starts for an
attempt, the runs its trace holds open are each closed by a signed
{ type: 'lost', run, at } line; openRuns counts them ended, and the first
result tells rN lost with the server that started it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): the kernel loads the project's REPL library from .repl/lib as lib.<name>

A project can now keep the helpers its agents run in every cell: each
.repl/lib/<name>.mjs of the working copy is imported when the kernel
starts, in name order, 10 s at most each, and given to every cell as
lib.<name> (its named exports); a module may call run() and gate(). A
module that throws or times out is left out and the kernel goes on. The
kernel now says alive at once (the 10 s start limit) and ready once the
library is loaded, with what it loaded; the first result names it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): require in a cell resolves from .repl first, and a missing install is told

A cell's require resolved from the kernel's own folder. It now looks in
the packages of .repl/ (.repl/package.json, installed under
.repl/node_modules/ by the developer), then in the working copy's. When
.repl/package.json names packages and .repl/node_modules/ is absent, the
first result says so, with npm ci --prefix .repl.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): skraft init lists /.repl/node_modules/ in .gitignore

The packages the developer installs for the project's REPL library live
under .repl/node_modules/, which is never committed (its package.json and
lockfile are). skraft init adds /.repl/node_modules/ to the working copy's
.gitignore once, and keeps a line that already lists it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine): a cell that declares a top-level const or let twice reads why and what to do

Node 22 refuses a second top-level const or let of the same name in the
kernel (measured, pinned by the kernel test), and an agent that re-runs a
cell hits it. The result now adds a fixed hint after that error: assign
it again, use another name, or call with reset: true.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(agents): the software engineer and the acceptance designer use reset and lib

One line each, in both trees: a cell that will not stop is ended with
skraft_repl reset: true, the project's helpers in .repl/lib/ are
lib.<name> in every cell, and .repl/ is never written.

Non évalué: Vally is paused on V2 work.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* docs: .repl, the REPL's bounds and lifecycle (EN and FR)

The REPL reference gains a table of every bound and what happens past
it, and the lifecycle of a kernel; the architecture page says why the
bounds are fixed by code; the MCP server reference lists reset. AGENTS.md:
.repl/ belongs to the project and skraft init ignores .repl/node_modules/;
the REPL's bounds under Commands are bounded. host-verification: reset
without a cancellation and .repl/lib under Windows are not measured.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Signed-off-by: SebastienDegodez <sebastien.degodez@gmail.com>

* feat(engine)!: the engine no longer checks acceptance criteria against scenarios

v1 never checked AC coverage by script: its coverage lens did. The engine
stops reading ac-draft criteria (## AC-<n>, ### AC-<n>, **AC-01:**): no
scenario-criteria rule, no story-criteria reader, no criteriaFailures
* **engine:** skraft_repl refuses the reset argument; call skraft_repl_reset,
then skraft_repl.

Red seen: the listing scenario (keys code, reset, workspace), the redeclaration hint
and the repl-busy text failed on their assertions before the change.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* feat(agents): the delivering agents name skraft_repl_reset

The software engineer and the acceptance designer get skraft_repl_reset in tools:
of both trees (Claude mcp__plugin_skraft_skraft__skraft_repl_reset, Copilot
skraft/skraft_repl_reset) and end a stuck kernel with skraft_repl_reset, then
skraft_repl. The tools contract (scripts/lib/agent-tools.mjs, run by the shipped
descriptor tests) now refuses an agent that names skraft_repl without
skraft_repl_reset.

Red seen: the three new contract cases failed (no exception), then the shipped
descriptor tests of the three clients failed on the rule before the descriptors
were changed.

Vally non évalué.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* test(host-probe): the permission and reach probes cover skraft_repl_reset

claude-repl-permission runs four arms: skraft_repl unlisted and allowed, then
skraft_repl_reset with only skraft_repl allowed (the host must refuse it) and with
both allowed (the engine answers repl-unavailable). A denial is now matched to the
arm's own tool. skraft-repl-listed requires both tools; agent-repl-reach declares
both and fails when the host hands over only one, or one to another agent.

The simulated host lists the real server's tools, so the shared tool list of the
probe test gains skraft_repl_reset (red since the engine commit).

Not run: the Claude Code probe spends about 0.6 USD and the Copilot probe needs the
local CLI; docs/v2/host-verification.md marks the three rows not measured.

Red seen: the new copilot-probe scenario failed on observed.listed; the permission
tests failed when the reset arm was dropped from the verdict and when a denial was
matched by substring.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>

* docs(repl): the REPL is two tools

EN and FR: the REPL reference names skraft_repl and skraft_repl_reset (intro, who,

### ✨ Features

* **engine:** DISTILL and DELIVER as v1 1.17, the engine checks only the workflow and the commits, and skraft_repl runs the agents' programs ([#647](https://github.com/SebastienDegodez/skraft-plugin/issues/647)) ([bc47880](https://github.com/SebastienDegodez/skraft-plugin/commit/bc478805a53eda615ad3ff176b117bac97691f0b)), closes [#524](https://github.com/SebastienDegodez/skraft-plugin/issues/524) [#cell](https://github.com/SebastienDegodez/skraft-plugin/issues/cell) [#bounds](https://github.com/SebastienDegodez/skraft-plugin/issues/bounds) [#limits](https://github.com/SebastienDegodez/skraft-plugin/issues/limits) [#skill-scripts](https://github.com/SebastienDegodez/skraft-plugin/issues/skill-scripts)

## [2.0.0-alpha.107](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.106...v2.0.0-alpha.107) (2026-11-17)

### 🐛 Bug Fixes

* **engine:** a story's .feature files are the ones the rows of its test plan cite, never one its prose mentions ([#619](https://github.com/SebastienDegodez/skraft-plugin/issues/619)) ([89c4133](https://github.com/SebastienDegodez/skraft-plugin/commit/89c413369404e05a386545fef0feb3abe6297c26)), closes [#541](https://github.com/SebastienDegodez/skraft-plugin/issues/541) [#555](https://github.com/SebastienDegodez/skraft-plugin/issues/555)

## [2.0.0-alpha.106](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.105...v2.0.0-alpha.106) (2026-11-17)

### ✨ Features

* **engine:** skraft_mutation conducts the branch's mutation run over MCP, the developer's plan relayed without a terminal ([#620](https://github.com/SebastienDegodez/skraft-plugin/issues/620)) ([df27ea7](https://github.com/SebastienDegodez/skraft-plugin/commit/df27ea725cce419ddcd3d8fc65164c69dff7b3c0)), closes [#609](https://github.com/SebastienDegodez/skraft-plugin/issues/609)

## [2.0.0-alpha.105](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.104...v2.0.0-alpha.105) (2026-11-17)

### 🐛 Bug Fixes

* **engine:** an ADR refused for its decision is told the header key it lacks, and the skill's template carries it ([#618](https://github.com/SebastienDegodez/skraft-plugin/issues/618)) ([472c63c](https://github.com/SebastienDegodez/skraft-plugin/commit/472c63cd5025909ce7e75b136dd4fb2e7078ed3a)), closes [#586](https://github.com/SebastienDegodez/skraft-plugin/issues/586)

## [2.0.0-alpha.104](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.103...v2.0.0-alpha.104) (2026-11-16)

### ✨ Features

* **skills:** /skraft-mutation conducts the branch's mutation run, and the handbook says how to run, configure and leave out mutation ([#617](https://github.com/SebastienDegodez/skraft-plugin/issues/617)) ([a5c778d](https://github.com/SebastienDegodez/skraft-plugin/commit/a5c778d34002e02743ca30388c17bd492032ed01)), closes [#609](https://github.com/SebastienDegodez/skraft-plugin/issues/609)

## [2.0.0-alpha.103](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.102...v2.0.0-alpha.103) (2026-11-16)

### ✨ Features

* **engine:** mutation is declared on request: skraft init --mutation, /skraft-init mutation and doctor's mutation line ([#616](https://github.com/SebastienDegodez/skraft-plugin/issues/616)) ([4849d9a](https://github.com/SebastienDegodez/skraft-plugin/commit/4849d9a7811eeba4a53eca275969648b55ed9202)), closes [#609](https://github.com/SebastienDegodez/skraft-plugin/issues/609)

## [2.0.0-alpha.102](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.101...v2.0.0-alpha.102) (2026-11-16)

### ✨ Features

* **engine:** skraft mutation runs the branch's mutation run, apart from the pipelines ([#615](https://github.com/SebastienDegodez/skraft-plugin/issues/615)) ([8886554](https://github.com/SebastienDegodez/skraft-plugin/commit/8886554d85528b3720449fb0fdd9dd20ce0b4414)), closes [#609](https://github.com/SebastienDegodez/skraft-plugin/issues/609)

## [2.0.0-alpha.101](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.100...v2.0.0-alpha.101) (2026-11-16)

### ✨ Features

* **engine:** a mutation run follows its own workflow and judges the result its command writes ([#613](https://github.com/SebastienDegodez/skraft-plugin/issues/613)) ([47af1d7](https://github.com/SebastienDegodez/skraft-plugin/commit/47af1d7abba62e043e7111dfc45a861b173c3a02)), closes [#608](https://github.com/SebastienDegodez/skraft-plugin/issues/608)

## [2.0.0-alpha.100](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.99...v2.0.0-alpha.100) (2026-11-16)

### 🐛 Bug Fixes

* **engine:** base, Gherkin perimeter and gate commands found by [#577](https://github.com/SebastienDegodez/skraft-plugin/issues/577) ([#614](https://github.com/SebastienDegodez/skraft-plugin/issues/614)) ([b50faf3](https://github.com/SebastienDegodez/skraft-plugin/commit/b50faf3ebc6f1e83d9510ab2e0584f5e6dfc8fae))

## [2.0.0-alpha.99](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.98...v2.0.0-alpha.99) (2026-11-16)

### ✨ Features

* **engine:** the plugin's pipeline no longer runs mutation ([#610](https://github.com/SebastienDegodez/skraft-plugin/issues/610)) ([c096359](https://github.com/SebastienDegodez/skraft-plugin/commit/c0963599dfcd90454660b9dc27714a2e5a9c952c)), closes [#211](https://github.com/SebastienDegodez/skraft-plugin/issues/211)

## [2.0.0-alpha.98](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.97...v2.0.0-alpha.98) (2026-11-16)

### 🐛 Bug Fixes

* **engine:** give S1 a walking skeleton and an acceptance test of its own ([#611](https://github.com/SebastienDegodez/skraft-plugin/issues/611)) ([5342ab2](https://github.com/SebastienDegodez/skraft-plugin/commit/5342ab26ffa37b9df37e0dce0f1f9cd68e8e6afe))
* **skills:** write no ADR for what the project already decides or keeps local ([#612](https://github.com/SebastienDegodez/skraft-plugin/issues/612)) ([5b685e8](https://github.com/SebastienDegodez/skraft-plugin/commit/5b685e89e6a13db916122f13933a5b5bc392d657))

## [2.0.0-alpha.97](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.96...v2.0.0-alpha.97) (2026-11-16)

### 🐛 Bug Fixes

* **engine:** do not charge a person's skraft-config.json change to the agent ([#603](https://github.com/SebastienDegodez/skraft-plugin/issues/603)) ([a0c1740](https://github.com/SebastienDegodez/skraft-plugin/commit/a0c1740c071d4f0ca8185d50634f003ceef54b37)), closes [#598](https://github.com/SebastienDegodez/skraft-plugin/issues/598)

## [2.0.0-alpha.96](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.95...v2.0.0-alpha.96) (2026-11-16)

### ✨ Features

* **skills:** Java mocking skills and deferred-tool hint on pause ([#605](https://github.com/SebastienDegodez/skraft-plugin/issues/605)) ([ffa06b9](https://github.com/SebastienDegodez/skraft-plugin/commit/ffa06b99d74c0ac6c5d2e6aa7babac90bf74c2e0)), closes [#595](https://github.com/SebastienDegodez/skraft-plugin/issues/595)

### 📝 Documentation

* **copilot:** resume a finished run by starting the workflow again ([#604](https://github.com/SebastienDegodez/skraft-plugin/issues/604)) ([1a43b31](https://github.com/SebastienDegodez/skraft-plugin/commit/1a43b314c651b00c9d2e6a8e81fae88e06b19da0)), closes [#592](https://github.com/SebastienDegodez/skraft-plugin/issues/592)

## [2.0.0-alpha.95](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.94...v2.0.0-alpha.95) (2026-11-16)

### 🐛 Bug Fixes

* **acceptance-designer:** bound the skeleton DISTILL may commit ([#602](https://github.com/SebastienDegodez/skraft-plugin/issues/602)) ([1846bbf](https://github.com/SebastienDegodez/skraft-plugin/commit/1846bbf2b3f41c99cd9f24803edc4de76f18a1cb)), closes [#593](https://github.com/SebastienDegodez/skraft-plugin/issues/593)
* **copilot-workflow:** keep the unexpected error in a run log ([#600](https://github.com/SebastienDegodez/skraft-plugin/issues/600)) ([418068f](https://github.com/SebastienDegodez/skraft-plugin/commit/418068f40a39cc9aa67bfa573c16681adcde1f27))
* **engine:** read .feature files at any depth of a features folder ([#599](https://github.com/SebastienDegodez/skraft-plugin/issues/599)) ([7bfa47d](https://github.com/SebastienDegodez/skraft-plugin/commit/7bfa47daa5e3a4db6deb6865650e8e3308ac2919))
* **replay-judge:** accept a red whose test an earlier run already left at the parent ([#601](https://github.com/SebastienDegodez/skraft-plugin/issues/601)) ([ca4896d](https://github.com/SebastienDegodez/skraft-plugin/commit/ca4896dcd8c3c14084a0301cba4094e1b256bf94)), closes [#596](https://github.com/SebastienDegodez/skraft-plugin/issues/596)

## [2.0.0-alpha.94](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.93...v2.0.0-alpha.94) (2026-11-16)

### ✨ Features

* **engine:** Java tests follow the Maven convention, Spring Boot and Quarkus ([#591](https://github.com/SebastienDegodez/skraft-plugin/issues/591)) ([03cd0e3](https://github.com/SebastienDegodez/skraft-plugin/commit/03cd0e3058ebc5ddc48c4961c470303b57d1e85e))

## [2.0.0-alpha.93](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.92...v2.0.0-alpha.93) (2026-11-15)

### 🐛 Bug Fixes

* **engine:** take back an untouched lease after the machine slept ([#590](https://github.com/SebastienDegodez/skraft-plugin/issues/590)) ([f1483cd](https://github.com/SebastienDegodez/skraft-plugin/commit/f1483cd379d57e76cf916bb06336a5337666977e))

## [2.0.0-alpha.92](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.91...v2.0.0-alpha.92) (2026-11-15)

### ✨ Features

* **engine:** stop drafting ADRs for what project documents already state ([#589](https://github.com/SebastienDegodez/skraft-plugin/issues/589)) ([71b0ab3](https://github.com/SebastienDegodez/skraft-plugin/commit/71b0ab3c0545f2367932fc48e1209aa06668b259))

## [2.0.0-alpha.91](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.90...v2.0.0-alpha.91) (2026-11-15)

### 🐛 Bug Fixes

* **engine:** read an answer key a model wrapped in quotes or wrote as a call ([#585](https://github.com/SebastienDegodez/skraft-plugin/issues/585)) ([cde92a8](https://github.com/SebastienDegodez/skraft-plugin/commit/cde92a81ef64a7bcc1daaeb83d02fd108fd19a5e))

## [2.0.0-alpha.90](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.89...v2.0.0-alpha.90) (2026-11-14)

### ✨ Features

* **engine:** agents pre-check their work against the submission's mechanical checks ([#581](https://github.com/SebastienDegodez/skraft-plugin/issues/581)) ([#582](https://github.com/SebastienDegodez/skraft-plugin/issues/582)) ([9af889e](https://github.com/SebastienDegodez/skraft-plugin/commit/9af889ea4b31fca2e85a158c5745af2adec70081))

## [2.0.0-alpha.89](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.88...v2.0.0-alpha.89) (2026-11-14)

### 🐛 Bug Fixes

* **skills:** align Java and Python test suites with .NET ([#584](https://github.com/SebastienDegodez/skraft-plugin/issues/584)) ([9bee871](https://github.com/SebastienDegodez/skraft-plugin/commit/9bee871a21e43a212ac7945724ae5270334cec91))

## [2.0.0-alpha.88](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.87...v2.0.0-alpha.88) (2026-11-13)

### ✨ Features

* **agents:** Copilot models 5.5/6 + skill tool for all agents ([#572](https://github.com/SebastienDegodez/skraft-plugin/issues/572)) ([0e32d72](https://github.com/SebastienDegodez/skraft-plugin/commit/0e32d72c56eb9284a38bc143dc67075c7ea4da6b))
* **agents:** integrate main capabilities into V2 ([db7524e](https://github.com/SebastienDegodez/skraft-plugin/commit/db7524ee7768682db2e77f0d6c2b12fab9326ce4))

### 🐛 Bug Fixes

* **agents:** align native capabilities and read-only review ownership ([#570](https://github.com/SebastienDegodez/skraft-plugin/issues/570)) ([a3c97ad](https://github.com/SebastienDegodez/skraft-plugin/commit/a3c97adb37dcae803bd31eb97fbe3a16cdc7acaf))
* **canvas:** keep saved configuration as draft baseline ([28b2f9e](https://github.com/SebastienDegodez/skraft-plugin/commit/28b2f9e163f4983d625a7ab8e01986308202f562))
* **docs:** publier la doc de la branche integration/v2-next ([#364](https://github.com/SebastienDegodez/skraft-plugin/issues/364)) ([6dbe45f](https://github.com/SebastienDegodez/skraft-plugin/commit/6dbe45fdcf5ea7af5c53f599bba16a9a11396dbc))
* **site:** réparer le déploiement (AGENTVIZ épinglé via npm, une seule alpha) ([#381](https://github.com/SebastienDegodez/skraft-plugin/issues/381)) ([1e5c5b0](https://github.com/SebastienDegodez/skraft-plugin/commit/1e5c5b0185b7422d022b79d2d7665e7d42d6d81a)), closes [#376](https://github.com/SebastienDegodez/skraft-plugin/issues/376) [#375](https://github.com/SebastienDegodez/skraft-plugin/issues/375) [#375](https://github.com/SebastienDegodez/skraft-plugin/issues/375) [#376](https://github.com/SebastienDegodez/skraft-plugin/issues/376)

### ⚡ Performance

* **agents:** commit one green per scenario, inner TDD uncommitted ([#569](https://github.com/SebastienDegodez/skraft-plugin/issues/569)) ([8f094fe](https://github.com/SebastienDegodez/skraft-plugin/commit/8f094fe832bf993a6a0ed2af4f21ea79faee09e7)), closes [#8](https://github.com/SebastienDegodez/skraft-plugin/issues/8) [#567](https://github.com/SebastienDegodez/skraft-plugin/issues/567) [#561](https://github.com/SebastienDegodez/skraft-plugin/issues/561)

### 📝 Documentation

* **handbook:** set up a machine for SKRAFT (Copilot CLI permissions) ([#583](https://github.com/SebastienDegodez/skraft-plugin/issues/583)) ([cccf5a0](https://github.com/SebastienDegodez/skraft-plugin/commit/cccf5a02f162b6efa6adbd3f81a017fa46b6eed9))

## [2.0.0-alpha.87](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.86...v2.0.0-alpha.87) (2026-11-13)

### 🐛 Bug Fixes

* **agents:** a review searches the working copy before calling a symbol missing ([#552](https://github.com/SebastienDegodez/skraft-plugin/issues/552)) ([2430f93](https://github.com/SebastienDegodez/skraft-plugin/commit/2430f9363a0a8460101bbb14db1114bc80b91f59)), closes [#8](https://github.com/SebastienDegodez/skraft-plugin/issues/8)

## [2.0.0-alpha.86](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.85...v2.0.0-alpha.86) (2026-11-13)

### ✨ Features

* **engine:** bound unforeseen recovery and preserve decision provenance ([#580](https://github.com/SebastienDegodez/skraft-plugin/issues/580)) ([506bc67](https://github.com/SebastienDegodez/skraft-plugin/commit/506bc67ad0c7d00d3eff11d66613dcd06a16d2c7)), closes [#565](https://github.com/SebastienDegodez/skraft-plugin/issues/565) [#566](https://github.com/SebastienDegodez/skraft-plugin/issues/566)

## [2.0.0-alpha.85](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.84...v2.0.0-alpha.85) (2026-11-12)

### 🐛 Bug Fixes

* **engine:** validate research records ([#578](https://github.com/SebastienDegodez/skraft-plugin/issues/578)) ([3dd905d](https://github.com/SebastienDegodez/skraft-plugin/commit/3dd905dc9503c60a45e2937c8f5879c1fee1a80f)), closes [#517](https://github.com/SebastienDegodez/skraft-plugin/issues/517)

## [2.0.0-alpha.84](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.83...v2.0.0-alpha.84) (2026-11-12)

### 🐛 Bug Fixes

* **agents:** make DESIGN modeling proportionate and Vally-ready ([#576](https://github.com/SebastienDegodez/skraft-plugin/issues/576)) ([c88f9a2](https://github.com/SebastienDegodez/skraft-plugin/commit/c88f9a2276fa87619282d42d6adac00eda56a769))

## [2.0.0-alpha.83](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.82...v2.0.0-alpha.83) (2026-11-12)

### 🐛 Bug Fixes

* **engine:** route pipeline questions through native chat ([#574](https://github.com/SebastienDegodez/skraft-plugin/issues/574)) ([9b6288e](https://github.com/SebastienDegodez/skraft-plugin/commit/9b6288e37120a273dcedf846d5c96366a448a9e9))

## [2.0.0-alpha.82](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.81...v2.0.0-alpha.82) (2026-11-12)

### ✨ Features

* **engine:** skraft canvases aligned on HVE: open on request, models field, saved configuration, backlog empty state, quiet hooks ([#575](https://github.com/SebastienDegodez/skraft-plugin/issues/575)) ([24bc7f4](https://github.com/SebastienDegodez/skraft-plugin/commit/24bc7f4e9f00f51793e0f863a5b17c092517096e)), closes [#537](https://github.com/SebastienDegodez/skraft-plugin/issues/537) [#538](https://github.com/SebastienDegodez/skraft-plugin/issues/538) [#211](https://github.com/SebastienDegodez/skraft-plugin/issues/211)

## [2.0.0-alpha.81](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.80...v2.0.0-alpha.81) (2026-11-11)

### ✨ Features

* **engine:** deliver scenario by scenario, judged by a replay judge from what the tests print ([#567](https://github.com/SebastienDegodez/skraft-plugin/issues/567)) ([41caeab](https://github.com/SebastienDegodez/skraft-plugin/commit/41caeabd9a4af906c49c56ef69fa483d1c042105)), closes [#564](https://github.com/SebastienDegodez/skraft-plugin/issues/564)

### 🐛 Bug Fixes

* **engine:** skraft asks a pending question once under Copilot, never the agent first ([#573](https://github.com/SebastienDegodez/skraft-plugin/issues/573)) ([2f74dd0](https://github.com/SebastienDegodez/skraft-plugin/commit/2f74dd0fd1c150de3df7ad8ddf380fae669c3202))
* **skills:** the .NET mutation gate scopes Stryker to the changed sources it lists itself ([#558](https://github.com/SebastienDegodez/skraft-plugin/issues/558)) ([2947981](https://github.com/SebastienDegodez/skraft-plugin/commit/29479818d398c5e75d235b80e06ade1ff4acb7a7)), closes [#8](https://github.com/SebastienDegodez/skraft-plugin/issues/8)

## [2.0.0-alpha.80](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.79...v2.0.0-alpha.80) (2026-11-08)

### ♻️ Refactoring

* **agents:** phases and dispatch come from the workflow; metadata holds on_demand_skills only ([#562](https://github.com/SebastienDegodez/skraft-plugin/issues/562)) ([3c301a6](https://github.com/SebastienDegodez/skraft-plugin/commit/3c301a69723fbcb30595bf85387012e4674050d3))

## [2.0.0-alpha.79](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.78...v2.0.0-alpha.79) (2026-11-08)

### ✨ Features

* **agents:** experimental software-engineer-batch; skills listed once; behaviour hash for evals ([#560](https://github.com/SebastienDegodez/skraft-plugin/issues/560)) ([d80f6b3](https://github.com/SebastienDegodez/skraft-plugin/commit/d80f6b3dbe06a2e27a4f4862cf82cf42fcfff76a))

## [2.0.0-alpha.78](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.77...v2.0.0-alpha.78) (2026-11-07)

### 🐛 Bug Fixes

* **agents:** agents that load a skill by name hold the skill tool ([#551](https://github.com/SebastienDegodez/skraft-plugin/issues/551)) ([8fbb8af](https://github.com/SebastienDegodez/skraft-plugin/commit/8fbb8af6783809d6ce90968cb68423a7093a5996)), closes [#8](https://github.com/SebastienDegodez/skraft-plugin/issues/8) [#8](https://github.com/SebastienDegodez/skraft-plugin/issues/8)

### ♻️ Refactoring

* **engine:** ADR lifecycle and link patterns keep only what a scenario asks for ([#553](https://github.com/SebastienDegodez/skraft-plugin/issues/553)) ([55d46c4](https://github.com/SebastienDegodez/skraft-plugin/commit/55d46c489472182f11e70ac4a7704f9763117c29)), closes [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500)

## [2.0.0-alpha.77](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.76...v2.0.0-alpha.77) (2026-11-07)

### 🐛 Bug Fixes

* **design:** what [#549](https://github.com/SebastienDegodez/skraft-plugin/issues/549) left out — fields and observed outcome in the event model, gateways in the tactical design ([#556](https://github.com/SebastienDegodez/skraft-plugin/issues/556)) ([c583bff](https://github.com/SebastienDegodez/skraft-plugin/commit/c583bff532703a3a930d7cae40350181608f9d93)), closes [#521](https://github.com/SebastienDegodez/skraft-plugin/issues/521) [#546](https://github.com/SebastienDegodez/skraft-plugin/issues/546)

## [2.0.0-alpha.76](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.75...v2.0.0-alpha.76) (2026-11-07)

### ✨ Features

* **engine:** the scenarios live where the component says, and a wrong path says so ([#541](https://github.com/SebastienDegodez/skraft-plugin/issues/541)) ([#543](https://github.com/SebastienDegodez/skraft-plugin/issues/543)) ([566f968](https://github.com/SebastienDegodez/skraft-plugin/commit/566f968d092d5727cf46e50b1ca27ea44c74fb4b)), closes [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523)

## [2.0.0-alpha.75](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.74...v2.0.0-alpha.75) (2026-11-07)

### 🐛 Bug Fixes

* **agents:** G4 reads an interface's layer from the tactical design, never from an ADR ([#557](https://github.com/SebastienDegodez/skraft-plugin/issues/557)) ([5377ba1](https://github.com/SebastienDegodez/skraft-plugin/commit/5377ba18de510d67be0c2fc5447c1bfa8c3007f8)), closes [#546](https://github.com/SebastienDegodez/skraft-plugin/issues/546)

## [2.0.0-alpha.74](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.73...v2.0.0-alpha.74) (2026-11-07)

### 🐛 Bug Fixes

* **design:** remove the contracts document ([#521](https://github.com/SebastienDegodez/skraft-plugin/issues/521)) ([#549](https://github.com/SebastienDegodez/skraft-plugin/issues/549)) ([d1df757](https://github.com/SebastienDegodez/skraft-plugin/commit/d1df7578cdf3f14f87a7b319885a662662834750)), closes [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500)

## [2.0.0-alpha.73](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.72...v2.0.0-alpha.73) (2026-11-07)

### 🐛 Bug Fixes

* **agents:** design review loops twice at most, ADRs stay autonomous, G8 for business contexts, no baseline ADR ([#546](https://github.com/SebastienDegodez/skraft-plugin/issues/546)) ([a9355b4](https://github.com/SebastienDegodez/skraft-plugin/commit/a9355b4aaccde6df5806fc160c2bdb39f239d584)), closes [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500)

## [2.0.0-alpha.72](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.71...v2.0.0-alpha.72) (2026-11-07)

### 🐛 Bug Fixes

* **engine:** an ADR cites no code file, acceptance criterion or ticket; a file's line is no version ([#547](https://github.com/SebastienDegodez/skraft-plugin/issues/547)) ([c0b26e7](https://github.com/SebastienDegodez/skraft-plugin/commit/c0b26e7c6327f8b665101353fb3226d342a88f11)), closes [#N](https://github.com/SebastienDegodez/skraft-plugin/issues/N) [AB#N](https://github.com/SebastienDegodez/AB/issues/N) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500)

## [2.0.0-alpha.71](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.70...v2.0.0-alpha.71) (2026-11-07)

### 🐛 Bug Fixes

* **engine:** a research citation is a [#file](https://github.com/SebastienDegodez/skraft-plugin/issues/file): citation, and only those are checked ([#548](https://github.com/SebastienDegodez/skraft-plugin/issues/548)) ([85d417a](https://github.com/SebastienDegodez/skraft-plugin/commit/85d417a7eeea6f7d2e792862eccc9a2c529c4c65)), closes [#517](https://github.com/SebastienDegodez/skraft-plugin/issues/517) [#8](https://github.com/SebastienDegodez/skraft-plugin/issues/8)

### 📝 Documentation

* **agents:** a check the engine performs has no twin in a review lens ([#544](https://github.com/SebastienDegodez/skraft-plugin/issues/544)) ([d7431bc](https://github.com/SebastienDegodez/skraft-plugin/commit/d7431bc26e6004f1db6cd8d35d9c42ebede12aa6))

## [2.0.0-alpha.70](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.69...v2.0.0-alpha.70) (2026-11-07)

### ✨ Features

* **engine:** serve the engine commands as an MCP server ([#534](https://github.com/SebastienDegodez/skraft-plugin/issues/534)) ([a25a3fe](https://github.com/SebastienDegodez/skraft-plugin/commit/a25a3feafb761ddb2b8132b2f119f32913a22bd3)), closes [#211](https://github.com/SebastienDegodez/skraft-plugin/issues/211)

## [2.0.0-alpha.69](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.68...v2.0.0-alpha.69) (2026-11-07)

### 🐛 Bug Fixes

* **agents:** solution-researcher cites full paths with in-bounds line ranges ([#536](https://github.com/SebastienDegodez/skraft-plugin/issues/536)) ([2ca485c](https://github.com/SebastienDegodez/skraft-plugin/commit/2ca485c8599e34bd1763ee510fd4f9543fbad961))

## [2.0.0-alpha.68](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.67...v2.0.0-alpha.68) (2026-11-07)

### ✨ Features

* **engine:** a component says whether it writes Gherkin, and no stack decides for it ([#540](https://github.com/SebastienDegodez/skraft-plugin/issues/540)) ([#542](https://github.com/SebastienDegodez/skraft-plugin/issues/542)) ([a91fdc6](https://github.com/SebastienDegodez/skraft-plugin/commit/a91fdc6eb083d12386242726d0c68d0affe3d268)), closes [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523)

## [2.0.0-alpha.67](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.66...v2.0.0-alpha.67) (2026-11-07)

### ✨ Features

* **engine:** a component names its BDD pairs, and init proposes the ones it finds ([#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523)) ([#535](https://github.com/SebastienDegodez/skraft-plugin/issues/535)) ([5cf7cb5](https://github.com/SebastienDegodez/skraft-plugin/commit/5cf7cb56a792b0af3889567948906ffdebc7a229)), closes [#526](https://github.com/SebastienDegodez/skraft-plugin/issues/526)

## [2.0.0-alpha.66](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.65...v2.0.0-alpha.66) (2026-11-06)

### 🐛 Bug Fixes

* **engine:** open the skraft canvas only when the Copilot host renders canvases ([9ba05b5](https://github.com/SebastienDegodez/skraft-plugin/commit/9ba05b52cd8f9e04dfe38698dc8a78a2551f74b5))

## [2.0.0-alpha.65](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.64...v2.0.0-alpha.65) (2026-11-06)

### ✨ Features

* **engine:** the engine checks the scenarios a test plan names ([#524](https://github.com/SebastienDegodez/skraft-plugin/issues/524)) ([#527](https://github.com/SebastienDegodez/skraft-plugin/issues/527)) ([38b8f7b](https://github.com/SebastienDegodez/skraft-plugin/commit/38b8f7b001a437e655c487eea9e181f3e7621c09)), closes [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523)

## [2.0.0-alpha.64](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.63...v2.0.0-alpha.64) (2026-11-06)

### ✨ Features

* **engine:** a component declares BDD, and a run starts on a settled configuration ([#526](https://github.com/SebastienDegodez/skraft-plugin/issues/526)) ([5895b99](https://github.com/SebastienDegodez/skraft-plugin/commit/5895b997c5270e36b2c5bce904490cf94341a892)), closes [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523) [#523](https://github.com/SebastienDegodez/skraft-plugin/issues/523)

## [2.0.0-alpha.63](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.62...v2.0.0-alpha.63) (2026-11-05)

### ✨ Features

* **engine:** the engine checks a research document's citations and line ranges ([#517](https://github.com/SebastienDegodez/skraft-plugin/issues/517)) ([#518](https://github.com/SebastienDegodez/skraft-plugin/issues/518)) ([c643627](https://github.com/SebastienDegodez/skraft-plugin/commit/c643627e3eafc828f0ba7aab4dbe1d021d0e0823)), closes [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500)

## [2.0.0-alpha.62](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.61...v2.0.0-alpha.62) (2026-11-05)

### 🐛 Bug Fixes

* **engine:** make the pull request's Review section readable ([#511](https://github.com/SebastienDegodez/skraft-plugin/issues/511)) ([#522](https://github.com/SebastienDegodez/skraft-plugin/issues/522)) ([c25abe6](https://github.com/SebastienDegodez/skraft-plugin/commit/c25abe6fe2885842ffcfe8896f08e67f4a7d0213))

### 📝 Documentation

* fix the Mermaid diagrams that do not render ([#520](https://github.com/SebastienDegodez/skraft-plugin/issues/520)) ([2617b89](https://github.com/SebastienDegodez/skraft-plugin/commit/2617b89185f50c391038d06ae8a3121cc8b00891))

## [2.0.0-alpha.61](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.60...v2.0.0-alpha.61) (2026-11-05)

### 🐛 Bug Fixes

* **engine:** confirm an instruction before it is recorded, refuse one with no word ([#504](https://github.com/SebastienDegodez/skraft-plugin/issues/504)) ([0538aa8](https://github.com/SebastienDegodez/skraft-plugin/commit/0538aa8b10292bc1f1fa2c9711c2bb0812d92970)), closes [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#1](https://github.com/SebastienDegodez/skraft-plugin/issues/1) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#505](https://github.com/SebastienDegodez/skraft-plugin/issues/505) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#503](https://github.com/SebastienDegodez/skraft-plugin/issues/503)

## [2.0.0-alpha.60](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.59...v2.0.0-alpha.60) (2026-11-05)

### ✨ Features

* **engine:** decide on the findings a review leaves at its ceiling ([#503](https://github.com/SebastienDegodez/skraft-plugin/issues/503)) ([27c2e65](https://github.com/SebastienDegodez/skraft-plugin/commit/27c2e656b5f5639f4345f9a411e624058c10d5ec)), closes [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#505](https://github.com/SebastienDegodez/skraft-plugin/issues/505) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499) [#499](https://github.com/SebastienDegodez/skraft-plugin/issues/499)

## [2.0.0-alpha.59](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.58...v2.0.0-alpha.59) (2026-11-04)

### 🐛 Bug Fixes

* **engine:** an agent commits its own changes unless it has no shell ([#513](https://github.com/SebastienDegodez/skraft-plugin/issues/513)) ([9a95c10](https://github.com/SebastienDegodez/skraft-plugin/commit/9a95c105cc372ba586e04a6065fc9c65e08859be)), closes [#509](https://github.com/SebastienDegodez/skraft-plugin/issues/509)

## [2.0.0-alpha.58](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.57...v2.0.0-alpha.58) (2026-11-04)

### 🐛 Bug Fixes

* **engine:** the research agent runs on the economy tier ([#514](https://github.com/SebastienDegodez/skraft-plugin/issues/514)) ([fb2aa8c](https://github.com/SebastienDegodez/skraft-plugin/commit/fb2aa8c9dd0f29f8cb7d84a269497f5953105ead)), closes [#512](https://github.com/SebastienDegodez/skraft-plugin/issues/512)

## [2.0.0-alpha.57](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.56...v2.0.0-alpha.57) (2026-11-04)

### 🐛 Bug Fixes

* **engine:** keep a block's findings for the human and the agent ([#502](https://github.com/SebastienDegodez/skraft-plugin/issues/502)) ([bae04c1](https://github.com/SebastienDegodez/skraft-plugin/commit/bae04c1ee9a4194dc7aeae1b9a846e202459f58d)), closes [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500) [#500](https://github.com/SebastienDegodez/skraft-plugin/issues/500)

## [2.0.0-alpha.56](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.55...v2.0.0-alpha.56) (2026-11-04)

### 🐛 Bug Fixes

* **engine:** create a role's docs folders before dispatching its agent ([#501](https://github.com/SebastienDegodez/skraft-plugin/issues/501)) ([ad67204](https://github.com/SebastienDegodez/skraft-plugin/commit/ad672044263f804ae6309e95a2b25e5a6e7da501)), closes [#498](https://github.com/SebastienDegodez/skraft-plugin/issues/498) [#498](https://github.com/SebastienDegodez/skraft-plugin/issues/498)

### 📝 Documentation

* capture the workflows in real sessions ([#506](https://github.com/SebastienDegodez/skraft-plugin/issues/506)) ([f488c80](https://github.com/SebastienDegodez/skraft-plugin/commit/f488c80fb3c6130d4ce8635bfd0b231be301eb9a)), closes [#478](https://github.com/SebastienDegodez/skraft-plugin/issues/478)

## [2.0.0-alpha.55](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.54...v2.0.0-alpha.55) (2026-11-04)

### 🐛 Bug Fixes

* **engine:** fix what a real demo run showed ([#505](https://github.com/SebastienDegodez/skraft-plugin/issues/505)) ([c0c1ed9](https://github.com/SebastienDegodez/skraft-plugin/commit/c0c1ed9ad16dc76b37631e1db80a41081a778e9c)), closes [#478](https://github.com/SebastienDegodez/skraft-plugin/issues/478)

## [2.0.0-alpha.54](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.53...v2.0.0-alpha.54) (2026-11-02)

### 🐛 Bug Fixes

* **engine:** double braces the template did not hold no longer make an output missing ([#497](https://github.com/SebastienDegodez/skraft-plugin/issues/497)) ([fb8334d](https://github.com/SebastienDegodez/skraft-plugin/commit/fb8334dbcf55b8900e1eefad9785df5d5a97684a))

### 📝 Documentation

* **docs-site:** dark by default, readable tables, home page as three plugins ([#495](https://github.com/SebastienDegodez/skraft-plugin/issues/495)) ([06715ca](https://github.com/SebastienDegodez/skraft-plugin/commit/06715ca915bc975b045ed7a28c67b5c03040d927))
* **docs-site:** dark mode takes the first handbook's green Tech Glass palette ([#482](https://github.com/SebastienDegodez/skraft-plugin/issues/482)) ([c8e97bc](https://github.com/SebastienDegodez/skraft-plugin/commit/c8e97bcbb5869bf9bc5b18c9b64084deecb27a53)), closes [#0e1618](https://github.com/SebastienDegodez/skraft-plugin/issues/0e1618) [#e9f7ef](https://github.com/SebastienDegodez/skraft-plugin/issues/e9f7ef) [#4ed58a](https://github.com/SebastienDegodez/skraft-plugin/issues/4ed58a) [#8be5b1](https://github.com/SebastienDegodez/skraft-plugin/issues/8be5b1)
* **docs-site:** the home page's plugin cards no longer count as Diátaxis doors ([#496](https://github.com/SebastienDegodez/skraft-plugin/issues/496)) ([bca2265](https://github.com/SebastienDegodez/skraft-plugin/commit/bca22657d84bb56ce4768e61842935dd382c8b0b))
* **site:** install the skraft command from the npm tag alpha until 2.0.0 ([#494](https://github.com/SebastienDegodez/skraft-plugin/issues/494)) ([fa8034d](https://github.com/SebastienDegodez/skraft-plugin/commit/fa8034d32c334d06ceb63b9a971d50fc1b3884be))

## [2.0.0-alpha.53](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.52...v2.0.0-alpha.53) (2026-11-02)

### ✨ Features

* **skills:** agents write to the forge only through github-forge-writes and azure-devops-forge-writes ([#487](https://github.com/SebastienDegodez/skraft-plugin/issues/487)) ([d9feed2](https://github.com/SebastienDegodez/skraft-plugin/commit/d9feed2730772c414f75009be4ca7919411a4a30)), closes [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474) [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474) [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474) [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474) [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474) [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474) [#42](https://github.com/SebastienDegodez/skraft-plugin/issues/42) [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474)

## [2.0.0-alpha.52](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.51...v2.0.0-alpha.52) (2026-11-02)

### ✨ Features

* **skills:** tests existants relus en RESEARCH, skill prune-tests, suggestion dans la PR ([#341](https://github.com/SebastienDegodez/skraft-plugin/issues/341)) ([#469](https://github.com/SebastienDegodez/skraft-plugin/issues/469)) ([dc6634e](https://github.com/SebastienDegodez/skraft-plugin/commit/dc6634e14fbd17a4f281c95c1f19ef339676a6bc))

## [2.0.0-alpha.51](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.50...v2.0.0-alpha.51) (2026-11-02)

### ✨ Features

* **engine:** a forge write is applied only once read back; a resume never opens a second pull request ([#472](https://github.com/SebastienDegodez/skraft-plugin/issues/472)) ([#486](https://github.com/SebastienDegodez/skraft-plugin/issues/486)) ([9d72b57](https://github.com/SebastienDegodez/skraft-plugin/commit/9d72b57bcda56bf3b4d026245e1628b67e4bcaa3))

## [2.0.0-alpha.50](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.49...v2.0.0-alpha.50) (2026-11-01)

### ✨ Features

* **engine:** declare the refuter as a mandatory node of every review ([#488](https://github.com/SebastienDegodez/skraft-plugin/issues/488)) ([24b47ad](https://github.com/SebastienDegodez/skraft-plugin/commit/24b47ad05f774ba0e4997b47369ced7a99f475c6)), closes [#459](https://github.com/SebastienDegodez/skraft-plugin/issues/459)

### 📝 Documentation

* bring over-budget handbook pages under their word budget ([#475](https://github.com/SebastienDegodez/skraft-plugin/issues/475)) ([#489](https://github.com/SebastienDegodez/skraft-plugin/issues/489)) ([63768e5](https://github.com/SebastienDegodez/skraft-plugin/commit/63768e5c320cfa4290121dda95cae554ace9896c))

## [2.0.0-alpha.49](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.48...v2.0.0-alpha.49) (2026-11-01)

### 🐛 Bug Fixes

* **docs:** orphan MCP copies dropped; no-remote tutorials say an unreadable issue refuses the run ([#481](https://github.com/SebastienDegodez/skraft-plugin/issues/481)) ([8b0a98b](https://github.com/SebastienDegodez/skraft-plugin/commit/8b0a98b5136f2145499bd6a333d9a2b719ece852)), closes [#473](https://github.com/SebastienDegodez/skraft-plugin/issues/473) [#476](https://github.com/SebastienDegodez/skraft-plugin/issues/476) [#473](https://github.com/SebastienDegodez/skraft-plugin/issues/473) [#474](https://github.com/SebastienDegodez/skraft-plugin/issues/474) [#473](https://github.com/SebastienDegodez/skraft-plugin/issues/473) [#473](https://github.com/SebastienDegodez/skraft-plugin/issues/473) [#476](https://github.com/SebastienDegodez/skraft-plugin/issues/476)

### 📝 Documentation

* pull-request.details-skipped carries no via nor fallback; host-verification names no removed MCP module ([#484](https://github.com/SebastienDegodez/skraft-plugin/issues/484)) ([418ad28](https://github.com/SebastienDegodez/skraft-plugin/commit/418ad28e73f97784989d8f0115766f7a8edae965)), closes [#483](https://github.com/SebastienDegodez/skraft-plugin/issues/483) [#473](https://github.com/SebastienDegodez/skraft-plugin/issues/473)
* the engine reads and writes the forge through gh and az only; MCP probes of the engine retired ([#483](https://github.com/SebastienDegodez/skraft-plugin/issues/483)) ([84a12b7](https://github.com/SebastienDegodez/skraft-plugin/commit/84a12b749f0be5bf15fddadb11273b2e43670bf4)), closes [#github-through-gh](https://github.com/SebastienDegodez/skraft-plugin/issues/github-through-gh) [#azure-devops-through-az](https://github.com/SebastienDegodez/skraft-plugin/issues/azure-devops-through-az) [#473](https://github.com/SebastienDegodez/skraft-plugin/issues/473) [#476](https://github.com/SebastienDegodez/skraft-plugin/issues/476) [#476](https://github.com/SebastienDegodez/skraft-plugin/issues/476)

## [2.0.0-alpha.48](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.47...v2.0.0-alpha.48) (2026-11-01)

### ✨ Features

* **engine:** skraft commands --json, doctor names the plugin; @skraft/cli, the skraft command for humans ([#467](https://github.com/SebastienDegodez/skraft-plugin/issues/467)) ([#468](https://github.com/SebastienDegodez/skraft-plugin/issues/468)) ([bd07c55](https://github.com/SebastienDegodez/skraft-plugin/commit/bd07c55e10b75afa80d9a8f9d7b379631d321d1a))

### 🐛 Bug Fixes

* **canvas:** gaps ported into lots B and D ([#456](https://github.com/SebastienDegodez/skraft-plugin/issues/456)) ([ec306eb](https://github.com/SebastienDegodez/skraft-plugin/commit/ec306eb5f8d3d049cb52b9c64ef84b47dd217a9a)), closes [#418](https://github.com/SebastienDegodez/skraft-plugin/issues/418)

## [2.0.0-alpha.47](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.46...v2.0.0-alpha.47) (2026-11-01)

### ✨ Features

* **engine:** a publish consent on a machine that cannot reach the forge asks to fix it before the first agent ([#479](https://github.com/SebastienDegodez/skraft-plugin/issues/479)) ([daa1716](https://github.com/SebastienDegodez/skraft-plugin/commit/daa1716cb6fbc3f921f6c006669e27b9dbedf468)), closes [#471](https://github.com/SebastienDegodez/skraft-plugin/issues/471)

## [2.0.0-alpha.46](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.45...v2.0.0-alpha.46) (2026-11-01)

### ✨ Features

* **engine:** the engine calls no MCP server; the forge is read and written by gh and az, an unreadable issue refuses the run ([#476](https://github.com/SebastienDegodez/skraft-plugin/issues/476)) ([d6bd6fd](https://github.com/SebastienDegodez/skraft-plugin/commit/d6bd6fd75a038d2b469c26b30323a09f0b569d6d)), closes [#470](https://github.com/SebastienDegodez/skraft-plugin/issues/470)

### 📝 Documentation

* **site:** the handbook moves to Docusaurus — readable, versioned, bilingual ([#462](https://github.com/SebastienDegodez/skraft-plugin/issues/462)) ([8b8143b](https://github.com/SebastienDegodez/skraft-plugin/commit/8b8143b06f8658ac9a0db7f3c8f991157e887d01)), closes [#id](https://github.com/SebastienDegodez/skraft-plugin/issues/id) [#id](https://github.com/SebastienDegodez/skraft-plugin/issues/id) [#211](https://github.com/SebastienDegodez/skraft-plugin/issues/211) [#id](https://github.com/SebastienDegodez/skraft-plugin/issues/id) [#id](https://github.com/SebastienDegodez/skraft-plugin/issues/id) [#id](https://github.com/SebastienDegodez/skraft-plugin/issues/id) [#next-steps](https://github.com/SebastienDegodez/skraft-plugin/issues/next-steps) [#see-also](https://github.com/SebastienDegodez/skraft-plugin/issues/see-also) [#see-also](https://github.com/SebastienDegodez/skraft-plugin/issues/see-also) [#id](https://github.com/SebastienDegodez/skraft-plugin/issues/id) [#367](https://github.com/SebastienDegodez/skraft-plugin/issues/367)

## [2.0.0-alpha.45](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.44...v2.0.0-alpha.45) (2026-11-01)

### ✨ Features

* **docs:** figure DELIVER animée par scénarios, lue par le moteur (prototype) ([#454](https://github.com/SebastienDegodez/skraft-plugin/issues/454)) ([e7bef4f](https://github.com/SebastienDegodez/skraft-plugin/commit/e7bef4f46cd464d7f4fe52cfd0428e0d2cc4ddd0)), closes [#367](https://github.com/SebastienDegodez/skraft-plugin/issues/367)

## [2.0.0-alpha.44](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.43...v2.0.0-alpha.44) (2026-10-31)

### ✨ Features

* **engine:** past the forge's body limit, the PR keeps what decides and its run details go to a kept comment, on GitHub and Azure Repos ([#465](https://github.com/SebastienDegodez/skraft-plugin/issues/465)) ([9a8f183](https://github.com/SebastienDegodez/skraft-plugin/commit/9a8f18382e022eb3cac37fb7ee1df23b6129868b)), closes [#421](https://github.com/SebastienDegodez/skraft-plugin/issues/421)

## [2.0.0-alpha.43](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.42...v2.0.0-alpha.43) (2026-10-31)

### ✨ Features

* **engine:** skraft reviews an Azure Repos pull request, MCP first, az as fallback, and keeps one closed review thread ([#464](https://github.com/SebastienDegodez/skraft-plugin/issues/464)) ([8357210](https://github.com/SebastienDegodez/skraft-plugin/commit/83572108595dc81095f6df1e438b4b67ca61df75)), closes [#397](https://github.com/SebastienDegodez/skraft-plugin/issues/397) [#395](https://github.com/SebastienDegodez/skraft-plugin/issues/395) [#396](https://github.com/SebastienDegodez/skraft-plugin/issues/396) [#401](https://github.com/SebastienDegodez/skraft-plugin/issues/401)

### 📝 Documentation

* **host-verification:** Azure Repos work-item link and split parts, non mesuré ([#463](https://github.com/SebastienDegodez/skraft-plugin/issues/463)) ([e54f661](https://github.com/SebastienDegodez/skraft-plugin/commit/e54f661fe869bf10790a15f47caab6832d76fc52)), closes [#417](https://github.com/SebastienDegodez/skraft-plugin/issues/417)

## [2.0.0-alpha.42](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.41...v2.0.0-alpha.42) (2026-10-31)

### ✨ Features

* **engine:** an ADR states one decision, names no version, keeps a closed status and its index row; review and ratification loop once ([#457](https://github.com/SebastienDegodez/skraft-plugin/issues/457)) ([3449dff](https://github.com/SebastienDegodez/skraft-plugin/commit/3449dfffb355caeaec30f9d95d43db3e0460b61f)), closes [#333](https://github.com/SebastienDegodez/skraft-plugin/issues/333) [#451](https://github.com/SebastienDegodez/skraft-plugin/issues/451)
* **engine:** Azure Boards — the run reads its story from the work item and keeps its tracking comment there, MCP first, az as fallback ([#458](https://github.com/SebastienDegodez/skraft-plugin/issues/458)) ([f7d45a0](https://github.com/SebastienDegodez/skraft-plugin/commit/f7d45a0e99fa5a0715c2f6b7e8df79c7a6a2bd95)), closes [#395](https://github.com/SebastienDegodez/skraft-plugin/issues/395) [#396](https://github.com/SebastienDegodez/skraft-plugin/issues/396)

## [2.0.0-alpha.41](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.40...v2.0.0-alpha.41) (2026-10-31)

### 🐛 Bug Fixes

* **azure-devops:** an Azure Repos pull request links its work item with Fixes #N or #N; a split story's parts are Related ([#460](https://github.com/SebastienDegodez/skraft-plugin/issues/460)) ([bc9aa41](https://github.com/SebastienDegodez/skraft-plugin/commit/bc9aa41f562a427b78cdd91be05356bb511280ab)), closes [#N](https://github.com/SebastienDegodez/skraft-plugin/issues/N) [#N](https://github.com/SebastienDegodez/skraft-plugin/issues/N) [#417](https://github.com/SebastienDegodez/skraft-plugin/issues/417)

## [2.0.0-alpha.40](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.39...v2.0.0-alpha.40) (2026-10-30)

### ✨ Features

* **copilot:** /skraft under Copilot CLI and VS Code, with the Claude Code syntax, its name measured by the probe ([#455](https://github.com/SebastienDegodez/skraft-plugin/issues/455)) ([7fcf324](https://github.com/SebastienDegodez/skraft-plugin/commit/7fcf324e02068a283abb1dad679bdc464ec9e1d7)), closes [#252](https://github.com/SebastienDegodez/skraft-plugin/issues/252)

## [2.0.0-alpha.39](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.38...v2.0.0-alpha.39) (2026-10-30)

### ✨ Features

* **cli:** skraft install makes the skraft command available on macOS, Linux and Windows ([#452](https://github.com/SebastienDegodez/skraft-plugin/issues/452)) ([1126c9e](https://github.com/SebastienDegodez/skraft-plugin/commit/1126c9e5378781476862689ca53645177788413c)), closes [#447](https://github.com/SebastienDegodez/skraft-plugin/issues/447)

## [2.0.0-alpha.38](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.37...v2.0.0-alpha.38) (2026-10-30)

### ✨ Features

* **claude-mod:** the mod applies each agent's effort through turn.step, measured on Claude Code 2.1.291 and 2.1.314 ([#453](https://github.com/SebastienDegodez/skraft-plugin/issues/453)) ([0837030](https://github.com/SebastienDegodez/skraft-plugin/commit/08370309b1364d27865597393f3eb21dd91bbea2)), closes [#258](https://github.com/SebastienDegodez/skraft-plugin/issues/258)

### 📝 Documentation

* **tutorial:** the Copilot tutorial shows the canvas's Journal tab of the finished run ([#450](https://github.com/SebastienDegodez/skraft-plugin/issues/450)) ([c147efe](https://github.com/SebastienDegodez/skraft-plugin/commit/c147efe65871864261bf29321014268deedf3407)), closes [#418](https://github.com/SebastienDegodez/skraft-plugin/issues/418)

## [2.0.0-alpha.37](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.36...v2.0.0-alpha.37) (2026-10-30)

### 🐛 Bug Fixes

* **code-host:** az is checked before the Git remote, and the Windows fake az stands where the installer puts it ([#449](https://github.com/SebastienDegodez/skraft-plugin/issues/449)) ([b787d4b](https://github.com/SebastienDegodez/skraft-plugin/commit/b787d4bb80f5d38acf7176e9cc726d44b581bd8f))

## [2.0.0-alpha.36](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.35...v2.0.0-alpha.36) (2026-10-30)

### ✨ Features

* **copilot-workflow:** the canvas shows the run's journal, with each row's signature state ([#446](https://github.com/SebastienDegodez/skraft-plugin/issues/446)) ([d5c05c1](https://github.com/SebastienDegodez/skraft-plugin/commit/d5c05c1ff098802a0255234f230eb0162a0bbc78)), closes [#431](https://github.com/SebastienDegodez/skraft-plugin/issues/431) [#question](https://github.com/SebastienDegodez/skraft-plugin/issues/question)

## [2.0.0-alpha.35](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.34...v2.0.0-alpha.35) (2026-10-30)

### ⚡ Performance

* **copilot-workflow:** workflow phases measured on Copilot; the canvas re-reads its config tabs only when an edited file changed ([#445](https://github.com/SebastienDegodez/skraft-plugin/issues/445)) ([642ca38](https://github.com/SebastienDegodez/skraft-plugin/commit/642ca380fe3a2acfbc5a4015b18cb6d57d613945)), closes [#429](https://github.com/SebastienDegodez/skraft-plugin/issues/429)

## [2.0.0-alpha.34](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.33...v2.0.0-alpha.34) (2026-10-30)

### 🐛 Bug Fixes

* **engine:** a replayed commit's pnpm store packages read the commit's sibling packages ([#440](https://github.com/SebastienDegodez/skraft-plugin/issues/440)) ([831a599](https://github.com/SebastienDegodez/skraft-plugin/commit/831a59955741471df285eca600ec1efd2b115f01)), closes [#330](https://github.com/SebastienDegodez/skraft-plugin/issues/330) [#330](https://github.com/SebastienDegodez/skraft-plugin/issues/330)

## [2.0.0-alpha.33](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.32...v2.0.0-alpha.33) (2026-10-30)

### ✨ Features

* **copilot-workflow:** the canvas server pushes the tab to the open page and is hardened ([#439](https://github.com/SebastienDegodez/skraft-plugin/issues/439)) ([49515dd](https://github.com/SebastienDegodez/skraft-plugin/commit/49515dddc3a0c6b3a879f2c0583af5d9bbb89fd2)), closes [#430](https://github.com/SebastienDegodez/skraft-plugin/issues/430) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#437](https://github.com/SebastienDegodez/skraft-plugin/issues/437)

## [2.0.0-alpha.32](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.31...v2.0.0-alpha.32) (2026-10-30)

### ✨ Features

* **copilot-workflow:** the canvas page — state words, live region, keyboard, contrast and its texts in the person's language ([#438](https://github.com/SebastienDegodez/skraft-plugin/issues/438)) ([cff7234](https://github.com/SebastienDegodez/skraft-plugin/commit/cff7234480dc87629e077525c4e9dd5d0a8bff11)), closes [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#announcer](https://github.com/SebastienDegodez/skraft-plugin/issues/announcer) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428) [#428](https://github.com/SebastienDegodez/skraft-plugin/issues/428)

## [2.0.0-alpha.31](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.30...v2.0.0-alpha.31) (2026-10-30)

### ✨ Features

* **engine:** la description de PR montre le plan de test et la matrice de cohérence ([#436](https://github.com/SebastienDegodez/skraft-plugin/issues/436)) ([3bd7739](https://github.com/SebastienDegodez/skraft-plugin/commit/3bd773998b00a96b5568708f07f84447510fd328)), closes [#421](https://github.com/SebastienDegodez/skraft-plugin/issues/421) [#391](https://github.com/SebastienDegodez/skraft-plugin/issues/391) [#421](https://github.com/SebastienDegodez/skraft-plugin/issues/421)

### 📝 Documentation

* documentation V2 Diataxis complète (L0 → L6) ([#391](https://github.com/SebastienDegodez/skraft-plugin/issues/391)) ([04dc0a2](https://github.com/SebastienDegodez/skraft-plugin/commit/04dc0a225372b57b4b427b4a9c0546b53662e379)), closes [#369](https://github.com/SebastienDegodez/skraft-plugin/issues/369) [#368](https://github.com/SebastienDegodez/skraft-plugin/issues/368) [#371](https://github.com/SebastienDegodez/skraft-plugin/issues/371) [#visuals](https://github.com/SebastienDegodez/skraft-plugin/issues/visuals) [#370](https://github.com/SebastienDegodez/skraft-plugin/issues/370) [#380](https://github.com/SebastienDegodez/skraft-plugin/issues/380) [#373](https://github.com/SebastienDegodez/skraft-plugin/issues/373) [#374](https://github.com/SebastienDegodez/skraft-plugin/issues/374) [#277](https://github.com/SebastienDegodez/skraft-plugin/issues/277) [#263](https://github.com/SebastienDegodez/skraft-plugin/issues/263) [#367](https://github.com/SebastienDegodez/skraft-plugin/issues/367) [#223](https://github.com/SebastienDegodez/skraft-plugin/issues/223) [#277](https://github.com/SebastienDegodez/skraft-plugin/issues/277)

## [2.0.0-alpha.30](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.29...v2.0.0-alpha.30) (2026-10-30)

### 🐛 Bug Fixes

* **backlog:** la fermeture du dernier panneau du canvas aboutit malgré une connexion inactive ([#434](https://github.com/SebastienDegodez/skraft-plugin/issues/434)) ([692c766](https://github.com/SebastienDegodez/skraft-plugin/commit/692c76633c59528f14108e35eb24dcdc18312ef2)), closes [#426](https://github.com/SebastienDegodez/skraft-plugin/issues/426)
* **engine:** le commentaire de type des libellés d'arêtes décrit LABELS, pas VERDICTS ([#433](https://github.com/SebastienDegodez/skraft-plugin/issues/433)) ([dce08d0](https://github.com/SebastienDegodez/skraft-plugin/commit/dce08d02af92d075af6270c1dc4ff67168c2f902)), closes [#423](https://github.com/SebastienDegodez/skraft-plugin/issues/423)

## [2.0.0-alpha.29](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.28...v2.0.0-alpha.29) (2026-10-30)

### 🐛 Bug Fixes

* integration/v2-next back to green (version picker test) and the Copilot skills preload marked unmeasured ([#432](https://github.com/SebastienDegodez/skraft-plugin/issues/432)) ([b8a69d1](https://github.com/SebastienDegodez/skraft-plugin/commit/b8a69d147f4d6349ea17314a2c90c19b9494c22f)), closes [#382](https://github.com/SebastienDegodez/skraft-plugin/issues/382)

### 📝 Documentation

* **L0:** corriger les restes v1 et nettoyer docs/ ([#366](https://github.com/SebastienDegodez/skraft-plugin/issues/366)) ([8dc73f5](https://github.com/SebastienDegodez/skraft-plugin/commit/8dc73f5ec2decf3b9d0937fdc3ccc1d1bd333985))

## [2.0.0-alpha.28](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.27...v2.0.0-alpha.28) (2026-10-30)

### ✨ Features

* **site:** sélecteur de version dans l'en-tête (v2-next) ([#405](https://github.com/SebastienDegodez/skraft-plugin/issues/405)) ([5c3a33c](https://github.com/SebastienDegodez/skraft-plugin/commit/5c3a33cac1d2d229f9c712b7603c9f725a179511)), closes [#367](https://github.com/SebastienDegodez/skraft-plugin/issues/367)

## [2.0.0-alpha.27](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.26...v2.0.0-alpha.27) (2026-10-30)

### ✨ Features

* **agents:** les agents Copilot déclarent aussi leurs skills sous skills: ([#427](https://github.com/SebastienDegodez/skraft-plugin/issues/427)) ([2303698](https://github.com/SebastienDegodez/skraft-plugin/commit/2303698ddecd247c4ce078c1c460148d6a663039)), closes [#218](https://github.com/SebastienDegodez/skraft-plugin/issues/218)

## [2.0.0-alpha.26](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.25...v2.0.0-alpha.26) (2026-10-30)

### ✨ Features

* **eng:** la sonde Copilot mesure si le champ skills d'un agent précharge la skill ([#411](https://github.com/SebastienDegodez/skraft-plugin/issues/411)) ([5dab3bf](https://github.com/SebastienDegodez/skraft-plugin/commit/5dab3bfda370d6371927b81fa26daae65a01172d)), closes [#218](https://github.com/SebastienDegodez/skraft-plugin/issues/218)

## [2.0.0-alpha.25](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.24...v2.0.0-alpha.25) (2026-10-30)

### ✨ Features

* **engine:** MCP GitHub d'abord, gh en repli ([#419](https://github.com/SebastienDegodez/skraft-plugin/issues/419)) ([f81940a](https://github.com/SebastienDegodez/skraft-plugin/commit/f81940ae9ee0ae81388c07d2ad2fca5c933cb2e3)), closes [#401](https://github.com/SebastienDegodez/skraft-plugin/issues/401) [#400](https://github.com/SebastienDegodez/skraft-plugin/issues/400) [#400](https://github.com/SebastienDegodez/skraft-plugin/issues/400)
* **engine:** publier la pull request sur Azure Repos (az) ([#412](https://github.com/SebastienDegodez/skraft-plugin/issues/412)) ([0ad490b](https://github.com/SebastienDegodez/skraft-plugin/commit/0ad490b5219b5beca4db9e450279cb012731e07e)), closes [#394](https://github.com/SebastienDegodez/skraft-plugin/issues/394)

### 🐛 Bug Fixes

* **backlog:** la forge se choisit comme dans le moteur ; ce qui n'est pas mesuré est dit tel ([#415](https://github.com/SebastienDegodez/skraft-plugin/issues/415)) ([dcc3e89](https://github.com/SebastienDegodez/skraft-plugin/commit/dcc3e89130bbad6d63a21f8e70e81b2a83b9d0fb)), closes [#403](https://github.com/SebastienDegodez/skraft-plugin/issues/403) [#399](https://github.com/SebastienDegodez/skraft-plugin/issues/399)
* **config:** une forge nommée par un fichier personnel n'est pas recopiée dans skraft-config.json ([#420](https://github.com/SebastienDegodez/skraft-plugin/issues/420)) ([68bdd6b](https://github.com/SebastienDegodez/skraft-plugin/commit/68bdd6ba31835bed94c426e1a8082b54ecfae81d)), closes [#398](https://github.com/SebastienDegodez/skraft-plugin/issues/398)

### ♻️ Refactoring

* project structure and dependencies ([#424](https://github.com/SebastienDegodez/skraft-plugin/issues/424)) ([2f25a78](https://github.com/SebastienDegodez/skraft-plugin/commit/2f25a78912e3dd7e58922e8da9556d9ec5a71be3))

## [2.0.0-alpha.24](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.23...v2.0.0-alpha.24) (2026-10-30)

### ✨ Features

* **agents:** les agents Claude Code préchargent leurs skills obligatoires ([#404](https://github.com/SebastienDegodez/skraft-plugin/issues/404)) ([837e68e](https://github.com/SebastienDegodez/skraft-plugin/commit/837e68e00ae6f3bbf0ce391a7618b07bfa48cf55)), closes [#218](https://github.com/SebastienDegodez/skraft-plugin/issues/218)

## [2.0.0-alpha.23](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.22...v2.0.0-alpha.23) (2026-10-30)

### ✨ Features

* **backlog:** skraft-backlog sur Azure Boards, MCP Azure DevOps d'abord, az en repli ([#408](https://github.com/SebastienDegodez/skraft-plugin/issues/408)) ([23a7872](https://github.com/SebastienDegodez/skraft-plugin/commit/23a7872de344bc690151a957d7594865e6d19640)), closes [#399](https://github.com/SebastienDegodez/skraft-plugin/issues/399)
* choisir la forge dans l'onglet Configuration du canvas ; skraft doctor dit la forge retenue ([#407](https://github.com/SebastienDegodez/skraft-plugin/issues/407)) ([221048c](https://github.com/SebastienDegodez/skraft-plugin/commit/221048c067ba6e4140cd71f567009573a158428f)), closes [#398](https://github.com/SebastienDegodez/skraft-plugin/issues/398)

### 🐛 Bug Fixes

* **forge:** durcir le choix de forge de la revue et les adaptateurs injoignables ([#406](https://github.com/SebastienDegodez/skraft-plugin/issues/406)) ([60d3427](https://github.com/SebastienDegodez/skraft-plugin/commit/60d3427b97733a0f9b3ad12eb50e524d444dbff6)), closes [#393](https://github.com/SebastienDegodez/skraft-plugin/issues/393)

## [2.0.0-alpha.22](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.21...v2.0.0-alpha.22) (2026-10-30)

### 🐛 Bug Fixes

* **skills:** outside-in-tdd se charge sur chaque scénario qui lui revient ([#389](https://github.com/SebastienDegodez/skraft-plugin/issues/389)) ([dd4d7e6](https://github.com/SebastienDegodez/skraft-plugin/commit/dd4d7e6b8937360a6dfb82897a307997b55abb78)), closes [#255](https://github.com/SebastienDegodez/skraft-plugin/issues/255) [#218](https://github.com/SebastienDegodez/skraft-plugin/issues/218)

## [2.0.0-alpha.21](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.20...v2.0.0-alpha.21) (2026-10-30)

### ✨ Features

* **engine:** choisir la forge (github ou azure-devops) et ses adaptateurs ([#403](https://github.com/SebastienDegodez/skraft-plugin/issues/403)) ([1513883](https://github.com/SebastienDegodez/skraft-plugin/commit/15138839a3c0d5a3f4791de714ebc1b55ba27321)), closes [#393](https://github.com/SebastienDegodez/skraft-plugin/issues/393) [#N](https://github.com/SebastienDegodez/skraft-plugin/issues/N) [#N](https://github.com/SebastienDegodez/skraft-plugin/issues/N) [#N](https://github.com/SebastienDegodez/skraft-plugin/issues/N)

## [2.0.0-alpha.20](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.19...v2.0.0-alpha.20) (2026-10-30)

### ✨ Features

* onglets Run, Configuration et Workflow du canvas skraft ; confirmer la configuration avant la première phase ([#379](https://github.com/SebastienDegodez/skraft-plugin/issues/379)) ([83d5ea5](https://github.com/SebastienDegodez/skraft-plugin/commit/83d5ea5b31611fbec3ecfc113e3d479418bde803)), closes [#355](https://github.com/SebastienDegodez/skraft-plugin/issues/355) [#380](https://github.com/SebastienDegodez/skraft-plugin/issues/380)

## [2.0.0-alpha.19](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.18...v2.0.0-alpha.19) (2026-10-29)

### ✨ Features

* **engine:** la mutation en dernier, une seule fois ; le dev choisit comment traiter les survivants ([#380](https://github.com/SebastienDegodez/skraft-plugin/issues/380)) ([a3a7ea6](https://github.com/SebastienDegodez/skraft-plugin/commit/a3a7ea6557fdf3c724f0b7d6d548f73c01f57745)), closes [#378](https://github.com/SebastienDegodez/skraft-plugin/issues/378)

## [2.0.0-alpha.18](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.17...v2.0.0-alpha.18) (2026-10-29)

### 🐛 Bug Fixes

* **docs:** publier la doc de la branche integration/v2-next ([561d4d8](https://github.com/SebastienDegodez/skraft-plugin/commit/561d4d8804937f404e899f69527daeb8b27b332c))

### 📝 Documentation

* versioned documentation site with patch-only docs tags ([#359](https://github.com/SebastienDegodez/skraft-plugin/issues/359)) ([22d02e6](https://github.com/SebastienDegodez/skraft-plugin/commit/22d02e6f1649df8894e5ca85c1d79e03fbf12727))

## [2.0.0-alpha.17](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.16...v2.0.0-alpha.17) (2026-10-29)

### 🐛 Bug Fixes

* **copilot-workflow:** une question est posée une seule fois, dans le chat ; le canvas montre l'état du run ([#363](https://github.com/SebastienDegodez/skraft-plugin/issues/363)) ([7b98254](https://github.com/SebastienDegodez/skraft-plugin/commit/7b98254b1e39dc0ab7b0a2fb8b843fc6731a99e7)), closes [#356](https://github.com/SebastienDegodez/skraft-plugin/issues/356)

## [2.0.0-alpha.16](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.15...v2.0.0-alpha.16) (2026-10-29)

### ✨ Features

* **engine:** montrer le modèle de chaque agent sous l'hôte qui le lance ([#362](https://github.com/SebastienDegodez/skraft-plugin/issues/362)) ([29829bd](https://github.com/SebastienDegodez/skraft-plugin/commit/29829bded742ebbecabd00b12d4be40b46fca474)), closes [#357](https://github.com/SebastienDegodez/skraft-plugin/issues/357)

### 🐛 Bug Fixes

* **gates:** le moteur ne cherche plus Docker ; un test qui a besoin d'un conteneur échoue comme un autre ([#361](https://github.com/SebastienDegodez/skraft-plugin/issues/361)) ([f3ce5c6](https://github.com/SebastienDegodez/skraft-plugin/commit/f3ce5c6eabd068a47924e476967a7d8967eff30d)), closes [#310](https://github.com/SebastienDegodez/skraft-plugin/issues/310)

## [2.0.0-alpha.15](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.14...v2.0.0-alpha.15) (2026-10-29)

### 🐛 Bug Fixes

* **design:** un ADR Proposed se réécrit sur place, le moteur pose toute question humaine ([#360](https://github.com/SebastienDegodez/skraft-plugin/issues/360)) ([a213fda](https://github.com/SebastienDegodez/skraft-plugin/commit/a213fdaeefbc7af56873276afff96e22bd30dc96)), closes [#358](https://github.com/SebastienDegodez/skraft-plugin/issues/358)

## [2.0.0-alpha.14](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.13...v2.0.0-alpha.14) (2026-10-29)

### 🐛 Bug Fixes

* **engine:** integration tests no longer depend on machine speed; two replay races fixed ([#353](https://github.com/SebastienDegodez/skraft-plugin/issues/353)) ([6a5e8ca](https://github.com/SebastienDegodez/skraft-plugin/commit/6a5e8caf2158a8dfe11fabb4875268a83857455d)), closes [#349](https://github.com/SebastienDegodez/skraft-plugin/issues/349)

## [2.0.0-alpha.13](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.12...v2.0.0-alpha.13) (2026-10-29)

### ✨ Features

* **engine:** a blocked run asks a human, an instruction resumes it, STOP ends it ([#352](https://github.com/SebastienDegodez/skraft-plugin/issues/352)) ([012d2fb](https://github.com/SebastienDegodez/skraft-plugin/commit/012d2fb6707f4980142104293ada9be74ecb7a29)), closes [#334](https://github.com/SebastienDegodez/skraft-plugin/issues/334)

## [2.0.0-alpha.12](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.11...v2.0.0-alpha.12) (2026-10-29)

### ✨ Features

* **pull-request:** fold evidence sections under details, open what waits on a human ([#351](https://github.com/SebastienDegodez/skraft-plugin/issues/351)) ([b84022b](https://github.com/SebastienDegodez/skraft-plugin/commit/b84022b2481b339eb20abef838137f4ff028c9b9)), closes [#344](https://github.com/SebastienDegodez/skraft-plugin/issues/344)

## [2.0.0-alpha.11](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.10...v2.0.0-alpha.11) (2026-10-28)

### ✨ Features

* **copilot-workflow:** a confirmation Copilot never shows sends the person to the chat (canvas) or a terminal ([#350](https://github.com/SebastienDegodez/skraft-plugin/issues/350)) ([39df1fa](https://github.com/SebastienDegodez/skraft-plugin/commit/39df1fa173921f610f01a7e4b22091cf728d17d0)), closes [#302](https://github.com/SebastienDegodez/skraft-plugin/issues/302)

## [2.0.0-alpha.10](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.9...v2.0.0-alpha.10) (2026-10-28)

### 🐛 Bug Fixes

* **copilot-workflow:** open the REVIEW phase on the host before the first lens ([#348](https://github.com/SebastienDegodez/skraft-plugin/issues/348)) ([f685f0b](https://github.com/SebastienDegodez/skraft-plugin/commit/f685f0bfd4ddf90fde9bf88a6618fa935276c6e9)), closes [#340](https://github.com/SebastienDegodez/skraft-plugin/issues/340) [#342](https://github.com/SebastienDegodez/skraft-plugin/issues/342)

## [2.0.0-alpha.9](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.8...v2.0.0-alpha.9) (2026-10-28)

### 🐛 Bug Fixes

* **dotnet:** gates, test project names and architecture templates; backlog canvas reconnect; replay in npm/pnpm workspaces ([#343](https://github.com/SebastienDegodez/skraft-plugin/issues/343)) ([109197d](https://github.com/SebastienDegodez/skraft-plugin/commit/109197d5f559ff05d1c61c5c37a34a6ad043ea64)), closes [#305](https://github.com/SebastienDegodez/skraft-plugin/issues/305) [#314](https://github.com/SebastienDegodez/skraft-plugin/issues/314) [#307](https://github.com/SebastienDegodez/skraft-plugin/issues/307) [#308](https://github.com/SebastienDegodez/skraft-plugin/issues/308) [#306](https://github.com/SebastienDegodez/skraft-plugin/issues/306) [#304](https://github.com/SebastienDegodez/skraft-plugin/issues/304) [#290](https://github.com/SebastienDegodez/skraft-plugin/issues/290) [#313](https://github.com/SebastienDegodez/skraft-plugin/issues/313) [#330](https://github.com/SebastienDegodez/skraft-plugin/issues/330) [#309](https://github.com/SebastienDegodez/skraft-plugin/issues/309)

## [2.0.0-alpha.8](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.7...v2.0.0-alpha.8) (2026-10-28)

### 🐛 Bug Fixes

* **copilot-workflow:** open each pipeline phase on the host so its agents are counted ([#340](https://github.com/SebastienDegodez/skraft-plugin/issues/340)) ([6596516](https://github.com/SebastienDegodez/skraft-plugin/commit/65965162f129cabc3f8ed3f9c7671cbc3ae567fb)), closes [#335](https://github.com/SebastienDegodez/skraft-plugin/issues/335)

## [2.0.0-alpha.7](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.6...v2.0.0-alpha.7) (2026-10-28)

### 🐛 Bug Fixes

* **engine:** messages fixés, sortie coupée signalée, coût approximatif, logs du doctor ([#339](https://github.com/SebastienDegodez/skraft-plugin/issues/339)) ([ab735b5](https://github.com/SebastienDegodez/skraft-plugin/commit/ab735b59982dde9fdbd1e5db4a775a79c7c01e45)), closes [#250](https://github.com/SebastienDegodez/skraft-plugin/issues/250) [#248](https://github.com/SebastienDegodez/skraft-plugin/issues/248) [#227](https://github.com/SebastienDegodez/skraft-plugin/issues/227) [#214](https://github.com/SebastienDegodez/skraft-plugin/issues/214) [#315](https://github.com/SebastienDegodez/skraft-plugin/issues/315) [#310](https://github.com/SebastienDegodez/skraft-plugin/issues/310)

## [2.0.0-alpha.6](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.5...v2.0.0-alpha.6) (2026-10-28)

### 🐛 Bug Fixes

* **engine:** le nettoyage des rejeux reconnaît sous Windows les worktrees que Git nomme par leur nom long ([#332](https://github.com/SebastienDegodez/skraft-plugin/issues/332)) ([2436321](https://github.com/SebastienDegodez/skraft-plugin/commit/2436321b041fdeb712e45cd4d27f7b4d3ea20c35)), closes [#303](https://github.com/SebastienDegodez/skraft-plugin/issues/303)

## [2.0.0-alpha.5](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.4...v2.0.0-alpha.5) (2026-10-28)

### ✨ Features

* **engine:** le canvas Copilot skraft-pipeline dessine la vue Observe du run ([#326](https://github.com/SebastienDegodez/skraft-plugin/issues/326)) ([54e6f56](https://github.com/SebastienDegodez/skraft-plugin/commit/54e6f563545fda334f58c325a6ca7ecfbe27c285)), closes [#301](https://github.com/SebastienDegodez/skraft-plugin/issues/301) [#220](https://github.com/SebastienDegodez/skraft-plugin/issues/220)
* **skills:** clean-architecture-typescript pour un back end Node/TypeScript ([#325](https://github.com/SebastienDegodez/skraft-plugin/issues/325)) ([0b23e75](https://github.com/SebastienDegodez/skraft-plugin/commit/0b23e75dc79a7ec37455fe82f6838ad7ce21cb8d)), closes [#296](https://github.com/SebastienDegodez/skraft-plugin/issues/296)

### 🐛 Bug Fixes

* **engine:** le brief et doctor nomment les skills de composant introuvables ([#321](https://github.com/SebastienDegodez/skraft-plugin/issues/321)) ([c4b2e2d](https://github.com/SebastienDegodez/skraft-plugin/commit/c4b2e2df4e01f0f8d74c31ced961f092f3de5315)), closes [#290](https://github.com/SebastienDegodez/skraft-plugin/issues/290)
* **engine:** le rejeu d'un commit rouge voit ses dépendances et reconnaît un rouge e2e ([#329](https://github.com/SebastienDegodez/skraft-plugin/issues/329)) ([8a66879](https://github.com/SebastienDegodez/skraft-plugin/commit/8a66879c89538f35320a2e38c905d10e26017208)), closes [#298](https://github.com/SebastienDegodez/skraft-plugin/issues/298) [#303](https://github.com/SebastienDegodez/skraft-plugin/issues/303)
* **quality-gates:** configure-mutation accepte un projet sans couche boundary et n'écrit rien quand il bloque ([#328](https://github.com/SebastienDegodez/skraft-plugin/issues/328)) ([35e34bf](https://github.com/SebastienDegodez/skraft-plugin/commit/35e34bfbcbfeb14df2246c70a1e7597cf5397c21)), closes [#292](https://github.com/SebastienDegodez/skraft-plugin/issues/292)

### 📝 Documentation

* **agents:** drop the note that the README and architecture still describe v1 ([#331](https://github.com/SebastienDegodez/skraft-plugin/issues/331)) ([e0e993f](https://github.com/SebastienDegodez/skraft-plugin/commit/e0e993f104da763062cea6a8872ecb6ebe51d2e8)), closes [#288](https://github.com/SebastienDegodez/skraft-plugin/issues/288)
* **skills:** clean-architecture-testing range les tests TypeScript dans tests/ ([#322](https://github.com/SebastienDegodez/skraft-plugin/issues/322)) ([778ac37](https://github.com/SebastienDegodez/skraft-plugin/commit/778ac3783af73af7700987554e10988614d118fb)), closes [#297](https://github.com/SebastienDegodez/skraft-plugin/issues/297)
* **skills:** la recette MSW choisit l'option selon la version majeure de msw ([#323](https://github.com/SebastienDegodez/skraft-plugin/issues/323)) ([c633a31](https://github.com/SebastienDegodez/skraft-plugin/commit/c633a319fe4b7a9dec9c20e471fb3706dae164f9)), closes [#295](https://github.com/SebastienDegodez/skraft-plugin/issues/295)
* **skills:** quality-gates-typescript demande npm 11.6 ou plus pour Vitest 4.1 ([#324](https://github.com/SebastienDegodez/skraft-plugin/issues/324)) ([7c7c3cf](https://github.com/SebastienDegodez/skraft-plugin/commit/7c7c3cf20ef96531fc59e8b80610bf8e501ff121)), closes [#291](https://github.com/SebastienDegodez/skraft-plugin/issues/291)

## [2.0.0-alpha.4](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.3...v2.0.0-alpha.4) (2026-10-28)

### 🐛 Bug Fixes

* **quality-gates:** le rapport de mutation est là où le moteur le lit, et seulement pour un run sain ([#318](https://github.com/SebastienDegodez/skraft-plugin/issues/318)) ([4bda46f](https://github.com/SebastienDegodez/skraft-plugin/commit/4bda46fbaf373ae1ce3bbb03a620e7547e0cafaa)), closes [#293](https://github.com/SebastienDegodez/skraft-plugin/issues/293)

## [2.0.0-alpha.3](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.2...v2.0.0-alpha.3) (2026-10-28)

### 🐛 Bug Fixes

* **quality-gates:** une passe sans source cœur changée passe la porte mutation, sans trou dans le périmètre ([#317](https://github.com/SebastienDegodez/skraft-plugin/issues/317)) ([a362054](https://github.com/SebastienDegodez/skraft-plugin/commit/a3620548fbac1f5bd435ef22e6907024117e05ba)), closes [#294](https://github.com/SebastienDegodez/skraft-plugin/issues/294)

## [2.0.0-alpha.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v2.0.0-alpha.1...v2.0.0-alpha.2) (2026-10-28)

### ✨ Features

* **engine:** les agents reçoivent le corps de l'issue de leur story ([#316](https://github.com/SebastienDegodez/skraft-plugin/issues/316)) ([cc3cc2b](https://github.com/SebastienDegodez/skraft-plugin/commit/cc3cc2b0aeba17857cd3de6a28d8b45cf2be196a)), closes [#289](https://github.com/SebastienDegodez/skraft-plugin/issues/289)

## [2.0.0-alpha.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.15.1...v2.0.0-alpha.1) (2026-10-28)

### ⚠ BREAKING CHANGES

* the plugin ships no hooks and no state/artifact CLI on
this branch until the V2 engine replaces them.

### ✨ Features

* **agents:** orchestrator becomes a launcher; the researcher fills its pre-created document ([1e995b6](https://github.com/SebastienDegodez/skraft-plugin/commit/1e995b6389be94deb351c0083e0cfddb07a029dd)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **brownfield:** plugin skraft-brownfield autonome (V2 lot 9) ([#268](https://github.com/SebastienDegodez/skraft-plugin/issues/268)) ([ca8930f](https://github.com/SebastienDegodez/skraft-plugin/commit/ca8930f107d327365732e8869eeea560ba16fb55)), closes [#221](https://github.com/SebastienDegodez/skraft-plugin/issues/221)
* **claude-mod:** /skraft command, run_pipeline tool and pipeline pane ([5057cf7](https://github.com/SebastienDegodez/skraft-plugin/commit/5057cf7a08270b640c9b5fb63be816d897769b95)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **copilot-workflow:** skraft-pipeline dynamic workflow driver ([20b979b](https://github.com/SebastienDegodez/skraft-plugin/commit/20b979b8a3827b5a936edcc8dbcaaa1cf740fd09)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **eng:** Copilot host probe, driver contract ADR-002 and AGENTS.md rules ([#253](https://github.com/SebastienDegodez/skraft-plugin/issues/253)) ([a85a558](https://github.com/SebastienDegodez/skraft-plugin/commit/a85a5584135e1d31fa5e0d5dc0bfa6b11eaa2080)), closes [#244](https://github.com/SebastienDegodez/skraft-plugin/issues/244) [#245](https://github.com/SebastienDegodez/skraft-plugin/issues/245) [#246](https://github.com/SebastienDegodez/skraft-plugin/issues/246) [#247](https://github.com/SebastienDegodez/skraft-plugin/issues/247) [#248](https://github.com/SebastienDegodez/skraft-plugin/issues/248) [#249](https://github.com/SebastienDegodez/skraft-plugin/issues/249) [#250](https://github.com/SebastienDegodez/skraft-plugin/issues/250) [#251](https://github.com/SebastienDegodez/skraft-plugin/issues/251) [#251](https://github.com/SebastienDegodez/skraft-plugin/issues/251)
* **engine:** boucle de clôture mutation — seuil 100/80 jugé par le moteur, survivants par fichier (V2 lot 7) ([#257](https://github.com/SebastienDegodez/skraft-plugin/issues/257)) ([b015f90](https://github.com/SebastienDegodez/skraft-plugin/commit/b015f90fa8ab120e6dd86f342685a27f354dd4d2)), closes [#219](https://github.com/SebastienDegodez/skraft-plugin/issues/219)
* **engine:** captures Playwright claires et sombres dans la PR de fin de run (V2 lot 8b) ([#274](https://github.com/SebastienDegodez/skraft-plugin/issues/274)) ([05af08f](https://github.com/SebastienDegodez/skraft-plugin/commit/05af08f9130a94a71fb9c09b083478f73cb3be11)), closes [#220](https://github.com/SebastienDegodez/skraft-plugin/issues/220)
* **engine:** configuration à composants, bases et gates (V2 lot 2) ([#231](https://github.com/SebastienDegodez/skraft-plugin/issues/231)) ([058c07f](https://github.com/SebastienDegodez/skraft-plugin/commit/058c07f715c5696bcb131b7b74806f7e3631edcb)), closes [#214](https://github.com/SebastienDegodez/skraft-plugin/issues/214)
* **engine:** décisions humaines — étape ask, skraft decide, ratification d’ADR, escalade d’environnement (V2 lot 5) ([#241](https://github.com/SebastienDegodez/skraft-plugin/issues/241)) ([6b54354](https://github.com/SebastienDegodez/skraft-plugin/commit/6b543545d4768860231e8b5dbd8a98de13feed44)), closes [#209](https://github.com/SebastienDegodez/skraft-plugin/issues/209) [#217](https://github.com/SebastienDegodez/skraft-plugin/issues/217)
* **engine:** give Init an outcome code and journal an agent the host cannot start ([bf3bb64](https://github.com/SebastienDegodez/skraft-plugin/commit/bf3bb64d9ca43864685a3990ac7446287b3f2e3b)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **engine:** Init, RunPipeline (RESEARCH) and Observe on a hash-chained journal ([f856670](https://github.com/SebastienDegodez/skraft-plugin/commit/f856670e10044e831983a02be08a4dabf4d3f7f1)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **engine:** la revue DELIVER appelle review.skraft.dot ; workflows éjectés dans .skraft/ ([#281](https://github.com/SebastienDegodez/skraft-plugin/issues/281)) ([73ffd5c](https://github.com/SebastienDegodez/skraft-plugin/commit/73ffd5c7817da7e831e9c098f894811a6bae027b)), closes [#238](https://github.com/SebastienDegodez/skraft-plugin/issues/238)
* **engine:** le graphe du run, les revues et les gates dans Observe et le panneau, boutons de réponse, qa-report.md ([#284](https://github.com/SebastienDegodez/skraft-plugin/issues/284)) ([e76c45d](https://github.com/SebastienDegodez/skraft-plugin/commit/e76c45de8a2a38c310dbe59c610e20ddd4d3e6c8)), closes [#220](https://github.com/SebastienDegodez/skraft-plugin/issues/220)
* **engine:** le run commente l'issue de sa story à chaque phase et à la fin (V2 lot 8c) ([#276](https://github.com/SebastienDegodez/skraft-plugin/issues/276)) ([618e2c3](https://github.com/SebastienDegodez/skraft-plugin/commit/618e2c3fb70ca2914c16e2e912a990b4fbffd85b)), closes [#220](https://github.com/SebastienDegodez/skraft-plugin/issues/220) [#220](https://github.com/SebastienDegodez/skraft-plugin/issues/220)
* **engine:** le run se termine par une PR en brouillon décrite depuis le journal (V2 lot 8a) ([#273](https://github.com/SebastienDegodez/skraft-plugin/issues/273)) ([cf00fd9](https://github.com/SebastienDegodez/skraft-plugin/commit/cf00fd9c4a474d80032befdbf8f67f1fbf065961)), closes [#220](https://github.com/SebastienDegodez/skraft-plugin/issues/220)
* **engine:** phases DESIGN, DISTILL, DELIVER sur un workflow DOT (V2 lot 3) ([#233](https://github.com/SebastienDegodez/skraft-plugin/issues/233)) ([758de10](https://github.com/SebastienDegodez/skraft-plugin/commit/758de10b682f54b2d8ab53213144dd8bd9f41044)), closes [#164](https://github.com/SebastienDegodez/skraft-plugin/issues/164) [#215](https://github.com/SebastienDegodez/skraft-plugin/issues/215)
* **engine:** revue en code — lentilles en parallèle, réfutation, verdict calculé (V2 lot 4) ([#236](https://github.com/SebastienDegodez/skraft-plugin/issues/236)) ([45aa007](https://github.com/SebastienDegodez/skraft-plugin/commit/45aa007cbe52528e4b2ef1322499a2fa979b961b)), closes [testability#layout](https://github.com/SebastienDegodez/testability/issues/layout) [test-integrity#patch](https://github.com/SebastienDegodez/test-integrity/issues/patch) [#216](https://github.com/SebastienDegodez/skraft-plugin/issues/216)
* **engine:** revues en fan-out avec un nœud par lentille, et nœuds obligatoires ([#279](https://github.com/SebastienDegodez/skraft-plugin/issues/279)) ([0fcd0e3](https://github.com/SebastienDegodez/skraft-plugin/commit/0fcd0e39719a82cbc29b0966e5078c96c700b4c5)), closes [#237](https://github.com/SebastienDegodez/skraft-plugin/issues/237) [#239](https://github.com/SebastienDegodez/skraft-plugin/issues/239)
* **engine:** skraft migrate convertit les runs v1 en cours et la configuration v1 ([#286](https://github.com/SebastienDegodez/skraft-plugin/issues/286)) ([0c3ee70](https://github.com/SebastienDegodez/skraft-plugin/commit/0c3ee706458381d6868709635f0370ead703d476)), closes [#223](https://github.com/SebastienDegodez/skraft-plugin/issues/223)
* **engine:** skraft review --pr revoit une pull request seule par le workflow review ([#287](https://github.com/SebastienDegodez/skraft-plugin/issues/287)) ([59a93f3](https://github.com/SebastienDegodez/skraft-plugin/commit/59a93f36044df6d3b766f27e459bc721a9f4c70a)), closes [#240](https://github.com/SebastienDegodez/skraft-plugin/issues/240)
* **engine:** tracking folder adapters and the skraft init / status commands ([dfae74e](https://github.com/SebastienDegodez/skraft-plugin/commit/dfae74e62c9a2d62c419db2dc0f6052227934cb0)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **engine:** un seul pilote par run (bail de session) et journal signé, avec adopt ([#280](https://github.com/SebastienDegodez/skraft-plugin/issues/280)) ([12d5bfe](https://github.com/SebastienDegodez/skraft-plugin/commit/12d5bfe2513e43526de46f1dd2d1725f32d9d3b9)), closes [#230](https://github.com/SebastienDegodez/skraft-plugin/issues/230) [#242](https://github.com/SebastienDegodez/skraft-plugin/issues/242)
* **engine:** walking skeleton of the V2 engine ([2e3483f](https://github.com/SebastienDegodez/skraft-plugin/commit/2e3483f8cfb2e08388a44a03dbb5e7a6a9d1fcc0)), closes [#212](https://github.com/SebastienDegodez/skraft-plugin/issues/212)
* **eng:** v1/v2 regression harness ([3e36578](https://github.com/SebastienDegodez/skraft-plugin/commit/3e36578405f903a29b476e0f37442371ff6586bb)), closes [#212](https://github.com/SebastienDegodez/skraft-plugin/issues/212)
* **skraft-backlog:** prd-backlog — corrections mécaniques en code, revue story par story, corrections assistées, cadrage, création épic par épic ([#265](https://github.com/SebastienDegodez/skraft-plugin/issues/265)) ([3d749d2](https://github.com/SebastienDegodez/skraft-plugin/commit/3d749d2204561e01c22791519bfe431455b28083)), closes [#211](https://github.com/SebastienDegodez/skraft-plugin/issues/211)
* **vscode:** SDK Copilot et boucle de repli skraft next/record (V2 lot 10) ([#272](https://github.com/SebastienDegodez/skraft-plugin/issues/272)) ([15e1608](https://github.com/SebastienDegodez/skraft-plugin/commit/15e16089d0dac7264b1a64c68d4457b279fc101b)), closes [#222](https://github.com/SebastienDegodez/skraft-plugin/issues/222)

### 🐛 Bug Fixes

* **agents:** the launcher relays a Claude Code run as started, a Copilot run by its outcome ([b6d71c8](https://github.com/SebastienDegodez/skraft-plugin/commit/b6d71c8854ff8f0e5f5456842316c0200a6871fc)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **backlog:** le token APM n'atteint plus les sorties d'étape (gh-aw CTR-017) ([#269](https://github.com/SebastienDegodez/skraft-plugin/issues/269)) ([901f8db](https://github.com/SebastienDegodez/skraft-plugin/commit/901f8db2e6c1c41ceed0da3e2b5f719743d2f628)), closes [#218](https://github.com/SebastienDegodez/skraft-plugin/issues/218)
* **brownfield:** characterize-brownfield écrit le document demandé malgré une confiance moyenne ([#275](https://github.com/SebastienDegodez/skraft-plugin/issues/275)) ([7f322ac](https://github.com/SebastienDegodez/skraft-plugin/commit/7f322ac5da00c39408f02150f20960e7a38424a5)), closes [#221](https://github.com/SebastienDegodez/skraft-plugin/issues/221)
* **copilot:** le pilote respecte le contrat d'ADR-002 ([#244](https://github.com/SebastienDegodez/skraft-plugin/issues/244)–[#250](https://github.com/SebastienDegodez/skraft-plugin/issues/250)) ([#271](https://github.com/SebastienDegodez/skraft-plugin/issues/271)) ([3b37529](https://github.com/SebastienDegodez/skraft-plugin/commit/3b3752996a6e755449d8e3f91cf439fd11533e64)), closes [#245](https://github.com/SebastienDegodez/skraft-plugin/issues/245) [#246](https://github.com/SebastienDegodez/skraft-plugin/issues/246) [#247](https://github.com/SebastienDegodez/skraft-plugin/issues/247) [#248](https://github.com/SebastienDegodez/skraft-plugin/issues/248) [#249](https://github.com/SebastienDegodez/skraft-plugin/issues/249)
* **drivers:** a rejected ctx.agent stops the run; /skraft status and help are not slugs ([50cef04](https://github.com/SebastienDegodez/skraft-plugin/commit/50cef041084daae3ca4366b0e843fd16bad0d05b)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **engine:** harden RESEARCH after review ([d9ddde9](https://github.com/SebastienDegodez/skraft-plugin/commit/d9ddde9376e55ce8f3d298561a6bdc3c8f1588ed)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* **evals:** chaque bras Vally démarre hors du dépôt ([#256](https://github.com/SebastienDegodez/skraft-plugin/issues/256)) ([a45182a](https://github.com/SebastienDegodez/skraft-plugin/commit/a45182a64a746b97d284830af7e1218b31d8003a)), closes [#218](https://github.com/SebastienDegodez/skraft-plugin/issues/218)
* **tooling:** local CI isolated from the pushed repository; APM token scoped for gh-aw strict mode ([#234](https://github.com/SebastienDegodez/skraft-plugin/issues/234)) ([322835a](https://github.com/SebastienDegodez/skraft-plugin/commit/322835a4bef5f80ca5cf47153a9b122817cdbff2))
* **tooling:** no Copilot hook copy for a manifest that only declares mod modules ([f97fe40](https://github.com/SebastienDegodez/skraft-plugin/commit/f97fe40dd1247427489cadb2313bf85ac2b06c19)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)

### ♻️ Refactoring

* agents et skills — migration et élagage (V2 lot 6) ([#254](https://github.com/SebastienDegodez/skraft-plugin/issues/254)) ([070a5da](https://github.com/SebastienDegodez/skraft-plugin/commit/070a5dab4a3d59c644c8ae627d622e139a4916ae)), closes [#132](https://github.com/SebastienDegodez/skraft-plugin/issues/132) [#218](https://github.com/SebastienDegodez/skraft-plugin/issues/218)
* **application:** group use cases and helpers by feature ([d55e348](https://github.com/SebastienDegodez/skraft-plugin/commit/d55e348f0d5d4827802972cb48b47b202acd3693))
* **evals:** un seul fichier pour les noms de modèles ; deux contradictions entre skills levées ([#267](https://github.com/SebastienDegodez/skraft-plugin/issues/267)) ([c244b3b](https://github.com/SebastienDegodez/skraft-plugin/commit/c244b3b05fd1ce7aafa390a119712b97092e0251)), closes [#261](https://github.com/SebastienDegodez/skraft-plugin/issues/261) [#262](https://github.com/SebastienDegodez/skraft-plugin/issues/262)
* remove the v1 engine from the V2 branch ([3d4d113](https://github.com/SebastienDegodez/skraft-plugin/commit/3d4d113212d0f294c75f6868b3283467efe8d637)), closes [#212](https://github.com/SebastienDegodez/skraft-plugin/issues/212)

### 📝 Documentation

* hash contract of events.jsonl, run.stopped, mod check commands ([a1df2a5](https://github.com/SebastienDegodez/skraft-plugin/commit/a1df2a5aaae53ce098f817746ee498f148d39314)), closes [#213](https://github.com/SebastienDegodez/skraft-plugin/issues/213)
* la documentation décrit la V2 (README, architecture, site FR/EN, référence CLI) ([#288](https://github.com/SebastienDegodez/skraft-plugin/issues/288)) ([9d61777](https://github.com/SebastienDegodez/skraft-plugin/commit/9d617779408cc533e993473ca2783aef56abf614)), closes [#223](https://github.com/SebastienDegodez/skraft-plugin/issues/223)
* **site:** handbook Diátaxis réécrit pour la V2 (FR/EN) ([#232](https://github.com/SebastienDegodez/skraft-plugin/issues/232)) ([4500a59](https://github.com/SebastienDegodez/skraft-plugin/commit/4500a59bf59c30196717ee5bd6f87418b84c19e5)), closes [#214](https://github.com/SebastienDegodez/skraft-plugin/issues/214)
* **skills:** le seuil de mutation est jugé par le moteur depuis le rapport ([#266](https://github.com/SebastienDegodez/skraft-plugin/issues/266)) ([9f435ad](https://github.com/SebastienDegodez/skraft-plugin/commit/9f435ad3487785bbd5f019d4a51385191b1116c0)), closes [#219](https://github.com/SebastienDegodez/skraft-plugin/issues/219)
* V2 plan, ADR-001 and a rewritten AGENTS.md ([4e9613e](https://github.com/SebastienDegodez/skraft-plugin/commit/4e9613e02ca9883d8e231ba3d3a35d05b8684926)), closes [#212](https://github.com/SebastienDegodez/skraft-plugin/issues/212)

## [1.18.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.18.1...v1.18.2) (2026-11-25)

### 🐛 Bug Fixes

* **skraft-framework:** address [#656](https://github.com/SebastienDegodez/skraft-plugin/issues/656) review on DESIGN matrix, ADR gate, checkpoint resume and eval ([#672](https://github.com/SebastienDegodez/skraft-plugin/issues/672)) ([7643fd9](https://github.com/SebastienDegodez/skraft-plugin/commit/7643fd93ec84be47370254c72f2b0afdf8c0468c)), closes [#670](https://github.com/SebastienDegodez/skraft-plugin/issues/670) [#671](https://github.com/SebastienDegodez/skraft-plugin/issues/671) [#670](https://github.com/SebastienDegodez/skraft-plugin/issues/670) [#670](https://github.com/SebastienDegodez/skraft-plugin/issues/670) [#670](https://github.com/SebastienDegodez/skraft-plugin/issues/670) [#654](https://github.com/SebastienDegodez/skraft-plugin/issues/654)

## [1.18.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.18.0...v1.18.1) (2026-11-25)

### ⚡ Performance

* **skraft-framework:** the v1 architect and its reviewer follow the v2 design rules ([#658](https://github.com/SebastienDegodez/skraft-plugin/issues/658)) ([35291e5](https://github.com/SebastienDegodez/skraft-plugin/commit/35291e52da4b8fdaa88f4eb1f257f8acdbb58902)), closes [#654](https://github.com/SebastienDegodez/skraft-plugin/issues/654)

## [1.18.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.17.2...v1.18.0) (2026-11-25)

### ✨ Features

* **skraft-framework:** developer questions through the host's question tool, lighter outside-in-tdd, DESIGN and DISTILL reviewers on Sonnet ([#660](https://github.com/SebastienDegodez/skraft-plugin/issues/660)) ([6f90f32](https://github.com/SebastienDegodez/skraft-plugin/commit/6f90f3271e022e97e28d7917c8f480290008d435))

## [1.17.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.17.1...v1.17.2) (2026-11-25)

### 🐛 Bug Fixes

* **ci:** local CI runs its gates without Git's repository variables ([#664](https://github.com/SebastienDegodez/skraft-plugin/issues/664)) ([4d94778](https://github.com/SebastienDegodez/skraft-plugin/commit/4d947783c146ecc17e486ccdb962e74c2f022ab4)), closes [#663](https://github.com/SebastienDegodez/skraft-plugin/issues/663)
* **quality-gates:** DELIVER evidence contract v7 ([#653](https://github.com/SebastienDegodez/skraft-plugin/issues/653)) ([7a368e1](https://github.com/SebastienDegodez/skraft-plugin/commit/7a368e10cc9aa3fb95dd56ad4a6b91e77bbcd60f)), closes [#661](https://github.com/SebastienDegodez/skraft-plugin/issues/661) [#663](https://github.com/SebastienDegodez/skraft-plugin/issues/663)

### ⚡ Performance

* **skraft-framework:** faster, assisted RESEARCH and DESIGN with stricter ADRs ([#656](https://github.com/SebastienDegodez/skraft-plugin/issues/656)) ([f8e73b7](https://github.com/SebastienDegodez/skraft-plugin/commit/f8e73b749170667156aa82400821760ff447a1bd)), closes [#654](https://github.com/SebastienDegodez/skraft-plugin/issues/654) [#654](https://github.com/SebastienDegodez/skraft-plugin/issues/654)

## [1.17.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.17.0...v1.17.1) (2026-11-23)

### 🐛 Bug Fixes

* **skraft-framework:** give test-only rework a commit shape the review accepts ([#652](https://github.com/SebastienDegodez/skraft-plugin/issues/652)) ([45744da](https://github.com/SebastienDegodez/skraft-plugin/commit/45744da8df2f3e024f93fbe43b36a0bbf91e1181))
* **skraft-framework:** never run mutation testing in the pipeline ([#651](https://github.com/SebastienDegodez/skraft-plugin/issues/651)) ([8b8de08](https://github.com/SebastienDegodez/skraft-plugin/commit/8b8de08f0fd51b65dbd82f7856fad62741f0b6cc))

## [1.17.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.16.1...v1.17.0) (2026-11-21)

### ✨ Features

* **quality-gates:** mutation becomes the developer's command, run and judged by one gate ([#607](https://github.com/SebastienDegodez/skraft-plugin/issues/607)) ([c8b9946](https://github.com/SebastienDegodez/skraft-plugin/commit/c8b994617b8a9dfbab1b14210697c76053efa72e)), closes [#640](https://github.com/SebastienDegodez/skraft-plugin/issues/640)

## [1.16.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.15.3...v1.16.0) (2026-11-11)

### ✨ Features

* **agents:** Copilot models 5.5/6 + skill tool for all agents ([#572](https://github.com/SebastienDegodez/skraft-plugin/issues/572)) ([0e32d72](https://github.com/SebastienDegodez/skraft-plugin/commit/0e32d72c56eb9284a38bc143dc67075c7ea4da6b))

### 🐛 Bug Fixes

* **agents:** align native capabilities and read-only review ownership ([#570](https://github.com/SebastienDegodez/skraft-plugin/issues/570)) ([a3c97ad](https://github.com/SebastienDegodez/skraft-plugin/commit/a3c97adb37dcae803bd31eb97fbe3a16cdc7acaf))

### ⚡ Performance

* **agents:** commit one green per scenario, inner TDD uncommitted ([#569](https://github.com/SebastienDegodez/skraft-plugin/issues/569)) ([8f094fe](https://github.com/SebastienDegodez/skraft-plugin/commit/8f094fe832bf993a6a0ed2af4f21ea79faee09e7)), closes [#8](https://github.com/SebastienDegodez/skraft-plugin/issues/8) [#567](https://github.com/SebastienDegodez/skraft-plugin/issues/567) [#561](https://github.com/SebastienDegodez/skraft-plugin/issues/561)

## [1.15.3](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.15.2...v1.15.3) (2026-10-30)

### 🐛 Bug Fixes

* **site:** réparer le déploiement (AGENTVIZ épinglé via npm, une seule alpha) ([#381](https://github.com/SebastienDegodez/skraft-plugin/issues/381)) ([1e5c5b0](https://github.com/SebastienDegodez/skraft-plugin/commit/1e5c5b0185b7422d022b79d2d7665e7d42d6d81a)), closes [#376](https://github.com/SebastienDegodez/skraft-plugin/issues/376) [#375](https://github.com/SebastienDegodez/skraft-plugin/issues/375) [#375](https://github.com/SebastienDegodez/skraft-plugin/issues/375) [#376](https://github.com/SebastienDegodez/skraft-plugin/issues/376)

## [1.15.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.15.1...v1.15.2) (2026-10-29)

### 🐛 Bug Fixes

* **docs:** publier la doc de la branche integration/v2-next ([#364](https://github.com/SebastienDegodez/skraft-plugin/issues/364)) ([6dbe45f](https://github.com/SebastienDegodez/skraft-plugin/commit/6dbe45fdcf5ea7af5c53f599bba16a9a11396dbc))

## [1.15.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.15.0...v1.15.1) (2026-10-11)

### 🐛 Bug Fixes

* **ci:** keep agent evaluation verdicts advisory under the Actions shell ([#205](https://github.com/SebastienDegodez/skraft-plugin/issues/205)) ([d4f76e1](https://github.com/SebastienDegodez/skraft-plugin/commit/d4f76e12057dd33362f8bf7649df2a56a3d0bf6d))

## [1.15.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.14.1...v1.15.0) (2026-10-11)

### ✨ Features

* two self-contained plugins — self-contained skills in skraft, the backlog in skraft-backlog ([#204](https://github.com/SebastienDegodez/skraft-plugin/issues/204)) ([2406fc7](https://github.com/SebastienDegodez/skraft-plugin/commit/2406fc70f7d4ef61f11e464f894b99fb9617c307))

## [1.14.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.14.0...v1.14.1) (2026-10-09)

### 🐛 Bug Fixes

* **hooks:** restrict G8 to the orchestrator, let unnamed callers pass ([#207](https://github.com/SebastienDegodez/skraft-plugin/issues/207)) ([7d8a422](https://github.com/SebastienDegodez/skraft-plugin/commit/7d8a42282406229d9ddfef3a9f9d4697932dd19d)), closes [#206](https://github.com/SebastienDegodez/skraft-plugin/issues/206)

## [1.14.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.13.0...v1.14.0) (2026-10-09)

### ✨ Features

* **skills:** TypeScript stack adapters — Vitest gates, StrykerJS mutation, MSW and Microcks mocking ([#202](https://github.com/SebastienDegodez/skraft-plugin/issues/202)) ([700b6e2](https://github.com/SebastienDegodez/skraft-plugin/commit/700b6e22377fabd7be87c5f946cfc939bc614f6e)), closes [#201](https://github.com/SebastienDegodez/skraft-plugin/issues/201)

### 📝 Documentation

* **plugin:** rewrite the README for the people who install SKRAFT ([#203](https://github.com/SebastienDegodez/skraft-plugin/issues/203)) ([2e01aed](https://github.com/SebastienDegodez/skraft-plugin/commit/2e01aed7db06ec9266a44757c6b5aa0ca088d1b0))

## [1.13.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.12.0...v1.13.0) (2026-10-09)

### ✨ Features

* **skills:** clean-architecture-react, with its Vally spec and ESLint guard ([#201](https://github.com/SebastienDegodez/skraft-plugin/issues/201)) ([902d3e6](https://github.com/SebastienDegodez/skraft-plugin/commit/902d3e68b4a3d549b3eaff9b55dc6d929ddb61be))

## [1.12.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.11.0...v1.12.0) (2026-10-09)

### ✨ Features

* **skills:** group each layer by feature in the .NET, Java and Python skills ([#200](https://github.com/SebastienDegodez/skraft-plugin/issues/200)) ([6009e76](https://github.com/SebastienDegodez/skraft-plugin/commit/6009e769c017935c30d9f5ed634f1ec79bbe33ba))

## [1.11.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.10.2...v1.11.0) (2026-10-08)

### ✨ Features

* **skills:** clean-architecture-python, with its Vally spec ([#198](https://github.com/SebastienDegodez/skraft-plugin/issues/198)) ([193dd3e](https://github.com/SebastienDegodez/skraft-plugin/commit/193dd3e8dedac64ab2f9c4e63b63eee1f12172e5))

## [1.10.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.10.1...v1.10.2) (2026-10-08)

### 🐛 Bug Fixes

* **hooks:** resolve Copilot v1 hook copy through ${PLUGIN_ROOT} for VS Code ([#197](https://github.com/SebastienDegodez/skraft-plugin/issues/197)) ([5b879e2](https://github.com/SebastienDegodez/skraft-plugin/commit/5b879e2b17a2abfabc51f5583fe3cabe669c8ed0))

## [1.10.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.10.0...v1.10.1) (2026-10-08)

### 🐛 Bug Fixes

* hooks cost vscode ([#189](https://github.com/SebastienDegodez/skraft-plugin/issues/189)) ([5f34c52](https://github.com/SebastienDegodez/skraft-plugin/commit/5f34c52611b07fb3eb734d55c3214b21ebceab01))

## [1.10.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.9.0...v1.10.0) (2026-10-07)

### ✨ Features

* **agents:** load clean-architecture-dotnet in DESIGN and DELIVER ([8359880](https://github.com/SebastienDegodez/skraft-plugin/commit/835988095f09234828105bdae60d308827e7efaa))
* **agents:** load clean-architecture-java in DESIGN and DELIVER ([3ef52f1](https://github.com/SebastienDegodez/skraft-plugin/commit/3ef52f1366227b56c5f8dd52d22cbfb066c78cc7))
* **skills:** add a minimal clean-architecture-java skill ([009466c](https://github.com/SebastienDegodez/skraft-plugin/commit/009466c121a34d73deee804896275d21d8b234eb))
* **skills:** carry CQS, read models, aggregate creation and access rules in Java ([557c412](https://github.com/SebastienDegodez/skraft-plugin/commit/557c4125eff02992b3481eecfb8283a0f0acb6f3))
* **skills:** import clean-architecture-dotnet from copilot-instructions ([74021b1](https://github.com/SebastienDegodez/skraft-plugin/commit/74021b13560ed159d6e4ee8d239ddf96582c6b2e))

### 🐛 Bug Fixes

* **agents,skills:** read clean-architecture-testing at startup, make skills trigger on feature requests ([413caa5](https://github.com/SebastienDegodez/skraft-plugin/commit/413caa51d0b0ca87e5d276c98ac76b2bf690444e))
* **agents:** load only the Clean Architecture skill of the repo's stack ([385d4c9](https://github.com/SebastienDegodez/skraft-plugin/commit/385d4c923f413038e119b73aa7ab3d71f33d98a4))
* **evals:** keep braces out of the clean-architecture prompts ([3c4e576](https://github.com/SebastienDegodez/skraft-plugin/commit/3c4e5765c8227453855a22fe963f29edcc559a7a))
* **evals:** pass vally lint --strict and close the review gaps ([b633817](https://github.com/SebastienDegodez/skraft-plugin/commit/b633817093bf477666b15b122dbab4439a27a564))
* **evals:** stage the clean-architecture fixtures beside their specs ([1588051](https://github.com/SebastienDegodez/skraft-plugin/commit/158805140ebd8988b0a96a8f62e1a7eed7a51738))
* **skills:** make every .NET command return nothing, as the skill teaches ([d776934](https://github.com/SebastienDegodez/skraft-plugin/commit/d7769346e67dd905e458e044e2cad2a59a5a8d0b))
* **skills:** make the .NET scaffold build and follow the reference graph ([8acb0e3](https://github.com/SebastienDegodez/skraft-plugin/commit/8acb0e300fd905826094fc58ea0242aeef93dce8))
* **skills:** name cross-skill references instead of linking them ([0a2d8ff](https://github.com/SebastienDegodez/skraft-plugin/commit/0a2d8ffea37214951cc85c67b6de32ffa56669d6))
* **skills:** place repository interfaces by one rule across the guidance ([a7b018f](https://github.com/SebastienDegodez/skraft-plugin/commit/a7b018fff8083b4eeb744c25b42d2ea6656b10ee))
* **skills:** point the .NET NetArchTest links inside the plugin ([5c5ba91](https://github.com/SebastienDegodez/skraft-plugin/commit/5c5ba9134035870c00b7a40114e0f8884f4ef85d))

### ♻️ Refactoring

* **agents:** use Clean Architecture vocabulary instead of ports and adapters ([c95ab93](https://github.com/SebastienDegodez/skraft-plugin/commit/c95ab93dff469ea6fb080e7c05be89b0be368147))
* **skills:** drop .NET guidance the model already follows unaided ([b2df96a](https://github.com/SebastienDegodez/skraft-plugin/commit/b2df96a05c0ac5a404f660327ec7da0978760dc3))
* **skills:** drop the adapter wording from the .NET layer reference ([a7717a5](https://github.com/SebastienDegodez/skraft-plugin/commit/a7717a5a8385e631808646b0e9f681163fda8b15))
* **skills:** shape clean-architecture-dotnet like the Java skill, details in references ([db16271](https://github.com/SebastienDegodez/skraft-plugin/commit/db162718f104e069cd826b9024614e7c430fb130))

## [1.9.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.8.0...v1.9.0) (2026-10-04)

### ✨ Features

* **skills:** allow-list the business code in the architecture guard ([d745e45](https://github.com/SebastienDegodez/skraft-plugin/commit/d745e45f8810488e3f74db61db48de1f1fd0f14a))
* **skills:** trigger clean-architecture-testing on adapter coverage ([6c38cf9](https://github.com/SebastienDegodez/skraft-plugin/commit/6c38cf95ced251288e702afc9d10fb21fed347ac))

### 🐛 Bug Fixes

* **evals:** inline the Spring fixture list so a single-stimulus pilot resolves ([52bfbe7](https://github.com/SebastienDegodez/skraft-plugin/commit/52bfbe728b1c3de61f1517cc2f07524c3bcaa252))
* **evals:** keep Maven graders off Vally's output buffer ([13f6fa9](https://github.com/SebastienDegodez/skraft-plugin/commit/13f6fa9cbdc9e74db5d1814c63027e72259917c3))
* **evals:** store the Spring fixture under the Windows path budget ([6d3df94](https://github.com/SebastienDegodez/skraft-plugin/commit/6d3df94e4f10dfb048298232187faf9419c9594b))
* **skills:** make project references the layer dependency rule ([d13e0c3](https://github.com/SebastienDegodez/skraft-plugin/commit/d13e0c3319e17a299e27cf213ef0e5eaf99cba3f))
* **skills:** make the Java examples runnable and close the pom guard gap ([a2d052f](https://github.com/SebastienDegodez/skraft-plugin/commit/a2d052f74a1b7e7fd0ab59fc65dfd4bdf9c8f069))

### ♻️ Refactoring

* **skills:** condense the Java example into a module graph ([17cb8b4](https://github.com/SebastienDegodez/skraft-plugin/commit/17cb8b48527967466cb1e92f5848cfe64d16e516))

### 📝 Documentation

* **evals:** drop personal account names from the run notes ([5b61647](https://github.com/SebastienDegodez/skraft-plugin/commit/5b61647ae950395760c1344071f6026f466e6a9b))
* **evals:** record the full Stage C result and its three instrument defects ([8379b83](https://github.com/SebastienDegodez/skraft-plugin/commit/8379b83ff471fd831023c6fd8d3c8cf67675bd38))
* **evals:** record the Spring Boot block pilot and the framework-leak gap ([53ea8dd](https://github.com/SebastienDegodez/skraft-plugin/commit/53ea8ddb012a72ef5d95d81b01376fcbade3add0))
* **evals:** record the Spring Boot Stage B pilot and the reference rule ([043d427](https://github.com/SebastienDegodez/skraft-plugin/commit/043d42753e43f9d2d8dc194212c0f0531c203d68))
* **skills:** add self-contained Java examples for clean-architecture-testing ([c991619](https://github.com/SebastienDegodez/skraft-plugin/commit/c99161974bde8ff3905d9e701654d57e8e9b27a4))
* **skills:** state one project-reference graph across the guidance ([062ef0e](https://github.com/SebastienDegodez/skraft-plugin/commit/062ef0e566136ee35a4b076c4b8cf9a1b610937e))
* **skills:** trim redundant text and shrink decision-tree graphs ([4f6979e](https://github.com/SebastienDegodez/skraft-plugin/commit/4f6979e4e0cbb9113a68eb16fb3e9879ce6e62f0))

## [1.8.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.7.1...v1.8.0) (2026-10-02)

### ✨ Features

* **eng:** add flaky state for agent conformance verdicts ([9f01d53](https://github.com/SebastienDegodez/skraft-plugin/commit/9f01d53fe544d763d560cf24130a5d1c3c5a5598))
* **skills:** lead outside-in-tdd and quality-gates-javascript with triggers ([91db9c9](https://github.com/SebastienDegodez/skraft-plugin/commit/91db9c9fd467e70e42429e2ca566dc5b603fa894))

### 🐛 Bug Fixes

* **agents:** resolve review findings on SKRAFT agent chaining ([bcbc7df](https://github.com/SebastienDegodez/skraft-plugin/commit/bcbc7df6a9def1919c06899aa851884f5fc922c7))
* **skraft-framework:** normalize review verdict spelling in artifact CLI ([2faec32](https://github.com/SebastienDegodez/skraft-plugin/commit/2faec32c60d27d2f9b46dc71e9389bef0366eb05))
* **skraft-framework:** stop stray quotes from masking structural scan code ([258591e](https://github.com/SebastienDegodez/skraft-plugin/commit/258591e0b5ed44e67852519f10cbd99491332c06))

## [1.7.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.7.0...v1.7.1) (2026-09-29)

### 🐛 Bug Fixes

* **evals:** keep a command-shaped VALLY word-split ([577a4fe](https://github.com/SebastienDegodez/skraft-plugin/commit/577a4fe45d353b81ee04e86e07c5ac1904112fc6)), closes [#160](https://github.com/SebastienDegodez/skraft-plugin/issues/160)
* **evals:** move the fixtures' architecture tests out of the fast suite ([ae58cea](https://github.com/SebastienDegodez/skraft-plugin/commit/ae58ceab27ec8d94d7655b48b56c95634f324c64))
* **evals:** repair the two breaks that stop a run before it starts ([e3f8027](https://github.com/SebastienDegodez/skraft-plugin/commit/e3f8027cc490d4f50c831e73acdac30c64b696af))
* **evals:** shorten the clean-architecture-testing fixture path ([4f810a8](https://github.com/SebastienDegodez/skraft-plugin/commit/4f810a8a035dfc0f0119b2273e328ccf18ad1ce7)), closes [#176](https://github.com/SebastienDegodez/skraft-plugin/issues/176)

### 📝 Documentation

* **evals:** record why an instrument is shaped the way it is ([6ef9cd8](https://github.com/SebastienDegodez/skraft-plugin/commit/6ef9cd8d1c990c040e538479852f00f12f46e9a8))
* **evals:** record why the clean-architecture-testing measurement did not run ([839c12f](https://github.com/SebastienDegodez/skraft-plugin/commit/839c12ff1321744f11f14a3b448bed00c953edcf))

## [1.7.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.6.1...v1.7.0) (2026-09-28)

### ✨ Features

* **deliver:** make the software engineer consume the DISTILL test plan ([42f0204](https://github.com/SebastienDegodez/skraft-plugin/commit/42f020487133c045e3f3b522a51f87c12b5aabd8))

## [1.6.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.6.0...v1.6.1) (2026-09-25)

### 🐛 Bug Fixes

* **ci:** use supported Copilot model ([e982029](https://github.com/SebastienDegodez/skraft-plugin/commit/e9820299e286290d29e9ff9d5f3e73af9a4dd792))

### 📝 Documentation

* **mikado-method:** update LICENSE and provenance details for clarity ([ed6345f](https://github.com/SebastienDegodez/skraft-plugin/commit/ed6345fee13980da5af5858021cf59354fd9650b))
* **mikado-method:** update LICENSE link for clarity ([3412e5e](https://github.com/SebastienDegodez/skraft-plugin/commit/3412e5e9f481f8fb7c6f052ccce5a2ee97719778))

## [1.6.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.5.2...v1.6.0) (2026-09-25)

### ✨ Features

* **plugin:** adopt Agent Plugins 1.0 layout with per-client manifests ([3d16966](https://github.com/SebastienDegodez/skraft-plugin/commit/3d16966f4f88221e1829026f813f59dee248b079)), closes [#151](https://github.com/SebastienDegodez/skraft-plugin/issues/151)
* **plugin:** ship the Copilot hook manifest inside the plugin ([48e14c7](https://github.com/SebastienDegodez/skraft-plugin/commit/48e14c76e80a7aef26a55584424fc50dc8d77cb0)), closes [#151](https://github.com/SebastienDegodez/skraft-plugin/issues/151)

### 🐛 Bug Fixes

* **marketplace:** declare a description on every marketplace manifest ([ab52ffe](https://github.com/SebastienDegodez/skraft-plugin/commit/ab52ffe8d24c2c3db5dc361da6c36dcd90b23055))
* **marketplace:** point every harness at the plugin directory ([0f47c89](https://github.com/SebastienDegodez/skraft-plugin/commit/0f47c89c32b2d6217a0404251f32aaa3a43dfc6a)), closes [#151](https://github.com/SebastienDegodez/skraft-plugin/issues/151)
* **plugin:** move agent assets out of the agent discovery root ([3bb6f18](https://github.com/SebastienDegodez/skraft-plugin/commit/3bb6f189d20c21530766f9ec129792222f7f9815))
* **release:** stop versioning the deleted Cursor manifest ([9937f27](https://github.com/SebastienDegodez/skraft-plugin/commit/9937f2759e25a46810d9de2c5e18f52a910cbff2))
* **scan-drift:** resolve the chain by descriptor lookup, not string transform ([62bca18](https://github.com/SebastienDegodez/skraft-plugin/commit/62bca18ea147645ca46a84c6ff698af8c75b627a)), closes [#150](https://github.com/SebastienDegodez/skraft-plugin/issues/150)
* **scan-drift:** resolve the orchestrator chain to slugs ([e8f9b32](https://github.com/SebastienDegodez/skraft-plugin/commit/e8f9b3266fe969afc4978214bf919ee9c147b74a)), closes [#150](https://github.com/SebastienDegodez/skraft-plugin/issues/150)

### 📝 Documentation

* add anti-hallucination scope and ROI limits to 6 handbook pages (EN + FR) ([#144](https://github.com/SebastienDegodez/skraft-plugin/issues/144)) ([569e031](https://github.com/SebastienDegodez/skraft-plugin/commit/569e031073007e95cff9bb48faa575e1be3e2286))
* document the release contract ([52ae6e1](https://github.com/SebastienDegodez/skraft-plugin/commit/52ae6e1dbed1b48a9ca8643ea0b979175223d4e5))
* **evaluation:** reconcile the three statements about agent coverage ([#157](https://github.com/SebastienDegodez/skraft-plugin/issues/157)) ([f2a11d9](https://github.com/SebastienDegodez/skraft-plugin/commit/f2a11d9952bb8c4956326e1ea69e917b18648067))
* **evaluation:** state the discordant-pair floor where specs are budgeted ([#158](https://github.com/SebastienDegodez/skraft-plugin/issues/158)) ([f838f7c](https://github.com/SebastienDegodez/skraft-plugin/commit/f838f7ca2350af78c07cac0725533b14a22b24cf))
* **skill-evaluation:** describe the two instruments and the two tests ([#156](https://github.com/SebastienDegodez/skraft-plugin/issues/156)) ([e738505](https://github.com/SebastienDegodez/skraft-plugin/commit/e73850563ff9530a6490931ccf2d41c1835b8279))
* **specs:** align the config template AC with its own heading ([c264e1a](https://github.com/SebastienDegodez/skraft-plugin/commit/c264e1adb1b954aa6b6c9a8c2fa1ba64a010ec8d))
* **specs:** repoint template paths to the plugin assets directory ([3fc6714](https://github.com/SebastienDegodez/skraft-plugin/commit/3fc67142bacc9e770d4b0ac8cc11aa2ada57b1e0))
* **sync:** remove skraft-quality-bar from skraft-orchestrator skills index ([#148](https://github.com/SebastienDegodez/skraft-plugin/issues/148)) ([dbc97f5](https://github.com/SebastienDegodez/skraft-plugin/commit/dbc97f53211636302ab74789730d7d45d642086c))

## [1.5.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.5.1...v1.5.2) (2026-08-25)

### 📝 Documentation

* **gaps:** fix basename-exception scanner + declare lire-un-verdict exception ([#149](https://github.com/SebastienDegodez/skraft-plugin/issues/149)) ([709890c](https://github.com/SebastienDegodez/skraft-plugin/commit/709890c5ab47218ff395359de549b1751b876d08))

## [1.5.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.5.0...v1.5.1) (2026-08-06)

### ♻️ Refactoring

* **plugins:** move skraft framework into subdirectory ([08bf03c](https://github.com/SebastienDegodez/skraft-plugin/commit/08bf03c0e0bff4c6d6895786257e8eb8220a0915))

### 📝 Documentation

* **sync:** add solution-researcher derived pages and update indexes ([e838155](https://github.com/SebastienDegodez/skraft-plugin/commit/e838155f30ea475f0a242578cf04d84b8dbc911d))

## [1.5.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.4.0...v1.5.0) (2026-07-31)

### ✨ Features

* add support for researcher role in model resolution and tests ([1823936](https://github.com/SebastienDegodez/skraft-plugin/commit/18239361f4056bcb12a61bd225fd1d77049a0217))

## [1.4.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.3.1...v1.4.0) (2026-07-31)

### ✨ Features

* **agents:** separate product layer from engineering orchestrator (RPI-aligned) ([677bb13](https://github.com/SebastienDegodez/skraft-plugin/commit/677bb133740756c096bc4d0efdb1b486bdfe150f))
* **config:** add trackingLayout dial (namespaced|bare) to repo-wide config ([9b64bb5](https://github.com/SebastienDegodez/skraft-plugin/commit/9b64bb5c69263dc90ee54d0d70e11cc195d3d5a2))
* **g1:** scope dispatch-order guard to pipeline agents (active-pipeline-only) ([ffcbbf7](https://github.com/SebastienDegodez/skraft-plugin/commit/ffcbbf7cf1d91182e4391e1a62a4d2036e49b423))
* **hooks:** wire PreToolUse guards (G1 + G7/G8) into cli/hook.mjs ([776e03f](https://github.com/SebastienDegodez/skraft-plugin/commit/776e03ff59c757d87521195a78d0392a2a8401a1))
* **orchestrator:** drop the RESEARCH reviewer — evidence is citation-verifiable, not adversarially gated ([1224dd4](https://github.com/SebastienDegodez/skraft-plugin/commit/1224dd4718916ddf189d2a6a788520658ed667cb))
* **state:** resolve tracking layout (namespaced|bare) + add migrate command ([16fa8be](https://github.com/SebastienDegodez/skraft-plugin/commit/16fa8be9b83123aedce3681a368da12b459b9518))

### 🐛 Bug Fixes

* **gitignore:** ignore atomic-writer tmp/bak/corrupted files without requiring timestamp suffix ([6e3a532](https://github.com/SebastienDegodez/skraft-plugin/commit/6e3a532dd8efa1133c5384ed1b99083eb01d849a))

### ♻️ Refactoring

* **agents:** rename all agent identifiers to "Skraft - X" display convention ([a034ab5](https://github.com/SebastienDegodez/skraft-plugin/commit/a034ab58aea233149921cefa6cc7d0b979362bba))

### 📝 Documentation

* **agents:** drop "adapted from HVE-RPI" provenance framing, state equivalence only ([025ba3f](https://github.com/SebastienDegodez/skraft-plugin/commit/025ba3ff339196009f8bbfadf8b26a6b2c568988))
* **agents:** make HVE-RPI attribution concrete, not vague "counterpart" phrasing ([15c1d7d](https://github.com/SebastienDegodez/skraft-plugin/commit/15c1d7d5e3120302f7ada1837aab3b0c90ab8ec4))
* **instructions:** document namespaced|bare tracking layout + migrate ([a93213e](https://github.com/SebastienDegodez/skraft-plugin/commit/a93213e142f9d85eeef072d52c59ec59b448b5bf))
* record S3 layer separation (product/engineering, RPI-aligned) ([932ec6c](https://github.com/SebastienDegodez/skraft-plugin/commit/932ec6c888f2c5a52d28addb782e42ed12bb3611))

## [1.3.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.3.0...v1.3.1) (2026-07-20)

### ♻️ Refactoring

* **mikado-method:** 8-pass deterministic graph validator + scripts/references layout ([d68316f](https://github.com/SebastienDegodez/skraft-plugin/commit/d68316f8bdb59e9bbebe2dd4d92a8f398e342ab4))

## [1.3.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.2.0...v1.3.0) (2026-07-18)

### ✨ Features

* **brownfield:** brownfield workflows ([#129](https://github.com/SebastienDegodez/skraft-plugin/issues/129)) ([9bd0d36](https://github.com/SebastienDegodez/skraft-plugin/commit/9bd0d366fa2931212eb51c8f5c6baf87fa8beac0))

## [1.2.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.1.0...v1.2.0) (2026-07-12)

### ✨ Features

* **hooks:** US16 consumer plugin-root resolution with cache glob fallback ([#122](https://github.com/SebastienDegodez/skraft-plugin/issues/122)) ([9c1ac20](https://github.com/SebastienDegodez/skraft-plugin/commit/9c1ac20e83e66e5846e8e328ff7739699c64b746))

## [1.1.0](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.0.2...v1.1.0) (2026-07-12)

### ✨ Features

* **state-cli:** add scan-commits subcommand for commit-convention checks ([#113](https://github.com/SebastienDegodez/skraft-plugin/issues/113)) ([6305d91](https://github.com/SebastienDegodez/skraft-plugin/commit/6305d91c5472606524e24f8c6c172a258c1a30da))

## [1.0.2](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.0.1...v1.0.2) (2026-07-10)

### 🐛 Bug Fixes

* **aw:** pin copilot model in SKRAFT docs workflows to avoid retired-model engine failure ([#99](https://github.com/SebastienDegodez/skraft-plugin/issues/99)) ([f428843](https://github.com/SebastienDegodez/skraft-plugin/commit/f42884378c2a390da8053516b4d6f9e80d5bfc2d))

## [1.0.1](https://github.com/SebastienDegodez/skraft-plugin/compare/v1.0.0...v1.0.1) (2026-07-09)

### 🐛 Bug Fixes

* update model names and tools formatting across agent definitions ([#97](https://github.com/SebastienDegodez/skraft-plugin/issues/97)) ([153acaf](https://github.com/SebastienDegodez/skraft-plugin/commit/153acaf54c5a1fdf0a1fee802d6f90b8cf7897e9))

## 1.0.0 (2026-07-09)

### ✨ Features

* **adr-eligibility-gate:** add pre-draft gate skill to evaluate ADR candidates ([c86b71c](https://github.com/SebastienDegodez/skraft-plugin/commit/c86b71c170931780da9a5768aa47154519bc0ca5))
* **agent:** add craft-orchestrator, make engineer/reviewer internal subagents ([4b1e020](https://github.com/SebastienDegodez/skraft-plugin/commit/4b1e020abcadd34de33836638e85f6fd29869b8a))
* **craft-discipline:** add self-discipline checkpoints skill ([d5fedd2](https://github.com/SebastienDegodez/skraft-plugin/commit/d5fedd2c14e4951532d88c07aa5950cdebd6ae4e))
* **cross-cutting:** add contract-testing + playwright-evidence skills (iter 5-6/7) ([0c934eb](https://github.com/SebastienDegodez/skraft-plugin/commit/0c934eb0ad45bdf680f14088bc26ecd5c68c4010))
* **deps:** add genesis skill via apm (danielmeppiel/genesis) ([a39f7ca](https://github.com/SebastienDegodez/skraft-plugin/commit/a39f7caa6c641d812b26034e21dddffd396313f3))
* **design:** add DESIGN phase — 2 agents + 3 skills (iter 2/7) ([65a4bbd](https://github.com/SebastienDegodez/skraft-plugin/commit/65a4bbd3a58efcedfbffc0c055c6ca237d714633))
* **discover:** working_branch construction and local artefact paths ([5ea03e7](https://github.com/SebastienDegodez/skraft-plugin/commit/5ea03e792bd5c5265e26283c644e5426abac95f2))
* **distill:** add DISTILL phase — 2 agents + 3 skills (iter 1/7) ([21791e5](https://github.com/SebastienDegodez/skraft-plugin/commit/21791e57bf0235cdf44d5330c78b8e6c049e045f))
* first SKRAFT plugin release — HVE-compatible pipeline + handbook ([cd114d1](https://github.com/SebastienDegodez/skraft-plugin/commit/cd114d118b8432c867e0bf9ac7c9e37205fa8bd2))
* **foundation:** Clean Architecture skeleton (US1 [#47](https://github.com/SebastienDegodez/skraft-plugin/issues/47)) ([#62](https://github.com/SebastienDegodez/skraft-plugin/issues/62)) ([4071e12](https://github.com/SebastienDegodez/skraft-plugin/commit/4071e1274034c171c3f1ffc1c8a273f8dda6c6d0)), closes [#72](https://github.com/SebastienDegodez/skraft-plugin/issues/72)
* **hooks:** add Bash matcher + complete Copilot manifest for [#51](https://github.com/SebastienDegodez/skraft-plugin/issues/51) ([#78](https://github.com/SebastienDegodez/skraft-plugin/issues/78)) ([3773aa9](https://github.com/SebastienDegodez/skraft-plugin/commit/3773aa9a66388a65941467e0b17b4040ab713d43))
* implement skip DISCOVER for HVE handoff ([23565dc](https://github.com/SebastienDegodez/skraft-plugin/commit/23565dc24e5646e4d0adce4d6941ccbad40186d1))
* **orchestrator:** replace skraft-orchestrator with unified SDLC pipeline (iter 7/7) ([a04ffa9](https://github.com/SebastienDegodez/skraft-plugin/commit/a04ffa9e97adc35d3286773ee4fa871d18fa169e))
* **release:** automated GitHub releases via semantic-release + professional README ([8b2c061](https://github.com/SebastienDegodez/skraft-plugin/commit/8b2c0611047cbd58073470ba52e3eaf10b9fa049))
* **reviewer:** add 4 lens sub-agents for A7 adversarial review ([3a2958a](https://github.com/SebastienDegodez/skraft-plugin/commit/3a2958a1eb13a5d9ba261b048937ff8f9489f492))
* **reviewer:** add software-engineer-reviewer facade agent ([2620352](https://github.com/SebastienDegodez/skraft-plugin/commit/2620352b32d98b6b3df8a30d618f87b251061204))
* **skills:** add mutation-testing and test-refactoring-catalog, wire S7 in craft-discipline ([b9e0c55](https://github.com/SebastienDegodez/skraft-plugin/commit/b9e0c555ba8da4f4e924c446fb8196bac280c6a5))
* **skraft-framework:** US2 — data-driven guardrail config generator ([#65](https://github.com/SebastienDegodez/skraft-plugin/issues/65)) ([4de80e1](https://github.com/SebastienDegodez/skraft-plugin/commit/4de80e1bacb182ab9cb90bbbbdaf1b20a6c91e11))
* state write-through + repo-wide config configurateur (token economy) ([#92](https://github.com/SebastienDegodez/skraft-plugin/issues/92)) ([65431f1](https://github.com/SebastienDegodez/skraft-plugin/commit/65431f1611f0246ad37061ff81a4d38ff6724573)), closes [#60](https://github.com/SebastienDegodez/skraft-plugin/issues/60)

### 🐛 Bug Fixes

* **clean-architecture-testing:** use Gateway instead of hexagonal Port ([1670874](https://github.com/SebastienDegodez/skraft-plugin/commit/16708744023fd40bc6dd93e4c0808a06f35e1b6f))
* **handbook:** remove pattern codes from book.yml; untrack local mcp.json ([efefe74](https://github.com/SebastienDegodez/skraft-plugin/commit/efefe7443942696920d4539f692aba062f25b57e))
* **models:** update model version from Claude Sonnet 4.6 to Claude So… ([#88](https://github.com/SebastienDegodez/skraft-plugin/issues/88)) ([35fe16b](https://github.com/SebastienDegodez/skraft-plugin/commit/35fe16b5864dc79f3738c13153b39384bf815edd))
* **playwright-evidence:** rewrite skill in TypeScript, CLI-first ([2896cae](https://github.com/SebastienDegodez/skraft-plugin/commit/2896caea1ceb09d831ed5b04674eaa164ad5c147))
* **playwright-evidence:** scope evidence under deliver/{story}/ for story traceability ([50b72e4](https://github.com/SebastienDegodez/skraft-plugin/commit/50b72e454f3c8fc4ac08f9a066940debce78e254))
* **playwright-evidence:** skill captures only — agents publish ([a379a25](https://github.com/SebastienDegodez/skraft-plugin/commit/a379a25a546839c00033e10268a14698eb2f1507))
* repair gh-aw-upgrade workflow syntax ([ab9e9bc](https://github.com/SebastienDegodez/skraft-plugin/commit/ab9e9bc40b169a2cd3cda114929a79af2cbb22e8))
* **skills:** close assert.fail() wishful-thinking gap in TDD skills ([#81](https://github.com/SebastienDegodez/skraft-plugin/issues/81)) ([f0b6a6a](https://github.com/SebastienDegodez/skraft-plugin/commit/f0b6a6a0268e48738e33fb991f3003d4abefcd8a)), closes [C#-leaning](https://github.com/SebastienDegodez/C/issues/-leaning)
* **skills:** gherkin compliance gate + test placement + concentric circle ordering ([#79](https://github.com/SebastienDegodez/skraft-plugin/issues/79)) ([e67d269](https://github.com/SebastienDegodez/skraft-plugin/commit/e67d269d867eb37c2982b7da5d474171fbf527f9))
* **software-engineer:** enumerate the 9 Object Calisthenics rules ([72c898d](https://github.com/SebastienDegodez/skraft-plugin/commit/72c898d3d09d368956556620a71a4c1db24217c7))
* **workflow:** enable cancel-in-progress for skraft-docs-gaps concurrency ([d782b39](https://github.com/SebastienDegodez/skraft-plugin/commit/d782b390bc475d359e22f6bc460cb70583c5efe6))
* **workflow:** enable cancel-in-progress for skraft-docs-sync concurrency ([e8049de](https://github.com/SebastienDegodez/skraft-plugin/commit/e8049de0c656424e6fe843966e860fa59f803671))
* **workflow:** enforce mandatory drift check before agent execution in skraft-docs-sync ([#76](https://github.com/SebastienDegodez/skraft-plugin/issues/76)) ([d075fc1](https://github.com/SebastienDegodez/skraft-plugin/commit/d075fc151d1e5a061e26471682be8b9f0c61ba31))
* **workflows:** recompile with gh-aw v0.82.3 to support Claude Sonnet 5 ([#94](https://github.com/SebastienDegodez/skraft-plugin/issues/94)) ([eb82401](https://github.com/SebastienDegodez/skraft-plugin/commit/eb82401ddcb814fcab691f26ea75d02b9ad566cf))

### ♻️ Refactoring

* **agent:** extract inline content from software-engineer, fix description ([7118493](https://github.com/SebastienDegodez/skraft-plugin/commit/7118493cea5b3e455b132a50f9bf9bdbb147bb14))
* **agent:** rename craft-orchestrator files to skraft-orchestrator ([3398f91](https://github.com/SebastienDegodez/skraft-plugin/commit/3398f91a9a440134d92111ed830ca7fbf87ec0d5))
* **agent:** rename to skraft-orchestrator, add user-invocable: false to subagents ([a468847](https://github.com/SebastienDegodez/skraft-plugin/commit/a4688475b61c828ca973fcc2447d5eefa2bc3995))
* **agents:** annotate B12 cost_role_class on all 19 primitives (Task 2) ([6dfc9a0](https://github.com/SebastienDegodez/skraft-plugin/commit/6dfc9a0358a3a941b2e51be6e50743b914aedefe))
* **discover:** agent Phase 6 is content-only, no branch context needed ([9803044](https://github.com/SebastienDegodez/skraft-plugin/commit/9803044f72bb48ad2acda17e698fef119de614e4))
* **discover:** simplify Phase 6, branch logic belongs to workflow ([d58051f](https://github.com/SebastienDegodez/skraft-plugin/commit/d58051f8a339499b8fa9660ad55e927fc3ace09d))
* **engineer:** rename quality-framework to craft-discipline ([cfb60ca](https://github.com/SebastienDegodez/skraft-plugin/commit/cfb60ca6ddb412ba2d6af98023096eee3d07340b))
* **instructions:** document depthTier as cost governor B16/B11 (Task 4) ([96a01d3](https://github.com/SebastienDegodez/skraft-plugin/commit/96a01d37fe657df083bc7ceac11970c0b8cabd6b))
* **instructions:** streamline language and formatting in CCE documentation ([84a52c9](https://github.com/SebastienDegodez/skraft-plugin/commit/84a52c9b0be5cb53a46a7eeaf949beed23367642))
* **specs:** correct output-tax interlock — verdict-schema/prefilter not yet implemented (Task 5) ([c888261](https://github.com/SebastienDegodez/skraft-plugin/commit/c8882618c0a76843f2f4efb361dda6dfe1ee230a))
* **specs:** freeze cost projection and validation checklist (Tasks 0,6,7) ([cd8b0c1](https://github.com/SebastienDegodez/skraft-plugin/commit/cd8b0c15077040b24302b1a14a878dca946da707))
* **specs:** record B13 cache-invalidator audit result (Task 1 PASS) ([2853f1b](https://github.com/SebastienDegodez/skraft-plugin/commit/2853f1bda205379ed5c28d8a3a34533c0d9d0255))
* **specs:** record B15 tool-surface audit result (Task 3 PASS) ([79e7d6e](https://github.com/SebastienDegodez/skraft-plugin/commit/79e7d6e58fb998f50f49952fc6e54c1aa838d63f))
* **token-economy:** annotate cost role classes, audit cache/tools, document depthTier, add handbook pages ([8249b59](https://github.com/SebastienDegodez/skraft-plugin/commit/8249b59d43c3762160492c7009f5d615a33a0525))

### 📝 Documentation

* Add gates criteria for backlog and acceptance reviewers in documentation ([2973542](https://github.com/SebastienDegodez/skraft-plugin/commit/2973542d2d90df666d791d68aee11d9679d9ec6d))
* **craft-discipline:** add canonical doc page for craft-discipline skill ([1112f0b](https://github.com/SebastienDegodez/skraft-plugin/commit/1112f0ba39939e07666c857005df315a4efde656))
* **handbook:** remove genesis pattern codes from token-economy pages — prose only ([abb08db](https://github.com/SebastienDegodez/skraft-plugin/commit/abb08dbf4d27de678c02ac935642de2fa55dc3b6))
* implement forced order rediscovery for agent and skills indexes ([0237fce](https://github.com/SebastienDegodez/skraft-plugin/commit/0237fceeb893a608e6059ac0db31134f03f4aaf4))
* Presentation basic ([929b71f](https://github.com/SebastienDegodez/skraft-plugin/commit/929b71fcc8973dbef52212d4f39d895fbabda51a))
* **presentation:** update for HVE compatibility + add orchestrator and workers slides ([76e87ce](https://github.com/SebastienDegodez/skraft-plugin/commit/76e87cecfa27044de6c38cb96e856275064f3fe0))
* **reviewer:** add canonical doc page for software-engineer-reviewer ([568b25c](https://github.com/SebastienDegodez/skraft-plugin/commit/568b25c08a427c2dd6327549ebcbedd15026c07b))
* **reviewer:** add Genesis A7 adversarial review design spec ([32e8b01](https://github.com/SebastienDegodez/skraft-plugin/commit/32e8b01aa0e9346b2041b95a51999b12d69c3f92))
* **skills:** add Repository vs ReadStore separation to architecture-patterns ([8e8c5c2](https://github.com/SebastienDegodez/skraft-plugin/commit/8e8c5c29a23875c5592380cef9ccb5adb66fa8e5))
* **specs:** add S7 tool bridge section for state.json — jq/rg/grep catalog ([8955199](https://github.com/SebastienDegodez/skraft-plugin/commit/89551993557dcf9902e3dd618cea3049f43541eb))
* **specs:** add SDLC pipeline specs with unified orchestrator ([ff01f89](https://github.com/SebastienDegodez/skraft-plugin/commit/ff01f8941b686baee4c6ec257e925555cfe41660))
* **specs:** add SKRAFT token-economy spec and plan (genesis cost-economics) ([4406905](https://github.com/SebastienDegodez/skraft-plugin/commit/4406905e5239c1e0cb5f207f3713182998a3dde8))
* **specs:** enrich DESIGN, DISTILL, DISCUSS with ES, port-to-port, DoR ([22b3782](https://github.com/SebastienDegodez/skraft-plugin/commit/22b378253e075dcc1bc29ac5509bfa9671dc0274))
* **specs:** replace hexagonal vocabulary with Clean Architecture terms ([ebf7b1a](https://github.com/SebastienDegodez/skraft-plugin/commit/ebf7b1a8642b56e7086666dbeacdef65d93c61e6))
* **sync:** add derived pages for skraft-config skill (FR + EN) ([#95](https://github.com/SebastienDegodez/skraft-plugin/issues/95)) ([9183dee](https://github.com/SebastienDegodez/skraft-plugin/commit/9183dee10373670523188eaaf0db090e2aaaa3ae))
* **sync:** add derived reference pages for adr-eligibility-gate skill ([1a5764d](https://github.com/SebastienDegodez/skraft-plugin/commit/1a5764dc425af893e7d0a118d19fe95e05048676))
* Update documentation and add presentation for SKRAFT agents ([8adef61](https://github.com/SebastienDegodez/skraft-plugin/commit/8adef6138fffb456c6c2816c771101a00c92ef6a))
* update existing docs for reviewer and craft-discipline ([b431ed7](https://github.com/SebastienDegodez/skraft-plugin/commit/b431ed7cbda5df4fc9ceb09ed68eb2c5aae54f11))
* update references from craft-orchestrator to skraft-orchestrator ([5dd4484](https://github.com/SebastienDegodez/skraft-plugin/commit/5dd4484ac3c0b8af5731c132e5515aebf454eeab))
* Update required background references in SKILL.md for clarity ([290afdc](https://github.com/SebastienDegodez/skraft-plugin/commit/290afdcea953b6c35dd76a56b3ec507230968274))
* **US7:** roadmap 13 US + README genesis anchoring, fail modes & guardrail guide ([#83](https://github.com/SebastienDegodez/skraft-plugin/issues/83)) ([2203fd8](https://github.com/SebastienDegodez/skraft-plugin/commit/2203fd80101c179dce57001b55a8f45a12550104))

<!-- Les entrées ci-dessous sont générées automatiquement par semantic-release. -->
