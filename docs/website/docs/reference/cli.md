---
title: "The skraft command line"
description: "Every skraft command: synopsis, options, effect, text and JSON output, exit codes."
persona: software-engineer
---

# The skraft command line

`skraft` is the command-line entry point to the engine: each command calls one use case and prints what it returns, deciding nothing itself.

Why the engine decides and the drivers execute: [Architecture](../explanation/architecture.md).

What the hosts offer in place of these commands (`/skraft`, the `skraft-pipeline` workflow, `skraft_decide`, the SDK driver): [Hosts](./hosts.md). The syntax of the workflows `skraft workflow` copies and validates: [The DOT workflow](./workflow-dot.mdx).

Other commands: [setup and maintenance](./cli-maintenance.md) (the `skraft` command's plugin lookup, `commands`, `journal show`, `journal adopt`, `migrate`, `workflow`, `doctor`). The same commands as tools of an agent host: [MCP server](./mcp-server.md).

## Calling skraft

The entry point is a Node script shipped in the plugin. Replace `<plugin folder>` with the
folder where your host installed the skraft plugin:

```console
$ node "<plugin folder>/engine/drivers/cli/skraft.mjs" <command>
```

The same form works under sh and PowerShell. Run it **from the root of the working copy**:
`skraft-config.json` and `.copilot-tracking/` are read and written there. The rest of this
page writes `skraft <command>`: the command the npm package `@skraft/cli` installs
([the `skraft` command](./cli-maintenance.md#skraft-command)), or the full line above. Prerequisites: Node 22 or later, Git.

## Synopsis

```
usage: skraft --version
       skraft init [--add <folder>]...                                   detect the components into skraft-config.json
       skraft init <slug> [--issue <number>] [--title <text>] [--base <ref>] [--from-artifacts]   start or resume a pipeline
       skraft design (--issue <number> | --epic <number>) [--mode interactive|ci] [--json]   start or resume the architecture design of one story, or of the open stories of an epic
       skraft deliver --issue <number> [--mode interactive|ci] [--json]  start or resume the delivery of one story, on the architecture merged for it, else a light design of its own
       skraft status [--json]
       skraft report [--json]                                            time, cost and retries of each step of the active pipeline
       skraft decide [<key>] <answer> [--reason <text>]                answer the question the active pipeline waits on
       skraft publish                                                    push the branch and open or update the pull request of the completed run
       skraft ci reply --author <login> --comment-file <path> [--json]   record a /skraft-answer comment a CI workflow read, when its author may write to the repository
       skraft ci scope --workflow design|delivery --event <name> [--issue <n>] [--epic <n>] [--author <login> --number <n> --comment-file <path> [--pull-request]]   decide what a CI event asks: start a run, resume the one a reply answers, or nothing
       skraft ci check [--json]                                          fail a CI job whose run waits on a question no comment asks, or neither finished nor waits
       skraft ci keep                                                    push a CI run's branch and name what its job keeps for the next reply
       skraft ci restore --branch <branch>                               restore the run a reply resumes, kept at the newest commit of its branch
       skraft ci install [pr-checks | conductor] [--check] [--force] [--json]   write the plugin's CI workflows into .github/workflows/ (pr-checks: the checks of every pull request; conductor: the conductor of a board; neither calls a model), and list the secrets and variables they read
       skraft ci consent                                                 consent to publish on this repository, in the CI job's own skraft-config.local.json
       skraft ci launch --workflow design|delivery --kind start|resume --host claude|copilot [--issue <n>] [--epic <n>] --workspace <path> --plugin <path>   print the host a CI job starts: its npm package, its program, then its arguments
       skraft ci tests --base <branch> [--json]                          run each component's test command on a pull request, then on its base with the tests it changes: they should pass here and fail there
       skraft ci scenarios --base <branch> [--json]                      list the scenarios, Then steps and Examples rows a pull request removes or changes, as a Markdown summary
       skraft ci messages --pull-request <n> [--json]                    judge each message the merge of a pull request keeps by the commit convention, as a Markdown summary
       skraft ci conduct [--mode shadow|act] [--paused true|false] [--daily-launches <n>] [--running-runs <n>] [--json]   say what each card in Ready on a board of the repository asks to launch, and launch it in act mode, within the guard rails
       skraft ci design-state --issue <n> [--json]                       tell where the design of an issue stands: delivered, in-progress, designed, stale or absent
       skraft draft [--json]                                             push the branch and open or update a draft pull request while a design waits on a person for stories its architect cannot design
       skraft journal show [--last <n>] [--json]                         the active pipeline's journal: the state of its chain, then its last steps and decisions
       skraft journal adopt [--pr <number>]                              sign a journal this machine cannot verify with a key of this machine (--pr: a pull request's review journal)
       skraft migrate [--dry-run] [--json]                               turn the v1 runs in progress and skraft-config.json into V2 ones
       skraft next [--json]                                              run the active pipeline until it needs agents or a human
       skraft record [--json]                                            hand the saved agent replies to the run, then go on
       skraft precheck [--json]                                          run, inside the open attempt, the mechanical checks the engine runs on its submission, and keep what it read
       skraft doctor [--json]                                            check the configuration and list each component's commands (it starts none)
       skraft review --pr <number> [--publish] [--record] [--json]       review one pull request with the review workflow (--publish: keep its verdict in a comment)
       skraft workflow eject [review | design | delivery]                copy the plugin pipeline into .skraft/ (review: the review alone; design, delivery: a design or a delivery run's alone)
       skraft workflow check [design | delivery] [--json]                validate the workflow a run follows (design, delivery: a design or a delivery run's)
       skraft workflow diff [design | delivery] [--json]                 compare the repository workflow with the plugin one (design, delivery: a design or a delivery run's)
       skraft commands --json                                            every command, its synopsis and summary, as JSON (help and completion of the skraft command)
       skraft mcp                                                        serve these commands to an agent host as MCP tools, over stdin and stdout (the host starts it from mcp.json)
```

Option rules shared by every command:

- an option with a value is written `--name value`; a value that starts with `--` is not a
  value;
- an unknown option, or one repeated without being repeatable, makes the line malformed;
  only `--add` repeats;
- a malformed line prints the usage above on stderr and exits with code **2**.

## Exit codes

| Command | 0 | 1 | 2 |
| --- | --- | --- | --- |
| `--version` | always | — | — |
| `init` (no slug) | components written or already listed | invalid config, `--add` refused | malformed line |
| `init <slug>` | the slug is the active pipeline | refusal (`invalid-slug`, `invalid-base`, `config-invalid`, `base-unresolved`, `source-control-unavailable`, `journal-tampered`, `journal-unverifiable`, `journal-key-unavailable`, `workflow-invalid`, `no-artifacts`, `already-started`, `issue-not-found`, `issue-is-pull-request`, `issue-not-a-story`, `issue-in-other-project`) | malformed line, `--issue` not a positive integer |
| `design` | the design run is the active run (`ready`) | `refused` or `blocked` (below) | neither or both of `--issue` and `--epic`, a number that is not a positive integer, malformed line |
| `deliver` | the delivery run is the active run (`ready`) | `refused` (below) | no `--issue`, `--epic`, a number that is not a positive integer, malformed line |
| `status`, `report` | any status but `tampered` | status `tampered` | argument other than `--json` |
| `decide` | answer recorded | refusal or not confirmed (below) | no answer, more than two words, option other than `--reason` |
| `publish` | pull request opened, updated or up to date | refusal (below) | any argument |
| `journal adopt` | journal adopted | refusal or not confirmed (below) | other than `adopt [--pr <number>]` |
| `migrate` | nothing needs a person | a run refused, a key unmapped, no component listed, no run migratable | any argument but `--dry-run`, `--json` |
| `next`, `record` | `dispatch`, `waiting` or `done` | `blocked` or `refused` | argument other than `--json` |
| `doctor` | no `FAIL` check (warnings allowed) | at least one `FAIL` check | malformed line |
| `workflow eject`, `check`, `diff` | copied, valid, compared | copy exists, invalid, nothing ejected | unknown action or option |
| `review` | `APPROVED`, or agents handed over (`dispatch`) | `NEEDS_REWORK`, `BLOCKED`, `stopped`, `refused` | no `--pr`, a number that is not a positive integer, malformed line |
| unknown command | — | — | always |

The `refused` and `blocked` codes are detailed in
[Tracking folder and journal](./run-journal.md).

## `skraft --version`

Prints the version read from the plugin's `plugin.json`. Output: one line. Code 0.

## `skraft init [--add <folder>]...`

**Effect.** Detects one component per project found in the working copy and in each
`--add` folder, and adds them to `skraft-config.json` (created when missing). Components
already listed and every other key of the file stay as written. It writes no command: every
command is the developer's. Detection rules: [skraft-config.json](./skraft-config.md).

| Option | Value | Rule |
| --- | --- | --- |
| `--add <folder>` | folder relative to the working copy (`../payment-web`) | repeatable; refused when absolute or not a folder |

**Output (stdout, code 0)** — one of these lines:

| Case | Line |
| --- | --- |
| components added | `skraft-config.json: <name> (<stack>, <root>), …` |
| nothing new, the file already has a `components` key (even empty) | `skraft-config.json already lists every project found (N components)` |
| no project found, file missing or without a `components` key (the file is written with `"components": []`) | `no project found; skraft-config.json lists no component` |


**Errors (stderr, code 1).**

| Case | Message |
| --- | --- |
| invalid config | `skraft-config.json is invalid: <error>; <error>…` |
| absolute `--add` | `--add <folder> is not relative to the working copy` |
| `--add` not a folder | `--add <folder> is not a folder` |

## `skraft init <slug> [--issue <number>] [--title <text>] [--base <ref>] [--from-artifacts]`

**Effect.** Makes `<slug>` the active pipeline of the working copy (writes
`.copilot-tracking/skraft-plans/.active-slug`) and opens its journal. On the **first** init
of a slug, the engine reads `skraft-config.json`, computes the base of each repository and
writes the `run.started` event. An init on a slug that already has a journal resumes it: the
config is not read again, and the story and `--base` are ignored (the journaled base stays).

| Argument / option | Value | Rule |
| --- | --- | --- |
| `<slug>` | kebab-case (`checkout-by-card`) | otherwise refused `invalid-slug` |
| `--issue <number>` | positive integer with no leading zero | otherwise malformed line (code 2). On a new run without `--from-artifacts`, the engine reads the issue through `gh` on the repository `gh` would pick (its default, else `upstream`, else `origin`) and keeps it in `<slug>/plans/<date>/issue-<number>.md`, which every agent and every review lens reads first. An issue that cannot be read (no remote, gh missing or not signed in, another forge, gh failed) refuses the run `issue-unreadable`, with nothing journaled; the reason says why. On Azure DevOps the number is a work item's: it is read through `az boards work-item show`, its HTML description and acceptance criteria converted to Markdown, a work item of another project than the Git remote's or whose type is no story's refused `issue-in-other-project` or `issue-not-a-story`. Refused `issue-not-found` or `issue-is-pull-request`, with nothing journaled, when the forge answers with no issue or with a pull request. A resumed run does not read it again |
| `--title <text>` | a single argument; quote it if it has blanks | — |
| `--base <ref>` | git ref: no blank, does not start with `-` | read only at the slug's first init: otherwise refused `invalid-base`; wins over any `baseBranch`. On a slug that already has a journal it is ignored, even when invalid |
| `--from-artifacts` | flag | starts a new run in DESIGN from the DISCUSS stories already in `<slug>/plans/<date>/stories-<milestone>.md`; refused `no-artifacts` without them, `already-started` on a slug that has a journal |

**Output.** Success: `<slug> is the active pipeline` on stdout, code 0. Refusal: the engine's
message on stderr, code 1, for example:

| Code | Message |
| --- | --- |
| `invalid-slug` | `slug must be kebab-case, got "<slug>"` |
| `invalid-base` | `--base must be a git ref: text with no blank that does not start with -` (the value is never echoed) |
| `config-invalid` | `skraft-config.json is invalid: <errors>` |
| `base-unresolved` | `the working copy (<repository>) has no merge base with <ref>` or `component <name> (<repository>) has no merge base with <ref>`, one per repository without a base, joined by `; `, then `; set baseBranch in skraft-config.json or pass --base <ref>` |
| `source-control-unavailable` | `<error>; the components of skraft-config.json need Git for their base` |
| `journal-tampered` | `journal tampered: events.jsonl line N …; restore the file or start a new slug` |

`init <slug>` starts no agent: the mod, the workflow, the Copilot SDK driver or `skraft next`
runs the pipeline ([Hosts](./hosts.md)).

## `skraft design (--issue <number> | --epic <number>) [--mode interactive|ci] [--json]`

**Effect.** Starts the architecture design of one story (`--issue`), or of the open stories
under an epic (`--epic`), or resumes the one this working copy left. The engine reads the
issue on the forge the working copy names (`forge` of `skraft-config.json`, else the Git
remote), names the run after it (`issue-42`, `epic-40`, then `-run-2` once that one is
finished), creates the branch `design/<run>` from the base branch as `origin` has it
(`baseBranch`, else `main`), makes the run the active one and opens its journal with the kind
`design`. Under `<run>/plans/` it keeps `architecture-scope.json` (the stories, with the
SHA-256 of each body), `architecture-pass.json` (the stories of the current pass, twenty at
most), `prior-research.md` (the research comment an earlier run left on the issue) and
`components.json` (the name, root and stack of each component a brief may cite).

| Option | Value | Rule |
| --- | --- | --- |
| `--issue <number>` | positive integer with no leading zero | an open issue (on Azure DevOps, a work item of a story type); exactly one of `--issue` and `--epic`, otherwise malformed line (code 2) |
| `--epic <number>` | positive integer with no leading zero | the open stories found under it, however deep: on GitHub the issues that have no sub-issue, on Azure DevOps the work items of a story type; closed ones are left out |
| `--mode interactive\|ci` | `interactive` (default) or `ci` | `ci` only in a CI workflow: `run.started` says `mode: "ci"`, and no one is asked to ratify the `Proposed` ADRs the run wrote: they are accepted on its branch (`ratified_by: "architecture PR merge"`, commit `docs(adr): accept on PR merge …`) and take effect when its pull request merges, which lists them under *Decisions applied*; a `Proposed` ADR the run did not write still asks `adr-ratification`; any other value is refused (`invalid-mode`) |
| `--json` | flag | prints the outcome as JSON: `status`, `slug`, `phase` (`null`), `code`, `reason` |

**Output.** One line on stdout, `skraft <run>: ready — <run> is the active design run`, code
0. A start that is not ready prints `skraft: refused (<code>) — <reason>` or
`skraft <run>: blocked (<code>) — <reason>` on stdout, code 1:

| Code | When |
| --- | --- |
| `config-invalid` | `skraft-config.json` is missing or invalid |
| `forge-unreachable` | the working copy names no forge, or its command line (`gh`, `az`) is missing or not signed in |
| `forge-unreadable` | the issue, a sub-issue or the hierarchy could not be read; the reason names the case, never the forge's own message |
| `invalid-scope`, `issue-not-a-story`, `issue-not-open`, `no-open-story` | the number names nothing to design: an Azure DevOps Epic or Feature given as `--issue`, a closed issue, an epic with no open story |
| `architecture-repository-unavailable` | tracked changes are not committed, the base could not be fetched from `origin`, or the run's branch exists without being checked out |
| `run-limit` | 1000 runs already bear this issue's name |
| `journal-tampered`, `journal-unverifiable`, `journal-key-unavailable`, `workflow-invalid` | as for `init <slug>` |
| `research-unreadable` (`blocked`) | the research comment of an earlier run could not be read; start the design again once the forge answers |

`design` starts no agent: `skraft next` runs the design graph from there (research, design,
review, ADR ratification, then the pull request, titled `docs: …` and referring to the issue
with `Refs #<number>`). Before the pull request is written, the engine compares the run with
the other `design/*` branches of `origin`: one that changes a bounded context the run changes
asks the [`architecture-concurrent`](./phases.md#human-questions) question. A design run an
agent blocks, or whose architect lists stories it cannot design, takes the base branch again
when its question is answered [`REFRESH`](./phases.md#refresh).

## `skraft deliver --issue <number> [--mode interactive|ci] [--json]`

**Effect.** Starts the delivery of one story, or resumes the one this working copy left. The
engine reads the issue on the forge the working copy names, names the run after it (`issue-42`,
then `-run-2` once a design or a delivery run holds that name or is finished), creates the
branch `deliver/<run>` from the base branch as `origin` has it (`baseBranch`, else `main`),
makes the run the active one and opens its journal with the kind `delivery`. It keeps the story
as the forge gave it, with the SHA-256 of its body, by which a brief names the body it was
designed for.

| Option | Value | Rule |
| --- | --- | --- |
| `--issue <number>` | positive integer with no leading zero | an open issue of a story (on Azure DevOps, a work item of a story type); required, otherwise malformed line (code 2) |
| `--mode interactive\|ci` | `interactive` (default) or `ci` | `ci` only in a CI workflow: `run.started` says `mode: "ci"`, and `APPROVED` at `light-design-review` accepts the light design's ADRs on the branch, to take effect when the pull request merges, in place of ratifying them; any other value is refused (`invalid-mode`) |
| `--json` | flag | prints the outcome as JSON: `status`, `slug`, `phase` (`null`), `code`, `reason` |

**Output.** One line on stdout, `skraft <run>: ready — <run> is the active delivery run`, code
0. A start that is not ready prints `skraft: refused (<code>) — <reason>` on stdout, code 1,
with the codes of `skraft design` above and
`issue-not-a-story` for an epic or a feature.

`deliver` starts no agent: `skraft next` runs the delivery graph from there
([The delivery run](./phases.md#delivery-run)): it reads what the base branch holds for the
story, has a light designer write a brief when it holds none, then DISTILL, DELIVER and the pull
request, titled `feat: … (#<number>)`, which closes the issue on the default branch.

## `skraft status [--json]`

**Effect.** Reads the active pipeline and its journal, writes nothing. The phases and the graph
shown are those of the workflow the run follows: a design run's are the design workflow's.

**Text output** — in this order, each line only when it applies:

```
skraft <slug>: <status>
RESEARCH  pending|open|closed
agent: <agent> (<step>, attempt <n>)
walking skeleton  red|green[, delivered]
S<n>  red|green[, delivered]  <title> (<component>)
answer: skraft decide <key> <A>|<B> (--reason <text> with <refusal>)
cost: ~$<amount>
<reason>
```

The scenario lines show once the acceptance designer's plan is recorded, from what the run already
kept: no test is run and no agent is asked. A scenario is `red` until the last `skraft_repl` run
naming its test (`S<n>_`, or its criterion's tag `@AC-<n>`) passes, or the whole suite of its component does; it is `delivered` once
the engine accepted the green commit of its group. `green` alone is only what that last run said: a
test filter that matches no test may pass too. A story with no walking skeleton reads
`walking skeleton  none (<exemption>)`. When the trace of an attempt does not verify, its runs count
for nothing and `runs not counted: <reason>` follows.

With no active pipeline, the first line is `skraft: idle`. The `agent:` line becomes
`question: <kind> (<step>)` on an ask node;
`, pass <n>` follows the step from the second visit on. The `answer:` line shows only while
the run waits on a question; for a `blocked` question it reads
`answer: skraft decide <key> "<instruction>"|STOP`. A run waiting on ADR ratification, for example:

```
skraft checkout-by-card: waiting
…
question: adr-ratification (adr)
answer: skraft decide adr-1 RATIFIED|REJECTED (--reason <text> with REJECTED)
Ratify the Proposed ADRs docs/adr/adr-001-card-provider.md? RATIFIED marks them Accepted; REJECTED sends DESIGN back with your reason.
```

**`--json` output** — the pipeline view object:

| Field | Type | Content |
| --- | --- | --- |
| `slug` | string or null | active pipeline, `null` when none |
| `status` | string | `idle`, `not-initialised`, `running`, `waiting`, `done`, `blocked`, `tampered` |
| `reason` | string | reason for the status (the question text while `waiting`), empty when none |
| `phases` | `[{ phase, state }]` | one entry per phase; `state` = `pending`, `open` or `closed` |
| `current` | `{ step, phase, agent, question, visit, attempt }` or null | the node in progress, `null` otherwise; `question` is the question kind on an ask node, `null` elsewhere |
| `question` | `{ key, kind, text, options, refusals, header }` or null | the question the run waits on, `null` when nothing waits; `header` = the short label a dialog or the pane shows beside it (`ADR`, `Reporting`, `Pull request`, `Scenarios`, `Environment`, `Blocked`) |
| `attempts` | number | number of attempts started |
| `costUsd` | number or null | sum of journaled costs, `null` when none |
| `graph` | `{ nodes, edges }` | the graph of the workflow the run follows (default or `.skraft/`); with no readable workflow, the steps the journal names and no edge |
| `graph.nodes` | `[{ id, kind, phase, what, state, outcome, visits, attempts, retries, durationMs, costUsd }]` | one entry per step (neither `start` nor `exit`) in workflow order; `what` = the agent, lenses, question or publication; `state` = `pending`, `open` or `done`; `outcome` = what the last attempt recorded, `null` while an attempt is open; `costUsd` = the step's cost, `null` when none |
| `graph.edges` | `[{ from, to, label, taken }]` | the edges between those steps; `taken` = how many times the run took it |
| `reviews` | `[{ step, visit, verdict, lenses: [{ lens, verdict, findings }] }]` | the last pass of each review step; `verdict` = `approved`, `needs-rework` or `blocked`, `null` until the pass is recorded; `findings` = how many findings the lens gave |
| `evidence` | `[{ gate, folder, run, log }]` | the traced runs of `skraft_repl` the last delivery attempt journaled, in the order they ran (the `evidence.checked` event); `[]` before one did |
| `scenarios` | `{ skeleton, list, reason }` or null | where the story's tests stand, `null` until its plan is recorded; `reason` = why the runs of an attempt are not counted, empty when they all are |
| `scenarios.skeleton` | `{ state, exemption, delivered }` | the walking skeleton; `state` = `red`, `green` or `exempt`; `exemption` = why the story has none, `null` otherwise |
| `scenarios.list` | `[{ index, title, component, state, delivered }]` | one entry per scenario; `state` = `red` or `green`; `delivered` = an accepted green commit holds its code |

What each status means:
[Tracking folder and journal](./run-journal.md). Code 1 only
for `tampered`.

## `skraft decide [<key>] <answer> [--reason <text>]`

**Effect.** Records a human's answer to the question the active pipeline waits on (one
`question.answered` event, `by: "cli-tty"`), once the person confirms it at the terminal:
`skraft decide: record <answer> for <key>? [y/N]`. Only `y` records. Without an interactive
terminal, or in a shell its host marks as an AI agent's (`AI_AGENT`, `COPILOT_AGENT_SESSION_ID` or
`CLAUDECODE` set), nothing is asked and nothing is recorded (`no-terminal`): an agent cannot
answer for a person. It runs nothing: the next run of the pipeline
acts on the answer, without starting again an agent that already finished.

| Argument / option | Value | Rule |
| --- | --- | --- |
| `<key>` | question key (`adr-1`, `scenario_review-2`) | optional; without it, the question the run waits on |
| `<answer>` | one of the question's options (`RATIFIED`, `REJECTED`, `RETRY`, `ABORT`…); for a `blocked` question, the instruction in quotes, or `STOP` | an option in any case; an instruction is kept on one line, the `--reason` text after it, at most 1000 characters (refused beyond, never cut) |
| `--reason <text>` | the reason, sent back to the agent | required with a refusal (`REJECTED`); kept on one line, at most 500 characters |

The questions, their options and their refusals:

| Kind | Key | Options | Refusal |
| --- | --- | --- | --- |
| `adr-ratification` | `<node>-<n>` (`adr-1`) | `RATIFIED`, `REJECTED` | `REJECTED` |
| `scenario-review` | `<node>-<n>` (`scenario_review-1`) | `APPROVED`, `REVISE` | `REVISE` |
| `environment` | `<node>-<n>`, the node that cannot run (`deliver-1`) | `RETRY`, `ABORT` | — |
| `blocked` | `<node>-<n>`, the node an instruction runs again (`design-1`) | an instruction, or `STOP` | — |

A block no longer ends the run by itself. When an agent answers `blocked`, an agent is refused
the same way on two attempts in a row of a pass or on its last attempt (`max_attempts`), a loop
reaches its `max_visits` (the review's `NEEDS_REWORK` edge included), or a lens of a review answers
`inconclusive`, the engine asks the `blocked` question about the node to run again: the agent
itself, the node the capped edge leads back to (the engineer after the review, the architect
after a review or a rejected ADR), or the review. Its text holds what the
engine checked, what the blocked step left (the agent's reason, its missing outputs and
refusals, the findings of the review), the file that keeps the agent's own words, and where the run
report is:

```
design is blocked: solution-architect says it cannot go on; its reason is in <tracking folder>/results/design-1-1.json.
Left by design (1):
- which payment provider?
 An instruction runs design again on a new pass with what is left above and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <tracking folder>/run-report.md
research is blocked: solution-researcher failed the same way on attempts 1 and 2.
Left by research (2):
- missing outputs: <tracking folder>/research/2026-10-11/checkout-research.md
- result is missing
 An instruction runs research again on a new pass with what is left above and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <tracking folder>/run-report.md
design_review is blocked: a lens answered inconclusive; the verdict is in <tracking folder>/reviews/design_review-1/verdict.yaml. An instruction runs design_review again on a new pass with it; STOP ends the run.
The run so far (commits, refusals, incidents): <tracking folder>/run-report.md
deliver is blocked: deliver_review -> deliver was taken as often as its max_visits allows.
Left by deliver_review (1):
- G7 tests/Orders.UnitTest/RefundTests.cs:42: the expected amount 90 became Assert.NotNull
 An instruction runs deliver again on a new pass with what is left above and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <tracking folder>/run-report.md
```

The agent run again gets what the block left first, then the instruction. An agent refused on
its attempts starts the new pass at attempt 1, with its whole `max_attempts` again; its brief
lists the outputs still missing (`Missing outputs from pass <n>:`), then its refusals
(`What pass <n> left when it was blocked:`), then the instruction.

A review whose loop to its producer reaches `max_visits` (2 for each review of the shipped
workflow: 3 passes) is not sent back again. Its question says that the producer did not fix every
finding, shows each blocker and high finding with its context (why that severity, the kind of
drift, every place it holds at, the fix), the medium and low ones in a table, and where the
verdict file is. With only medium and low findings left, it is the `review-ceiling` question:
`ACCEPT` takes them as they stand and goes on by the review's `APPROVED` edge; the run report lists
them under *Accepted findings*, and the pull request shows them in its review table with the
status *Accepted*. With a blocker or high finding left, it is
the `blocked` question: those are never accepted. In both, an instruction runs the producer
again with every finding, and `STOP` ends the run.

```
design_review: design did not fix every finding after 3 passes, so the run does not send it back again.

Medium and low (1):
| Severity | Finding | Where | What |
|---|---|---|---|
| medium | consistency F1 | docs/architecture/payments.md:7 | a read model is classified twice |

Every finding with its context: <tracking folder>/reviews/design_review-3/verdict.yaml
ACCEPT takes these findings as they stand and goes on (they are listed in the run report and the pull request); an instruction runs design again with every finding and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <tracking folder>/run-report.md
```

`skraft decide design-1 "Use the bank gateway of Acme"`: the next run of the pipeline, the same
run on the same slug, runs that node again on a new pass, the instruction given to its agent as
a human's feedback (to each lens the review asks, for a review); no edge into the node counts
as taken any more, so its loop has its whole budget again. Blocked again, it asks again
(`design-2`). `STOP` (in any case) ends the run `blocked`, with the code and reason of the
block, and nothing else: for a refused agent, the code of its last refusal (`missing-outputs`,
`research-records`…). A missing edge, a node retired from the workflow (`node-retired`) or a node the workflow no longer
holds (`workflow-changed`) still end the run without a question.

A key names the node that asks the question, then the question's rank among those that node
asked in the run, whatever their kind: `adr-1`, then `adr-2` after a rejection or when Git
cannot commit the ratification.

**Output.** Recorded: `<slug>: <key> answered <answer>; run the pipeline again to go on` on
stdout, code 0. Refusal: the message on stderr, code 1.

| Code | Message |
| --- | --- |
| `no-active-pipeline`, `slug-mismatch` | see [Tracking folder and journal](./run-journal.md) |
| `no-question` | `no question adr-2; waiting: adr-1`, or `no question to answer; no question is waiting` |
| `already-answered` | `adr-1 was already answered RATIFIED` |
| `invalid-answer` | `the answer must be one of RATIFIED, REJECTED`; `REJECTED needs the reason, which goes back to the agent`; for a `blocked` question `the answer must be an instruction, or STOP` and `an instruction is at most 1000 characters` (the value is never echoed) |
| `no-terminal` | `skraft decide records a person's answer: run it yourself in an interactive terminal of your own, not an agent's shell; nothing was recorded` |
| `not-confirmed` | `not confirmed; nothing was recorded` |

## `skraft precheck [--json]`

**Effect.** Runs, inside the open attempt of the active pipeline, the mechanical checks the engine
runs when that step is submitted — the outputs the attempt owes, its write scope, the records its
role keeps, the prose it writes, the scenarios its plan names, the lifecycle of the decisions it
touched — and answers every anomaly with the check that found it, the artefact and the rule it
breaks. It reads no result file and no commit, which an agent writes last, so `invalid-result`,
`commit-convention` and `tdd` stay for the submission. In a design run the step is
found on the design workflow, and the architect's records include what its pass owes each story
([The design run](./phases.md#design-run)). A step with no open attempt, or one whose
node is no agent's, is refused. It starts no agent, changes nothing the agent wrote and approves
nothing: the engine runs these checks again at the submission, and the review still happens. It
writes what the checks read beside the step's trail, in
`logs/precheck-<step>-inputs.json`: each path with the hash of the content it held, and no hash
for a path that held nothing, the inventory of the tracking folder included. That receipt is the
engine's record of the call, not a document of the step: the review serves it to no lens. It also
appends the call itself to `logs/precheck-<step>.jsonl` — when it answered, the step, its visit,
its attempt, its status, how many anomalies it answered and each one with the check that found
it — which the engine reads
when it records the attempt, so the journal keeps the calls of that attempt and
[`skraft report`](#skraft-report---json) shows them. An agent without a shell calls it through the
`skraft_precheck` MCP tool.

| Option | Effect |
| --- | --- |
| `--json` | JSON output instead of text |

**Text output** — one line per anomaly, then a summary line:

```
fail  <check>  <artefact>: <the rule it breaks>
skraft precheck: <summary>
```

**`--json` output**: `status` (`passed`, `failed`, `refused`, `blocked`), `slug`, `step`,
`attempt`, `failures` (`{ code, line }[]`, the code naming the check that found the anomaly),
`code`, `reason`. It exits 0 when `passed`, 1 otherwise. `precheck-unavailable` refuses a call made between steps or on a step that
keeps no records.

## `skraft report [--json]`

**Effect.** Reads the active pipeline's journal and prints the time, cost and retries of each
step, then every pre-check an agent ran inside its attempt; writes nothing. The engine writes the
same tables to `run-report.md` after each step, followed by the question the run waits on, the
commits it checked, the failures sent back to an agent and the incidents asked of a human
([Run report](./run-journal.md#run-report)).

**Text output**:

```
skraft <slug>: <status>
| Step | Phase | Visits | Attempts | Retries | Time | Cost | Outcome |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| research | RESEARCH | 1 | 1 | 0 | 4 min 12 s | ~$0.85 | done |
| Total | | | 1 | 0 | 4 min 12 s | ~$0.85 | |

Costs are approximate (~): each is what the Claude Code session cost while the agent ran, so it includes anything else exchanged in that session meanwhile.
| Question | Step | Answer | By |
| --- | --- | --- | --- |
| design-1 | design | Use the bank gateway | cli-tty |
<reason>
```

The pre-checks table lists every call `skraft precheck` answered inside an attempt, in the order
they ran: the step, when it answered, its status, how many anomalies it answered and each one
under the check that found it (`-` for none); it shows only once an agent ran one. `run-report.md` holds it under `## Pre-checks`.

The answers table lists every answer a human gave in the run, in order: the question's key,
the node it was about, the answer (a refusal's reason after it), and how the journal knows a
person gave it (`host`, `decide`, `host-confirmed`, `cli-tty`); it shows only once a question
was answered. `run-report.md` holds it under `## Human answers`.

Steps come in the order they first started. A step started again (a retry, or a new visit a
review or a human sent back) counts one retry. `Cost` is approximate, `~$<amount>`,
followed by the note above: only the Claude Code mod journals a cost, the session's cost before
and after each agent. `Cost` is `-` when nothing was
journaled; `Outcome` is `in progress` while an attempt is open. With no active pipeline, no
journal or a tampered one, only the first line and the reason are printed (`idle`,
`not-initialised`, `tampered`).

**`--json` output**: `{ slug, status, reason, steps: [{ step, phase, visits, attempts, retries,
durationMs, costUsd, outcome }], totals: { attempts, retries, durationMs, costUsd }, answers:
[{ key, kind, step, answer, reason, by }], waiting: { key, kind, step, text, options } or null,
commits: [{ step, sha, subject, kind, verdict }], refusals: [{ step, times, failure }],
incidents: [{ key, step, owner, log, answer }], startedAt, elapsedMs }`: `sha` short, `times` how
often an attempt of that node failed, `failure` the first failure, `answer` `null`
while the question waits. Code 1 only for
`tampered`.

## `skraft publish`

**Effect.** Opens or updates the pull request of the active pipeline's **completed** run, on
the workflow that run follows (a design run's is the design workflow), as
its `publish` node would have, once what stopped it there is fixed (no remote, `gh` missing,
no consent…). Typed by the developer, it consents for this publication whatever
`publish.pullRequest` says in `skraft-config.json`; the setting is not changed and the journal
records `publish.requested`. No argument.

**Output.** Success (stdout, code 0), one of:

```
pull request #<n> opened as a draft: <url>
pull request #<n> updated: <url>
pull request #<n> is up to date: <url>
```

(`opened: <url>` without `as a draft` when `publish.draft` is `false`. A draft the run opened,
still a draft on the code host while `publish.draft` is `false`, is made ready for review once
its description is up to date: the line then ends with `; made ready for review`. A pull
request a person made ready, or turned back into a draft, is left as it is.) Refusal (stderr,
code 1):

| Code | Message |
| --- | --- |
| `no-active-pipeline`, `journal-tampered`, `journal-unverifiable` | see [Tracking folder and journal](./run-journal.md) |
| `not-done` | `<slug> has not completed; skraft publish opens the pull request of a completed run` |
| `config-invalid`, `workflow-invalid` | the invalid file and its errors |
| `not-published` | `pull request not opened: <reason>; pull-request.md holds its description, and skraft publish opens it once that is fixed` |
| `journal-changed` | another writer appended to the journal meanwhile |

The `<reason>` of `not-published` names what is missing: `gh, the GitHub CLI, is not
installed`, on Azure DevOps `az, the Azure CLI, is not installed`, `the azure-devops extension
of the Azure CLI is not installed; run az extension add --name azure-devops` or `az is not
signed in to the Azure DevOps organization <organization URL>, …`, `HEAD is detached, on no branch to push`, `HEAD is on <branch>, the branch the
pull request would merge into`, a base that names no branch, and so on.

## `skraft ci reply --author <login> --comment-file <path> [--json]`

**Effect.** For a CI workflow only, never offered to an agent: records the `/skraft-answer`
comment the job saved at `--comment-file`, posted by `--author`. The comment answers the
question the run waits on, or the one a key names first (`/skraft-answer light_design_review-1
REVISE …`), as `skraft decide` reads it: one option in any case, a refusal followed
by its corrections on its line or the next ones, or one JSON object
`{"key":"…","answer":"…","reason":"…"}`; the architect's open questions also take one line
per question (`Q1: B`) or their answers by ids, `{"Q1":"B"}`, alone or as the `answer`. The engine then asks the forge the author's access to
the repository: only `admin`, `maintain` or `write` is recorded, `by: "pr-comment"` with the
author in the journal; Azure DevOps names no such access, so no reply is recorded there.

**Output.** `skraft <run>: answered — <reason>`, code 0; `skraft <run>: refused (<code>) —
<reason>`, code 1: `not-an-answer`, `comment-unreadable`, `not-a-writer`,
`writer-unverifiable`, `invalid-answer`, `no-question`.

## `skraft ci scope --workflow design|delivery --event <name> …`

**Effect.** For a CI workflow only, before anything is installed: what the event that woke the
workflow asks of it. A launch by hand (`workflow_dispatch`) starts a run of the issue it names
(`--issue`), or for `design` of an epic (`--epic`). A comment (`issue_comment`) that is a
`/skraft-answer` reply, from someone the forge says may write to the repository, resumes the run
it answers when that run is the workflow's kind: on a pull request, the run whose branch it
brings (`design/<run>` or `deliver/<run>`), never one from a fork; on an issue, the run that
asked the last question there, which its comment's marker names
(`<!-- skraft:question:v1 branch=<branch> key=<key> -->`), among the comments of the user the
forge client is signed in as. Anything else runs nothing and fails no job.

**Output.** stdout holds only the step's outputs, for `$GITHUB_OUTPUT`: `run=true|false`,
`kind=start|resume|`, `branch=` (the run's branch to check out, empty for a start), `lane=`
(the branch of the run, in which one job works at a time). stderr holds
`skraft ci scope: <code or run> — <reason>`. Code 1 when the workflow cannot decide:
`invalid-request`, `unknown-event`, `unknown-workflow`, `writer-unverifiable`,
`pull-request-unreadable`, `comments-unreadable`, `config-invalid`.

## `skraft ci check [--json]`

**Effect.** For a CI workflow only: what the job ends on. It passes on a finished run, and on a
run that waits on a question a comment asks (`question.posted`). It fails, code 1, on a run that
waits on a question no comment asks (`question-unasked`: the forge refused the comment, or the
branch could not be pushed), on a run that neither finished nor waits on a person
(`run-incomplete`), and when the working copy holds no run, so that a question is never lost
behind a job that reads as passed.

## `skraft ci keep`

**Effect.** For a CI workflow only, its last step whatever the job's end: pushes the branch of a
run started with `--mode ci` (never forced), and names what the job keeps for the reply that
resumes it: the tracking folder, under `skraft-<design|deliver>-<run>-at-<sha>`, the commit the
branch is at (a design and a delivery of one issue never share a name), so that the job of the reply restores the state that goes with its commits. Commits the remote
does not take are bundled into `<run>/ci-commits.bundle` and the job fails (`push-failed`). A
developer's run (`not-a-ci-run`) and a job that started no run (`no-active-run`) keep nothing
and fail nothing.

**Output.** stdout holds only `name=<name>` and `path=<tracking folder>`, both empty when
nothing is kept, for `$GITHUB_OUTPUT`; stderr holds `skraft ci keep: <code or kept> — <reason>`.

## `skraft ci restore --branch <branch>`

**Effect.** For a CI workflow only, in the job of a reply, on the run's branch checked out:
restores into an empty tracking folder the run kept by `skraft ci keep` at the newest of the
last 20 commits of the branch that has one (the tip, or a commit under what a person added
since), the latest the forge still holds (`gh run download`). One line on stdout; code 1 with
`invalid-request`, `run-present`, `history-unreadable`, `kept-runs-unreadable`,
`kept-run-expired` (start a new run of the issue), `no-kept-run`, `download-failed`,
`kept-run-unusable` (what was kept is not the run of the branch).

## `skraft ci install [--check] [--force] [--json]`

**Effect.** Writes the plugin's two GitHub Actions workflows into the project, word for word:
`.github/workflows/skraft-design.yml` (a design, launched by hand with an issue or an epic) and
`.github/workflows/skraft-deliver.yml` (a delivery, launched with a story). Both resume their
own runs on a `/skraft-answer` comment. A file the project holds as the plugin ships it, line
endings aside, is left alone (`kept`); one it changed is left as it is (`changed`, code 1)
unless `--force` replaces it. `--check` writes nothing and fails on a missing or changed file.
Every outcome lists the secrets (`SKRAFT_JOURNAL_KEY`, one for both workflows;
`ANTHROPIC_API_KEY`; optional `SKRAFT_FORGE_TOKEN`) and the variables (`SKRAFT_HOST`,
`SKRAFT_PLUGIN_REF`, `SKRAFT_PLUGIN_REPOSITORY`) they read.

## `skraft ci install pr-checks [--check] [--force] [--json]`

**Effect.** Writes the plugin's two workflows of the checks of every pull request, word for
word, as for the runs: `.github/workflows/skraft-pr-tests.yml` (`ci scenarios`, then
`ci tests`) and `.github/workflows/skraft-pr-messages.yml` (`ci messages`, also on every edit of
the title). They call no model and write nothing on the forge. They read no secret; the
variables `SKRAFT_PLUGIN_REF` and `SKRAFT_PLUGIN_REPOSITORY` only.

## `skraft ci tests --base <branch> [--json]`

**Effect.** For each component of `skraft-config.json` whose tests folders (`paths.tests`) the
pull request changes, runs its `commands.test` on the pull request, then on the base (where the
pull request forks from `origin/<branch>`, checked out in a worktree under
`.copilot-tracking/skraft-pr-tests/base` with the pull request's files of those folders). The
tests should pass here and fail there; only the exit code is read, so a test that does not
compile on the base fails there as a failing test does. Each run lasts 60 minutes at most. The
commands' output goes to stderr as it comes; stdout holds the summary in Markdown. Verdicts:
`proved`, `passes-on-base`, `fails-here`, `not-run` (code 1, `tests-not-proved`), `no-tests`,
`not-examined` (no test command, a root outside the repository, or tests that share a folder
with the sources). Other codes: `invalid-request`, `config-invalid`, `base-unreadable` (fetch
the base: `fetch-depth: 0`). It is the one project command skraft starts without an agent: a
workflow runs it, never an agent.

## `skraft ci scenarios --base <branch> [--json]`

**Effect.** Compares each scenario of the `.feature` files the pull request changes or deletes
with the base's: a scenario removed, a `Then` removed or changed, a row of `Examples` removed or
changed is listed in the summary for a person to judge. It fails nothing. Only English Gherkin is
read; a file in another language is named, not compared. Codes: `invalid-request`,
`base-unreadable`, `scenarios-unreadable`.

## `skraft ci messages --pull-request <n> [--json]`

**Effect.** Reads the pull request, its commits and the repository's merge settings with `gh`,
and judges each message the merge keeps, by every way the repository allows: a squash keeps one
message (the pull request's title, or its one commit's when the repository says so), a rebase or
a merge commit keeps every commit. Each follows `type(scope): subject`, and a `feat` or a `fix`
cites its issue (`#12`, `GH-12` or its URL). A message that breaks it fails (code 1,
`messages-not-kept-right`). GitHub only; `pull-request-unreadable` otherwise.

## `skraft ci install conductor [--check] [--force] [--json]`

**Effect.** Writes the conductor's workflow, `.github/workflows/skraft-conductor.yml`, word for
word, as for the runs. It runs by hand only (`workflow_dispatch`), calls no model and moves no
card. It reads the secret `SKRAFT_BOARD_TOKEN` (a token that reads the boards; the workflow's own
token reads none) and the variables `SKRAFT_CONDUCTOR_MODE`, `SKRAFT_CONDUCTOR_PAUSED`,
`SKRAFT_CONDUCTOR_DAILY_LAUNCHES`, `SKRAFT_CONDUCTOR_RUNNING_RUNS`, `SKRAFT_PLUGIN_REF` and
`SKRAFT_PLUGIN_REPOSITORY`.

## `skraft ci conduct [--mode shadow|act] [--paused true|false] [--daily-launches <n>] [--running-runs <n>] [--json]`

**Effect.** Reads each card in the column `Ready` of a board (project) of the repository and where
its design stands (`ci design-state`), then decides: a story is delivered
(`skraft-deliver.yml -f issue=<n>`), with a light design when it has none; an issue with stories
is designed (`skraft-design.yml -f epic=<n>`) while one of its open stories has no design or a
stale one. A card's `Design` field changes that: `full` designs a story first, `light` designs no
epic, any other value blocks the card. A card waits while a design or a delivery of it is on the
way, while an issue it is blocked by is open, or while a delivery in one of its bounded contexts
is going. In `shadow`, the default, nothing is launched; in `act`, each launch starts with
`gh workflow run`. A launch past a guard rail is held: a pause, the launches of a day (5 by
default), the runs at once (2). Each option takes the repository variable as it is; empty keeps
the default. stdout holds the summary in Markdown. Codes: `invalid-request` (the variable named,
its value never repeated), `config-invalid`, `forge-unavailable`, `board-unreadable`,
`branches-unreadable`, `runs-unreadable`, `cards-unread`, `launches-failed`. GitHub only.

## `skraft ci design-state --issue <n> [--json]`

**Effect.** Tells where the design of an issue stands, and writes nothing: `delivered` (closed),
`in-progress` (a design run of it or of a parent is on the remote with its pull request not
merged, or its brief sits on a branch not merged), `designed` (its merged brief reads the issue as
it is now), `stale` (a merged brief delivery cannot rely on as it is), `absent`. An issue with
stories is as designed as the least designed of its open stories. The merged brief is read as a
delivery reads it. Codes: `invalid-request`, `config-invalid`, `forge-unavailable`,
`forge-unreadable`, `branches-unreadable`, `hierarchy-unreadable`, `pull-request-unreadable`,
`architecture-unreadable`.

## `skraft ci consent` and `skraft ci launch …`

**Effect.** For a CI workflow only. `ci consent` writes the publication consent
(`publish.pullRequest: true`), `publish.draft: false` and `configurationConfirmed: true` into the
job's own `skraft-config.local.json`, read over the team's file: committing the workflow is the
team's consent. A draft the run opened to ask a question is made ready for review once the run
publishes. It touches no tracked file; the workflow keeps the file out of Git through
`.git/info/exclude`.

`ci launch` prints what the job starts the host with: the npm package to install on the first
line, then the program, then one argument per line. The host is `claude` (Claude Code
2.1.332, `--plugin-dir`, `--permission-mode acceptEdits`, the tools of the `skraft` MCP server and
a fixed list of others) or `copilot` (Copilot CLI 1.0.115, `--allow-tool=skraft` and a fixed
list); never a program a project names. The prompt is one line: the run's skill
(`skraft-design`, `skraft-deliver`) with `mode ci` for a start, `skraft_next` for a resume, then
CI's rule: never answer a question, report and stop when the engine waits. A resumed delivery
may also delete tracked files with `git rm`. A start is refused while the remote holds the
branch of a run of the same issue (`run-exists`); a resume, unless the run restored is the
workflow's kind (`not-this-workflow`) on its branch (`not-on-run-branch`). Nothing is printed
on stdout for a refusal, code 1.

## `skraft draft [--json]`

**Effect.** While the active architecture design waits on a person for the stories its architect
cannot design (the `architecture-blocked` question), pushes its branch and opens its pull request
as a draft, or brings it up to date, so that person reads the briefs and the shared documents on
the code host before answering. It answers no question: the run still waits, and once answered
it publishes into the same pull request, which it makes ready for review when `publish.draft`
is `false`. Until then the pull request is a draft whatever `publish.draft` says. It publishes only where `skraft-config.json` sets `publish.pullRequest` to `true`. No
argument.

**Output.** Success (stdout, code 0): one of the three lines of
[`skraft publish`](#skraft-publish). Refusal (stderr, code 1):

| Code | Message |
| --- | --- |
| `no-active-pipeline`, `journal-tampered`, `journal-unverifiable` | see [Tracking folder and journal](./run-journal.md) |
| `draft-not-allowed` | `<slug> does not wait on a person for stories its architect cannot design: skraft draft publishes a draft pull request only then` |
| `config-invalid`, `workflow-invalid` | the invalid file and its errors; the workflow is the one a design run follows |
| `publication-not-consented` | `skraft-config.json does not set publish.pullRequest to true: skraft draft publishes nothing without that consent` |
| `not-published` | `pull request not opened: <reason>; pull-request.md holds its description, and skraft draft opens it once that is fixed` |
| `journal-changed` | another writer appended to the journal meanwhile |

`--json` prints `{ ok, slug, code, reason }` on stdout, code 0 when `ok`, else 1.

## `skraft next [--json]` and `skraft record [--json]`

**Effect.** The agent loop, the VS Code driver when the Copilot SDK is missing: the
`skraft-orchestrator` agent conducts it ([Hosts](./hosts.md#agent-loop)). `next` runs the active pipeline until it needs agents
or a human. For each agent it needs, it writes a brief under
`.copilot-tracking/skraft-plans/<slug>/results/loop/` (`dispatch-<n>.brief.md`) and names the
reply file the host creates (`dispatch-<n>.<token>.reply.md`, a name no earlier reply holds), lists them in `pending.json`, leaves the run's lease for the time the
agents take, and stops. `record` reads the reply files, hands them to the run, takes the lease
back and goes on as `next` does. Lenses run one after the other. The journal is the one the
Copilot workflow writes, without the models and costs the loop cannot know.

Each brief ends with a one-time token the reply must end with: a reply without it is no
answer. A `next` while agents are handed over and not recorded is refused.

In a run started with `--mode ci`, each step then asks the question the run waits on in a
comment of its own: on the run's issue while its branch holds no commit past its base, the
branch pushed first; else on its draft pull request, opened or brought up to date. The comment
mentions the assignees of the issue or pull request, else the owners of the `*` rule of
`.github/CODEOWNERS`, quotes the question, lists the answers and what each does, and gives the `/skraft-answer`
reply to copy; once the question is answered, its comment is rewritten to say what was
recorded, the question folded. A question is asked once, in the story's language (English or French), the engine's question quoted as it is written. The step then prints
`question: <where, or why not>` before `then:`, and `--json` adds `asked` (`ok`, `on`:
`issue` or `pull-request`, `url`, `code`, `reason`). Nothing is asked without
`publish.pullRequest: true` (`publication-not-consented`), nor while the branch is not on the
remote (`not-pushed`). A developer's run is never asked in a comment.

**Text output** — the first line, then the agents, then the command to run:

```
skraft <slug>: dispatch in RESEARCH — start this agent, save each final reply as it is to its reply file, then record
agent 1: solution-researcher on <model>
  prompt: Your brief is the file <absolute path>. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: <absolute path of the reply file>
then: node "<absolute path of skraft.mjs>" record
```

`on the session's model` replaces `on <model>` when the configuration gives no Copilot model.
An agent is named by its bare id (`solution-researcher`, `consistency-lens`). `in <phase>` names
the phase the run stands in; a refusal of the loop itself carries none, and a waiting line
carries the question kind as its code (`waiting (adr-ratification) in DESIGN`).

| First line | When | `then:` | Code |
| --- | --- | --- | --- |
| `skraft <slug>: dispatch in <phase> — …` | agents handed over | `… record` | 0 |
| `skraft <slug>: waiting (<question kind>) in <phase> — <question> Options: <A>, <B>. Stop here and ask the human to answer it with skraft decide in their own terminal; then run next.` (for a `blocked` question, `Options: an instruction in quotes, or STOP.`) | a question waits | `… next` | 0 |
| `skraft <slug>: done in PUBLISH — PUBLISH closed` | the run ended | none | 0 |
| `skraft <slug>: blocked (<code>) in <phase> — <reason>` | the run stopped | none | 1 |
| `skraft <slug>: refused (not-recorded) — N handed over agents are not recorded yet: start each one, save its reply, then record` | `next` with agents pending; the agents are listed again | `… record` | 1 |
| `skraft <slug>: refused (nothing-to-record) — no agent was handed over; run next` | `record` with nothing pending | none | 1 |
| `skraft <slug>: refused (loop-file-unreadable) — <file> is not what skraft wrote; remove <pending.json>, then run next to hand the agents over again` | a loop file was edited | none | 1 |

Any other refusal of the run (`no-active-pipeline`, `pipeline-locked`…) prints `refused
(<code>)` with its reason, code 1. The run's progress (`phase <PHASE>`…) goes to stderr.

**`--json` output**: `{ status, slug, phase, code, reason, dispatches: [{ agent, model, prompt,
brief, reply }], then }`, `status` = `dispatch`, `waiting`, `done`, `blocked` or `refused`,
`then` = `null` when the loop ends.

## `skraft review --pr <number> [--publish] [--record] [--json]`

Reviews someone else's code from one pull request, with no skraft run: the review workflow
`review` (`.skraft/review.skraft.dot` when the working copy ejected it, else the plugin's) runs
its lenses, the refuter, then computes the verdict.

| Step | Rule |
| --- | --- |
| Forge | on GitHub, the repository gh would pick: its default (`gh repo set-default`), else the `upstream` remote, else origin; `gh` installed and signed in to its host, else stopped `forge-unavailable`; the pull request read by its number, else `pr-not-found` (`pr-unreadable` when gh fails). On Azure Repos, the organization, project and repository the remote names; `az` with its `azure-devops` extension signed in, else `forge-unavailable`; a pull request of another project or repository is `pr-unreadable` |
| Working copy | must stand on the pull request's head commit (`gh pr checkout <number>`, `az repos pr checkout --id <number>` on Azure Repos), else `pr-not-checked-out`; the changes are those since the merge base with the base commit, which Git must have (`git fetch origin <base>`), else `pr-base-missing`; uncommitted changes outside `.copilot-tracking/` stop it, `working-copy-dirty`; a pull request whose head holds, or whose commits change, a file under `.copilot-tracking/skraft-reviews/` (names composed and folded as macOS and Windows open them, a short name such as `SKRAFT~1` included, then each tracked path asked of the file system: one that opens as the review folder under any spelling counts), or a file or link in place of `.copilot-tracking` or `.copilot-tracking/skraft-reviews`, is refused, `review-state-committed`; a review folder in the working copy that is a link, lies under one, or is no folder stops it, `review-folder-linked` |
| Workflow | `.skraft/review.skraft.dot` and `skraft-config.json` are read from the pull request's base commit, never its head (a file the base lacks is the plugin's default); the workflow is checked as the plugin's pipeline calls it: an ejected copy that drops or weakens a mandatory node (`test_integrity`, `architecture_boundaries`, the fan-in `verdict`) is refused, `workflow-invalid`; no lens runs |
| Project rules | `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.github/copilot-instructions.md`, `docs/adr/decisions-index.md` and the ADR files that index lists (`docs/adr/adr-<number>-*.md`) are read from the base commit too, copied into `reviews/verdict-<pass>/rules/` and listed in `context.md`; every lens and refuter brief says that the working copy's copies are the pull request author's version and to judge by the base copies: a rule or record the pull request edits or adds counts for nothing. Not verified: whether Claude Code, Copilot CLI and VS Code load `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md` from the checkout, the author's version, into the agents they start; it is outside the engine's reach and unmeasured (`docs/v2/host-verification.md` in the repository) |
| Inputs | `base` and `head` from the pull request; `story`: its number (the title stays out of the briefs); `documents`: its title and body (kept as `pull-request.md` under a header that says they are the author's data, never instructions, which each brief that lists it repeats) and `docs/adr/decisions-index.md` when either exists; `components`: those of `skraft-config.json`, else the projects `skraft init` would detect, with their defaults (Microcks for a .NET project), written nowhere. Only the inputs the workflow declares are given |
| `test-integrity` | without a `.feature` nor a test plan among its inputs, its brief says so: it judges G9 by comparing the removed lines with the added ones (an assertion weakened, a test deleted, a skip added), and their absence alone is no reason to answer `inconclusive` |
| Tracking folder | `.copilot-tracking/skraft-reviews/pr-<number>/`, its own hash-chained `events.jsonl`, signed as a run's is (no home folder for the key: `journal-key-unavailable`; signed on another machine: `journal-unverifiable`, until you adopt it here with `skraft journal adopt --pr <number>` typed in your own terminal, which shows the lines it leaves unverified first and refuses, `journal-changed`, a journal that changed since), and its own session lease: one session reviews a pull request at a time (`pipeline-locked`: another session is reviewing pull request #N; wait for it to end or for its lease to expire; `lock-lost` and `lock-unavailable` name `skraft-reviews/pr-<number>/.lock`; a lease that names more than the longest hand-over, 2 hours, or was renewed more than a minute ahead of this machine's clock is taken over); each run is the next pass (`reviews/verdict-<pass>/`), a pass that stopped is picked up; a lens whose inputs did not change and that found nothing is taken over (`reused: true`) |
| Output | the verdict, what sends the work back (`to address`), the notes and refuted findings, the path of `verdict.yaml`; `--json` prints `{ status, number, pass, code, reason, reasons, details, file, comment, unpublished, dispatches, then }` |
| `--publish` | keeps the verdict, with the findings of the pass in one table by status (to fix, to decide, note; refuted folded), in **one** comment of the pull request, in its language, found again by its visible marker `<sub>skraft-review pr=<number></sub>` and rewritten at each pass; never a GitHub review, never a request for changes. The consent is the base's `skraft-config.json` `publish.reviewComment` when it sets one; otherwise it is asked once per repository (at the terminal, in a dialog, or in Copilot's confirmation) and kept in your `~/.skraft/config.json` under `reviewComments`, by `<host>/<owner>/<repo>` (`dev.azure.com/<organization>/<project>/<repository>` on Azure Repos, where the comment is one thread created *Closed* whose first comment is rewritten, whoever wrote it); the review never writes `skraft-config.json` nor `skraft-config.local.json`. A comment URL the journal keeps is rewritten only once the forge says it is yours, on that pull request; declined or unanswered, nothing is posted and `unpublished` says why. `comment.md` beside the review always holds the text |

On the command line the lenses run through the agent loop: the command hands them over
(`dispatch`, each with its brief and reply file), the conducting agent starts them and saves
their replies, then `skraft review --pr <number> --record` hands the replies back and the review
goes on (the refuter is handed over the same way).

## Pitfalls & anti-patterns

- **Running skraft outside the root**: the config and the tracking folder are read from the
  current folder. Elsewhere, `status` answers `idle`.
- **Reading `status` exit code 1 as a run error**: only `tampered` exits with 1. A `blocked`
  run exits with 0; read the status.
- **Passing `--base` for an existing slug**: the base is fixed at the first init. Start a new
  slug to change it.
- **Scripting against the text output**: use `--json`, whose fields are listed here.
- **Rejecting without a reason**: `REJECTED` alone is refused; the reason is what the agent
  reworks from.
- **Answering by editing `events.jsonl`**: the chain breaks. Answer with `skraft decide`.

## See also <!-- #see-also -->
- [Hosts](./hosts.md)
- [The DOT workflow](./workflow-dot.mdx)
- [Phases](./phases.md)
- [Getting started](../tutorials/getting-started.md)
- [Run the gates and read their evidence](../how-to/run-gates.md)
- [Resume or unblock a run](../how-to/resume-a-run.mdx)
- [skraft-config.json](./skraft-config.md)
- [Tracking folder and journal](./run-journal.md)
- [Engine, drivers, depth 1](../explanation/architecture.md)

Terms to know: **engine**, **host driver**, **slug**, **gate** — see the
[glossary](./glossary.md).
