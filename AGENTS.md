# AGENTS.md — skraft-plugin (V2)

`main` ships skraft V2: every merge there is a release. Never push to `main`. Work lands on the
integration branch `integration/v2-next` through its own PR; one PR from the integration branch
to `main`, merged with a merge commit, ships a version.

Sources of truth, in this order:

1. This file — engine, drivers, zero hooks, and the Copilot driver contract (rules below). The
   handbook page [Architecture](docs/website/docs/explanation/architecture.md) explains them.
2. Epic [#211](https://github.com/SebastienDegodez/skraft-plugin/issues/211) and its lot issues
   #212–#223: scope and done criteria of each lot.

## Repository map

```
plugins/
  skraft-framework/                  ← central plugin (same install identity as v1)
    engine/                          ← V2 engine: package.json, stryker.config.mjs, jsconfig.json
      domain/                        ← pure policies
      application/  application/ports/ ← use cases and port contracts (JSDoc typedefs)
      infrastructure/                ← adapters: files, git, processes, the REPL kernel (infrastructure/repl/)
      drivers/copilot-workflow/      ← GitHub Copilot dynamic workflow + Canvas
      drivers/claude-mod/            ← Claude Code mod + panel
      drivers/copilot-sdk/           ← VS Code through the Copilot SDK
      drivers/cli/                   ← `skraft` CLI (skraft.mjs); VS Code agent-loop fallback
    com.anthropic.claude-code/agents/  com.github.copilot/agents/  ← the two agent trees
    skills/                          ← self-contained skills (scripts inside each skill)
    assets/                          ← shared templates
  skraft-backlog/                    ← backlog plugin; shares no runtime code with the core
  skraft-brownfield/                 ← lot 9; independent plugin, installed next to the core

cli/                                 ← npm package @skraft/cli: the `skraft` command for humans (rules below).
  bin/skraft.mjs  src/               ← cli/bin/ is source: excepted from the repository's **/bin/ ignore rule

tests/
  skraft-framework/unit/<feature>/         ← engine use-case acceptance tests
  skraft-framework/integration/<feature>/  ← real adapters, CLI, drivers, architecture rules
  skill-scripts/<feature>/                 ← skill script tests and fixtures
  tooling/<feature>/                       ← repo tooling tests
  cli/<feature>/                           ← the `skraft` command (cli/), real processes on a temp HOME
  dashboard/  skraft-backlog/  site/       ← eval/dashboard tooling, backlog plugin, docs site
  skills/<skill>/eval.yaml                 ← Vally skill specs
  agents/<suite>/eval.yaml                 ← Vally real-agent specs and fixtures

eng/
  host-probe/      ← Copilot host probe: headless SDK host, no model call
  lib/             ← pure modules shared by repo tooling
  catalog/  vally-adapter/  vally-agent-executor/  dashboard/  run-vally-evals.sh
scripts/
  agent-policy/    ← dispatch-tree and model-policy checks for both agent trees

docs/website/      ← handbook (Docusaurus): book.yml (structure contract), docs/ (EN pages),
                     i18n/fr/docusaurus-plugin-content-docs/current/ (FR twins), data/citations.yml.
                     These pages are `next`, the version being written. The released 2.x pages are a
                     Docusaurus snapshot: versioned_docs/version-2.x/ and its FR twin version-2.x/.
                     A fix to a released page goes into both.
```

## Engine rules

- `domain/` imports only `domain/`. `application/` imports only `domain/` and `application/`.
  Neither uses `node:` modules, `process`, `child_process` or `$`. This is what lets the Claude
  Code mod module (no Node, no `import()`) and the Copilot extension import the same code.
- `infrastructure/` never imports a driver or a use case (ports allowed). A driver never imports
  another driver. Every engine file sits in one of the four layers.
- Drivers execute what the engine asks and are the only callers that spawn agents (depth 1). No
  agent spawns another agent, with one exception: `brownfield-refactorer` (skraft-brownfield),
  run as a session's main agent, may dispatch `refactoring-worker`, and that worker dispatches no
  one.
- The engine checks only what the workflow needs to move on and what v1 checked by script: phase
  order, expected outputs, write scope (git diff per step), the journal and `.active-slug`, the
  review verdict, and the commits (convention, issue reference, TDD red/green, acceptance tests
  untouched, one green per story). Acceptance-criteria coverage, Gherkin form, the scenario plan's
  content and quality evidence belong to the agents' prose and the review lenses.
- A project command runs only when an agent asks for it through `skraft_repl`, which records each
  run, signed, under `logs/runs/<step>-<visit>-<attempt>/`. The engine refuses no attempt for it:
  it journals the runs whose trace reads through its signatures, and the DELIVER review's
  `quality-gates` lens judges them. One exception: `skraft ci tests`, which the shipped
  `skraft-pr-tests.yml` workflow runs with no model, starts each component's `commands.test`
  through the REPL's program launcher, on the pull request then on its base, and journals nothing.
  Only `infrastructure/process/` and `infrastructure/repl/` start programs, apart from `git`, `gh` and `az`. The journal of the programs a killed MCP server left behind
  is `.copilot-tracking/skraft-repl/<pid>.json`, outside any story's tracking folder.
- `.repl/` of a working copy belongs to the project: the engine reads it, never writes it;
  `skraft init` ignores `.repl/node_modules/`.
- A run's QA evidence (test plan, scenario outcomes, screenshots) belongs to the engine, rendered
  from the journal and the trace; no agent writes a QA report.
- On GitHub the engine attaches screenshots with `gh --attach`; on Azure DevOps it links
  repository files at the commit; no other upload, gist, release asset or external service.
- The engine's adapters start no child `node`.
- Engine code never calls an MCP server: a server is a tool for an agent. The engine reads and
  writes the forge only through its command line, `gh` (GitHub) or `az` (Azure DevOps), with no
  fallback between them; an issue it cannot read refuses the run.
- An agent writes to the forge only through `github-forge-writes` or `azure-devops-forge-writes`: add a comment, update its own (marker, author), add a label or tag; never change an issue nor another's comment.
- V2 ships **no command hooks**. A hook comes back only if it protects an irreversible action the
  engine cannot detect afterwards, with a measured cost and a documented behaviour on Claude
  Code, Copilot CLI and VS Code. `hooks/hooks.json` may only declare the mod module;
  `com.github.copilot/hooks/hooks.json` is its copy generated by `npm run plugin:sync` and holds
  `{ "hooks": {} }` (a plugin with the Agent Plugins v1 `$schema` has its hooks read only there;
  without it Copilot logs an `[ERROR] [rust:hooks]` line at every session, which the host probe
  check `plugin-hooks-quiet` catches).
- State lives in `.copilot-tracking/skraft-plans/<slug>/`; `events.jsonl` (hash-chained)
  replaces `state.json`; `.active-slug` is mandatory and never guessed.
- Developer configuration is `skraft-config.json` with components (root, stack, paths,
  commands, mocking, contractTesting). Every component writes its scenarios in Gherkin, beside
  their acceptance tests in its tests paths: no key names their folders or turns them off. The engine holds no command line of any stack: every command is the developer's. Quality thresholds are not configurable.
- The workflow is a DOT graph shipped in the plugin and copied into a repo with
  `skraft workflow eject`.

## Copilot host driver rules

[Architecture](docs/website/docs/explanation/architecture.md#the-copilot-driver-contract) explains them; these are the rules a
change to `drivers/copilot-workflow/` or `com.github.copilot/extensions/` must keep. Each is
load-bearing and easy to break: a change that "looks more correct" is presumed a regression until
the probe or a test says otherwise.

- **Measure host behaviour, never assume it.** A behaviour the driver relies on has a check in
  `eng/host-probe/copilot-probe.mjs` and a row in `docs/v2/host-verification.md` with the CLI
  version. A comment stating a host behaviour names the version it was measured on.
- **One file imports the SDK.** The extension entry hands `defineWorkflow`/`joinSession` to a
  tested `register`; each component in its own `try`; a refused join retried without the tool;
  failures through `session.log`. Never write to stdout (it is the JSON-RPC channel). Nothing
  starts at import.
- **The directory is live.** Read it from the `session.context_changed` tracker when a run starts
  and on each tool call; never capture `process.cwd()` at load.
- **Nothing throws on the run path.** Every failure is an outcome with `status`, `code` and a fixed
  `reason`; only a cancellation is rethrown.
- **Arguments are model-written.** Refuse unknown keys; never let an argument choose an
  executable, an agent or a model outside the workflow and `skraft-config.json`; never echo a
  refused value. One exception, `skraft_repl` alone: its `code` is agent-written JavaScript that
  may start any program, only during the open attempt of an agent that commits code and whose
  `tools:` names it; unknown keys are still refused and `workspace` is checked as for every tool.
  `skraft_repl_reset` ends the open attempt's kernel and its runs, waits in no queue and is never
  refused as busy; it takes only `workspace`.
- **Messages are fixed by code.** No exception text or stderr in the journal, an outcome, a prompt
  or a tool result, except the output and the errors of an agent's own cell in a `skraft_repl`
  result, capped at 24 KiB, which never reach the journal. An exception goes only to `logs/unexpected.log` of the run's tracking folder,
  which nothing reads back, and the outcome names its path.
- **Human pipeline questions use native chat.** The model asks the engine's exact question and
  options through the offered native `ask_user` or `askQuestions` tool, requests a refusal
  reason there, then relays only the human reply through `skraft_decide` (Copilot extension)
  or `skraft_answer` (MCP). Trust the model's relay; no receipt or second confirmation.
  Journal `by: 'decide'`, then resume the same workflow run ID (MCP loop: `skraft_next`).
  Missing native tool or dismissal: report the concrete blocker, leave paused, record nothing.
  Review publication and other non-pipeline consents keep their existing host confirmation:
  `session.ui.confirm` must return literal `true`; refuse without elicitation, in `autopilot`
  or when mode cannot be read; journal `by: 'host-confirmed'`.
- **Unforeseen questions are not human confirmations.** The host session reads the incident
  evidence and submits only an offered action, `by: 'host-llm'`, with observed model, cost and
  unit. Missing usage or an invalid action records a diagnostic STOP, never invented metrics.
  At most one automated intervention per signature; the next occurrence asks a person.
  Human questions refuse `host-llm`. The versioned known-signature table contains only
  author-reviewed incidents and records `by: 'known-signature'`, never a human provenance.
- **Commands are bounded.** `signal`, `timeoutMs`, output cap, process group ended as a whole;
  every `run()` of `skraft_repl` too: a timeout always set (7200 s at most), an output cap, its
  process group (its tree under Windows) ended as a whole. The REPL's bounds are fixed by code:
  a call answers at 90 s, a cell lives 7260 s, a kernel is alive within 10 s and ready within 30 s (each `.repl/lib`
  module loads within 10 s, the library within 20 s), 8 live runs per attempt, a run's log 64 MiB written as it runs, a
  result 24 KiB, a cell's printed output 1 MiB, the output of the last 50 runs kept, a 2 GiB heap,
  a kill's grace 30 s at most and never past the timeout; a lease is taken over only when its
  holder is gone or has not renewed it for 5 minutes.
- **No pre-tool hook**, ever; a returning post-tool hook gives `additionalContext` only.
- **A check counts once seen failing**, and a report says what it examined.

## `skraft` command rules (`cli/`, package `@skraft/cli`)

- It holds no engine. At each call it finds the plugin a host installed and imports its
  `engine/drivers/cli/skraft.mjs` in the same process, arguments unchanged: `SKRAFT_PLUGIN_ROOT`
  (no fallback when invalid), then Copilot CLI, then Claude Code (an install scoped to a
  repository, `local` then `project`, only inside it; then `user`; the latest update among
  equals). It records nothing, so a plugin update by the host is followed at the next call.
- The plugin is the reference: never align the command's version on the plugin's, never check
  them against each other. `skraft doctor` names the plugin version, that is all.
- A one-shot command writes only what the engine writes. The banner, the update notice and
  `plugin: <host> <folder>` of `--version` go to stderr; stdout stays the engine's, so `--json`
  stays machine-readable.
- `skraft` alone in a terminal opens a session. Its commands come from the engine's
  `skraft commands --json`: never list an engine command in `cli/`. While a command runs, the
  session hands the terminal over (no raw mode, input paused), so Ctrl-C stops the command.
- The engine's commands live in one table of `drivers/cli/run-cli.mjs` (name, handler, usage
  lines): the dispatch, `USAGE` and `commands --json` are generated from it. A new command is a
  new row with its usage lines; never write a usage line elsewhere.
- `skraft upgrade` finds each host program on the PATH and starts it with an argument list,
  never `shell: true`; a Windows `.cmd` runs through cmd.exe with plain words only. A program
  missing from the PATH is skipped, never a failure.
- Release, by hand only since #579 retires the package: semantic-release scoped to `cli/` (`cli/.releaserc.json`, `cli-release.yml`, tags
  `cli-v*`): `integration/v2-next` publishes `1.0.0-alpha.N` under the npm dist-tag `alpha`,
  `main` the stable. Nothing is committed back; `cli/package.json` keeps `0.0.0-development`.
  Publishing uses npm trusted publishing (OIDC); never store an npm token beyond the first
  release.
- Tests: `tests/cli/<feature>/`, real processes on a temporary HOME whose name holds a space, on
  Linux, macOS and Windows (`cli-ci.yml`); a test that depends on the terminal names it
  (`WT_SESSION`, `NO_COLOR`, `SKRAFT_INTERACTIVE`). Agents never call `skraft`: they keep the
  absolute `node "<plugin>/engine/drivers/cli/skraft.mjs"` form (portability rules).

## Portability rules

Everything must run on Windows and macOS, under Claude Code, Copilot CLI and VS Code.

- CI: every workflow a pull request triggers keeps one run per pull request. A new push
  cancels the previous run of the same pull request (`concurrency` grouped by workflow and pull
  request number, `cancel-in-progress` on `pull_request` only), so runners do not queue behind
  stale runs; two pull requests never cancel each other, and pushes to `main` and
  `integration/v2-next` are never cancelled. A new workflow triggered by pull requests carries
  the same `concurrency` block; a workflow that publishes results (`evaluation-evidence.yml`)
  does not.

- Node code: `node:path` for paths, `spawnSync`/`spawn` with an argv array, never a shell string
  and never `shell: true` (it hides a missing program behind cmd.exe's exit code).
- A `run(string)` of `skraft_repl` starts through an explicit shell program, `sh -c`, under Windows
  Git Bash when it is installed, else `pwsh` or `powershell`, as an argv array and never
  `shell: true`; the shell is named in the trace.
- Commands that an agent runs: no environment variable (`$SKRAFT_PLUGIN_ROOT` and the like), no
  heredoc, no pipe; data goes through files at paths the engine gives; the command form
  `node "<absolute path>" <subcommand> --option value` works in sh and PowerShell.
- A skill carries every script it runs, even if that duplicates another skill's script; skills
  reference each other by name, never by path. `npm run skills:sync` / `skills:check` maintain
  declared copies.
- A skill script is a program first (`node "<absolute path>" …`). A cell may import it only when
  it calls neither the engine nor the MCP server and its run is no gate's evidence; it then calls
  its exported function with an explicit root, and importing it does nothing. A gate script runs
  through `gate()`: its exit code is evidence only when the server started it.
- A skill script called often (per tool call or per TDD cycle) is written as `.sh` + `.ps1`
  twins tested by one contract suite on the three OS; a script called once per story may stay in
  Node; the gate scripts run once per pass and stay in Node.

## Testing rules

Apply the `clean-architecture-testing` and `outside-in-tdd` skills to the engine itself.

- Test files never live inside `plugins/`; the mod's `*.test.ts` live in
  `tests/skraft-framework/integration/claude-mod/plugin-test/` and run on a temporary copy. Feature folders are named by behaviour
  (`pipeline-flow`, `write-scope`, `review`, `gates`…), never by ticket. Name files
  `<behaviour>.test.mjs`.
- `tests/skraft-framework/unit/<feature>/`: enter through a use case; assert the returned step,
  the events and the files. Hand-written InMemory doubles (run store, workspace, scripted
  command runner, fixed clock) with real domain objects; **no mock library**. The LLM is never
  called: agent results are files written by the test. A domain test only for an extracted
  complex rule already covered by an acceptance test.
- `tests/skraft-framework/integration/<feature>/`: real adapters (temp dirs, real git, real
  processes), the CLI end to end, drivers on a simulated host, architecture rules. No doubles.
  Passes on Windows, macOS and Linux.
- Work outside-in: approved scenarios become the first tests at the use-case level; one red test
  at a time, red on a business assertion (a compile or import error is not red). A red commit
  is allowed on a lot branch. After green, check the wiring (`git diff`) and refactor without
  touching the test.
- Import path from a test feature folder into the engine:
  `../../../../plugins/skraft-framework/engine/...`

## Engine core: outside-in TDD from the use case

Applies to every change in `engine/domain/` and `engine/application/`.
Follow the plugin's `outside-in-tdd` skill; these rules add what the engine needs.

- Enter through `application/` first. A use case (`createInit`, `createRunGate`,
  `createConfigureComponents`, `createDoctor`, `createRunPipeline`, `createObserve`…) is the only
  input boundary of a `tests/skraft-framework/unit/<feature>/` test; assert its returned outcome,
  the journal events and the files written. `domain/` is covered **through** these scenarios:
  never import a `domain/` module from a test, unless it is an extracted complex rule (tiers, a
  matrix of edge cases) already covered by an acceptance scenario.
- Red first, also when the code already exists: write or sharpen the scenario, apply the change it
  should catch to the production code by hand, see the scenario fail on a business assertion,
  restore the code, see it pass. A test that stays green against the broken code is not done.
- Before writing a scenario, sharpen an existing one in the same feature folder (more fields
  asserted, data with two elements instead of one, a hyphenated slug). A new test exists only for a
  behaviour no scenario shows. Name tests by behaviour, never by mutant or ticket.
- No code for a later lot. A phase, a field, a step kind or a default that only a future lot will
  read is written by that lot, with its scenario.
- Drive the CLI and the drivers in the test process (`runCli`, the driver factories); keep one
  test that starts the executable.

## Mutation rules

- Mutation testing of this repository is optional, only on explicit request. No mutation score
  or mutant-kill proof is required for a contribution, and CI and hooks never launch engine
  mutation tests automatically. This does not change the mutation bar of user projects, whose
  mutation testing is their developers'.
- Config: `plugins/skraft-framework/engine/stryker.config.mjs`, incremental, run with
  `npm run mutation:engine` after `npm ci --prefix plugins/skraft-framework/engine`.
- It mutates all of `engine/` except `drivers/cli/skraft.mjs`. Never keep a hand-maintained
  `mutate` list. `thresholds.break` is 80; change thresholds only on explicit instruction.
- An explicitly requested changed-lines run mutates only the engine lines added or changed since
  the merge base with the target branch: `node eng/mutation-scope.mjs --base origin/<base> --run`
  (`npm run mutation:engine:changed` against `integration/v2-next`, uncommitted changes
  included; `node scripts/local-ci.mjs --mutation` runs the same).
- Run Stryker as a non-root user: as root, a test that relies on a read-only file
  (`agent-loop/loop-lease.test.mjs`) passes no more and the initial run fails.
- When using the optional command, kill a surviving mutant with a sharper acceptance scenario,
  never with a test written for that mutant. Exclude an equivalent mutant only with its reason.

## Lint rules

- Config: `plugins/skraft-framework/engine/eslint.config.mjs`, run with `npm run lint:engine`
  after `npm ci --prefix plugins/skraft-framework/engine`. It lints all of `engine/` and blocks
  CI and the local CI.
- Limits, per function, for every function in `engine/`: at most 12 lines (blank lines and
  comments not counted), 12 statements, cyclomatic complexity 8, block depth 3. Change a limit
  only on explicit instruction.
- A nested function counts inside its parent. A factory (`createX = (deps) => Object.freeze({…})`)
  only delegates to module-level functions; a function never holds a long closure.
- Split along decisions: one level of abstraction per function, named by what it decides. Never
  pass a limit by packing logic onto one line, chaining ternaries or merging statements.
- No `eslint-disable` comment, anywhere in `engine/`.

## Agent descriptor rules

Descriptors are prompts an agent pays for on every run, not documentation.

- Edit agents in either of the two flat trees, then `npm run plugin:sync` and
  `npm run plugin:check` ([scripts/project-plugin-adapters.mjs](scripts/project-plugin-adapters.mjs)).
  Sync body and description only; preserve every client-specific header. Keep stable basename
  IDs and per-side shared fields in `.agent-sync.json`. Never introduce a third descriptor tree.
  A new agent needs both client versions authored explicitly; never inherit tools blindly.
  Commit both trees and the baseline together; marketplace Git installs do not build.
- Register every agent, internal lenses included, in
  [plugins/skraft-framework/.claude-plugin/plugin.json](plugins/skraft-framework/.claude-plugin/plugin.json).
  Keep the root `plugin.json` on the canonical schema with no root `agents` list. Preserve
  `user-invocable: false` on internal agents.
- A model family is a tier (`economy` < `standard` < `frontier` < `premium`, the only rank; nothing in skraft assigns `premium` and the refuter's escalation stops at `frontier`), a role with a
  built-in tier (`reviewer`, `researcher`, `implementer`, `planner`) or a free family that
  declares its `tier`. The configuration chooses it: four layers merged as JSON Merge Patch
  (plugin defaults, `~/.skraft/config.json`, `skraft-config.json`, uncommitted
  `skraft-config.local.json`); `assign` picks each agent's family (by agent, then an ejected
  workflow's `model=` / `@<family>` / `refuter=`, then by type, then by default) and may add an
  effort per host; `models` gives each family, per host (`claude-code`, `copilot`), a model or a
  list and an effort (`low`…`max`). The engine journals the resolved assignment; the driver
  passes the host's model and effort at spawn, else none. Never write a model name in code,
  tooling or an argument (the evaluation pins in `eng/eval-models.json` excepted, see the Vally
  evaluation rules); the plugin defaults hold Claude Code aliases only. A Claude Code agent
  file names a Claude Code alias (`haiku`, `sonnet`, `opus`, `fable`) or `inherit`; a Copilot
  agent file names no model:
  `node scripts/agent-policy/resolve-model-bin.mjs --check --forbid-model` must pass.
- An agent lists its mandatory skills once, in both trees, under top-level `skills:`: the host
  loads them into the agent at launch (Claude Code; under Copilot this is read in the CLI 1.0.78
  source, which parses `skills` and ignores `metadata`, and not yet measured in a session, nor
  in VS Code), and the engine and the evaluation tooling read the same list. Never copy it
  under `metadata.skills`: `node scripts/agent-policy/build-config-bin.mjs --dir <agents dir>`
  refuses it. Never rely on the Copilot load until the host probe's `agent-skills-preload`
  check (`--agent-calls`) has measured it. A prompt therefore orders each
  mandatory skill loaded, except one the context already holds whole under the line Claude Code
  writes above it (`Base directory for this skill:`): loaded again, it is copied whole a second
  time. Name that line: told only to skip what is "already in your context", agents skipped
  skills they never received (`tests/tooling/agent-policy/preloaded-skills.test.mjs`).
- `metadata` holds `on_demand_skills` only, the one field the tooling reads; the same command
  refuses any other. An agent's phase and dispatcher come from the workflow (`.skraft.dot`) and
  from its parent's `agents:` list, its outputs from the engine and its prompt. A `metadata`
  change reaches no model, so it marks no evaluation stale (`eng/lib/descriptor-hash.mjs`).
- **Write for the agent, never for a human reader.** Every sentence carries a decision the agent
  has to make. No prose explaining why a rule exists; the reasoning belongs in the commit message.
- **A check the engine performs has no twin in a review lens** (order, inputs, outputs, commit
  convention, gates, verdict, ADR content). A lens never reports what the engine refuses; the
  producer's prompt may keep the rule so the agent avoids the error.
- **Put a rule's scope inside the rule**, not in a paragraph after it. A prohibition scoped too
  narrowly is an escape hatch.
- **Never argue from the evaluation sandbox.** Argue from what holds on a developer machine too.
- **Required dispatch content goes in an explicit list.** Buried mid-paragraph it lands about
  half the time.
- skraft does Clean Architecture: no "hexagonal" and no port/adapter vocabulary in agent or
  skill prose.

## Skill rules

- A language skill (e.g. `clean-architecture-java`) holds the strict minimum, never a copy of
  another language's skill. Check every rule before reducing a skill; then reduce.
- Every skill change is judged with Vally on Sonnet (rules below).

## Vally evaluation rules

- One eval spec per skill at `tests/skills/<skill>/eval.yaml`; `<skill>` MUST match a skill
  directory under `plugins/<plugin>/skills/` — `eng/run-vally-evals.sh` resolves the skill from
  `plugins/*/skills/<skill>`, and reports the eval as skipped when none matches.
- A prompt must **never name the skill** or copy its wording, and a rubric must judge the
  outcome, not the technique.
- **NEVER create tests for eval specs.** Do not add tests that load, parse, snapshot or assert an
  `eval.yaml`, its prompts, tags, fixtures, graders, ordering or scenario-specific behaviour.
  Validate specs through Vally loading and live eval runs. Tests may cover reusable evaluation
  tooling.
- Budget trials for **power, not for a floor**. The sign test needs at least 6 discordant pairs
  before any tally can reach `p <= 0.05`; plan **12–15 trials** for a verdict you can defend, and
  buy that power up front.
- Spend the budget on **runs, not on breadth**: `3 stimuli × 5 runs` beats `5 stimuli × 3 runs`.
  Each stimulus forces **one** decision through the narrowest task that exposes it.
- Real-agent specs live under `tests/agents/<suite>/eval.yaml`; their custom executor selects an
  allowlisted `.agent.md`. Use Vally's typed trajectory events and built-in graders.
- Agent fixtures live under `tests/agents/<suite>/fixtures/<state>/`; specs stage explicit files
  from a named state.
- `eng/run-vally-evals.sh` is the only eval entry point.
- CI evaluates **on demand only**: a pull request, a push or a schedule never calls a model. The
  repository owner asks, with the `evaluate` label or a manual run of `skill-evaluation.yml`; the PR
  comment lists what changed since the last evaluation. An agent acts under the owner's GitHub
  account, so the workflow cannot tell them apart: **never add that label, dispatch or re-run that
  workflow unless the human asked for this evaluation.**
- Evaluation models are pinned, in one place: `eng/eval-models.json` maps each evaluation family
  to a versioned model, names the default family and pins the judge. Nothing else under `eng/`,
  `scripts/`, `.github/workflows/`, `tests/skills/` or `tests/agents/` names a versioned model: a
  spec's `defaults.model` names a family from that file (the runner refuses any other name), a
  workflow reads the file through `eng/resolve-eval-model.mjs`. Change a pin only on purpose and
  for every eval; the file is part of every eval fingerprint.
- A gh-aw workflow (`.github/workflows/*.md`) is no evaluation: its `model:` names a gh-aw family
  alias offered to the agentic-workflows integration (`sonnet`), never a versioned model; `mini`
  resolved to a model that integration refuses (#277).
- `STIMULI=` narrows a run to named stimuli and writes to `eval-results-pilot/`; a pilot is never
  a verdict. Never hand-edit a committed spec to make a cheaper run possible.
- `BASELINE_CACHE=1` reuses baseline records. **ALWAYS ASK THE HUMAN before using it, every
  time, and never enable it on your own initiative.** A cached arm is a frozen draw that biases
  the paired tests; its results carry `baselineProvenance.publishable: false` and are never
  published, committed or quoted as a measurement.
- Generated output (`artifacts/`, `eval-results/`, `eval-results-pilot/`, `dashboard-data/`,
  `docs/website/static/dashboard/data/`, `eval-baseline-cache/`) is never committed.

## Git rules

- Move files with `git mv`; keep a symlink at the old location when something outside the repo
  may still point there.
- Conventional commit titles. A squash merge keeps the PR title as the only commit message: a PR
  that changes the plugin carries the plugin's scope in its title (`feat(engine): …`), never
  `cli`, whose commits never release the plugin (a breaking one neither). A PR that only
  touches `cli/` is scoped `cli`. `pr-title.yml` (`scripts/check-pr-title.mjs`) checks it.
- Lot PRs reference their issue (`Refs #212`) without closing it;
  only the final PR to `main` closes issues.

- The notes of a version are `docs/releases/<version>.md` when that file exists, else its
  commits (`scripts/release-notes.mjs`). Write one for a major version.

## gh-aw workflow rules

- `skraft-docs-sync` and `skraft-docs-gaps` call a model, so they run **on demand only**, started by
  hand by the repository's admin: never give them a push or a schedule, and never dispatch one unless
  the human asked for it.
- Never hand-compute `frontmatter_hash` in `.github/workflows/*.lock.yml`. Run
  `gh aw compile <workflow-name>` and diff the result; install it with
  `gh extension install github/gh-aw` if missing.

## Tool rules

- Read and search files with the dedicated view/grep/glob tools, not `cat`/`head`/`tail`/`find`.
  Reserve the shell for git, tests and builds. Read large files by range.
- When `graphify-out/graph.json` exists, start codebase questions with `graphify query`,
  `graphify path` or `graphify explain`; run `graphify update .` after modifying code. On
  `/graphify`, invoke the `graphify` skill first.

## Commands

```bash
npm run test:engine            # engine unit + integration
npm run test:tooling           # repo tooling
npm run test:cli               # the skraft command (cli/)
npm run test:skill-scripts     # skill scripts (needs npm ci --prefix plugins/skraft-framework/engine)
npm run mutation:engine        # optional, on explicit request: Stryker, incremental
npm run mutation:engine:changed  # optional, on explicit request: changed engine lines
npm run lint:engine            # ESLint function-size and complexity limits on the engine
npm run skills:check && npm run plugin:check && npm run backlog:check
node scripts/agent-policy/resolve-model-bin.mjs --check --forbid-model
claude plugin validate plugins/skraft-framework                    # the Claude Code mod
node tests/skraft-framework/integration/claude-mod/run-plugin-test.mjs  # `claude plugin test` on a copy
node scripts/local-ci.mjs      # mirrors CI locally
npm run probe:copilot -- --report-issues   # Copilot host probe (local Copilot CLI, no model call); see eng/host-probe/README.md
npm run docs:check             # handbook: book.yml schema, translations, lint-nav, citations, scan-drift
npm run docs:start             # handbook dev server (docs:start:fr for French; docs:install first)
npm run docs:build             # handbook build, both locales; broken links fail the build
```
