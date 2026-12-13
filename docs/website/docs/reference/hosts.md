---
title: "Hosts"
description: "Claude Code, Copilot CLI and VS Code: prerequisites, install, driver, commands, human questions, run tracking, and what each host can or cannot do."
persona: software-engineer
---

# Hosts

skraft runs under three hosts, Claude Code, Copilot CLI and VS Code, each driven by a driver that carries out what the same engine asks.

Why an engine and drivers, and the Copilot driver contract:
[Architecture](../explanation/architecture.md).

## Prerequisites <!-- #prerequisites -->

| Tool | Version | For |
| --- | --- | --- |
| Node | 22 or later | the engine, the `skraft` command line, the Copilot extension; `skraft doctor` checks it |
| Git | — | each component's base and commits |
| Docker or Podman | — | the tests that run Microcks or Testcontainers, the walking skeleton's database by default; without either, the agent stops blocked and a human is asked to start one |
| `gh` | signed in to the repository's host | only to read the story's issue (`--issue`), open the pull request, comment on the issue, `skraft review --pr`; the engine never goes through an MCP server; see [Forge](./skraft-config.md#github-through-gh) |
| `az` | signed in to the organization, with its `azure-devops` extension | on Azure DevOps only, to read the story's work item (`--issue`), keep the run's comment on it, open the pull request, and review a pull request (`skraft review --pr`: read it, keep the review's thread); the engine never goes through an MCP server; see [Forge](./skraft-config.md#azure-devops-through-az) |
| Copilot CLI | — | Copilot CLI; under VS Code, the SDK driver (`skraft-run.mjs`) starts it headless |

## Install <!-- #install -->

| Host | Install |
| --- | --- |
| Claude Code | `/plugin marketplace add SebastienDegodez/skraft-plugin`, then `/plugin install skraft` |
| Copilot CLI | install `skraft` from the repository's marketplace, or install a clone with `copilot plugin install ./plugins/skraft-framework` |
| VS Code | `skraft` under `@agentPlugins` in the Extensions view, or a clone registered in `chat.pluginLocations` |

The `skraft-backlog` plugin (DISCOVER, DISCUSS) installs separately, from the same marketplace;
it shares no runtime code with `skraft`. So does the `skraft-brownfield` plugin.

## Drivers <!-- #drivers -->

A driver carries out what the engine asks; it decides neither the order, nor the verdict, nor
the progress. It alone starts agents (depth 1).

| Driver | Host | Starts the agents | Asks the questions | Shows the run |
| --- | --- | --- | --- | --- |
| `drivers/claude-mod/` | Claude Code | `$.agent.spawn`, a batch in parallel | `$.ui.ask`, the pane's buttons | Skraft pane, `/skraft` |
| `drivers/copilot-workflow/` | Copilot CLI | `ctx.agent`, bounded by `maxConcurrentSubagents` | `ctx.pause`; model asks exact question through native `ask_user` or `askQuestions`, relays reply with `skraft_decide`, resumes same run ID | `skraft-pipeline` canvas, `/workflows` log |
| `drivers/copilot-sdk/` | VS Code, Copilot SDK present | starts the Copilot CLI headless and follows the `skraft-pipeline` workflow in it | in the terminal | terminal |
| `drivers/cli/` | VS Code without the SDK, and any terminal | `skraft next` writes the briefs, the orchestrator agent starts the sub-agents, `skraft record` resumes; lenses one after the other | native question then MCP `skraft_answer`; standalone terminal: `skraft decide` | `skraft status`, `WORKFLOW.md` |

Use cases each driver calls:

| Driver | Use cases |
| --- | --- |
| Claude Code mod, Copilot workflow | `Init`, `RunPipeline`, `Observe`, `Decide`, `ReviewPullRequest` |
| Copilot SDK | none directly: it runs the `skraft-pipeline` workflow in the Copilot CLI |
| command line | `Init`, `Observe`, `Decide`, `RunGate`, `Doctor`, `ConfigureComponents`, `WorkflowCommands`, `Publish`, `AdoptJournal`, `Migrate`, `ReviewPullRequest`, and `RunPipeline` through `next` / `record` |

## Start, answer, follow <!-- #at-a-glance -->

| Host | Start or resume a run | Answer a question | Follow the run |
| --- | --- | --- | --- |
| Claude Code | `/skraft <slug> [#issue] [title]`, or the `skraft-orchestrator` agent | the dialog, the pane's buttons, or `/skraft decide <answer>` | the Skraft pane, `/skraft` |
| Copilot CLI | `/skraft <slug> [#issue] [title…]` ([the command](#skraft-command)), or the `skraft:skraft-orchestrator` agent; both run the `skraft-pipeline` workflow | native chat question; model relays human reply with `skraft_decide` | the `skraft-pipeline` canvas, the `/workflows` log, `skraft status` |
| VS Code | `/skraft` in the chat says what to type but starts no run from there; `node "<plugin folder>/engine/drivers/copilot-sdk/skraft-run.mjs" <slug>`; without the Copilot SDK, the `skraft-orchestrator` agent, which conducts `skraft next` / `skraft record` | MCP loop: native question then `skraft_answer`; SDK terminal: `skraft decide` | `skraft status`, `WORKFLOW.md` |

Without a slug, the run resumes the working copy's active pipeline. One session drives a
pipeline at a time: a second one is refused (`pipeline-locked`) while the first holds the run's
lease.

The `skraft-orchestrator` agent only launches. It first chooses the run the request asks for:
the design of an issue, its delivery, or every phase; a request that names an issue but none of
these is asked back. A design or a delivery goes to the `skraft-design` or `skraft-deliver`
skill; under Claude Code, where the agent starts no subagent, it tells you to run
`/skraft-design <number>` or `/skraft-deliver <number>` instead. Every phase: under Claude Code
its pipeline tool is `mcp__skraft__run_pipeline`; under Copilot CLI it runs the `skraft-pipeline`
workflow; under VS Code it conducts the `skraft next` / `skraft record` loop and writes only the
reply files it lists.

## Claude Code <!-- #claude-code -->

The mod (`hooks/skraft-mod.tsx`, the one module `hooks/hooks.json` declares) calls the engine
without Node or `import()`: it runs Git through `$.process.run`.
Every `/skraft` opens the **Skraft** pane (`skraft-pipeline`).

| In the conversation | Effect | Answer |
| --- | --- | --- |
| `/skraft <slug> [#issue] [title…] [--base <ref>] [--from-artifacts]` | Init of the slug, then a background run | `skraft <slug> started — progress in the Skraft pane.` |
| `/skraft`, `/skraft status`, `/skraft help` | view of the active pipeline | `skraft <slug> — <status>`, one line per phase (`✓` closed, `▶` open, `·` pending), reason, agent, `cost: ~$<amount> (approximate: it includes anything else exchanged in this session while an agent ran)` |
| `/skraft review [--pr] <number> [--publish]` | reviews pull request `<number>` in the background, as `skraft review --pr` does, its lenses spawned together; the consent to publish asked in a dialog (header `PR comment`) | `skraft review #<number> started — progress in the Skraft pane.`; at the end the notification `skraft review #<number>: <status> (<code>) — <reason>`; no number: `skraft: /skraft review <pull request number> [--publish]` |
| `/skraft decide [<key>] <answer> [reason…]` | records the answer (same rules and refusals as `skraft decide`), then resumes the active pipeline | `<slug>: <key> answered <answer>; run the pipeline again to go on`, then the start line; refused: `skraft: not recorded — <reason>` |

In `/skraft <slug> …`, `#<number>` right after the slug gives the issue; the remaining words
form the title; `--base <ref>` and `--from-artifacts` may go anywhere after the slug. Other answers:

| Case | Answer |
| --- | --- |
| Init refused | `skraft <slug>: not started — <reason>` |
| a run is already going | `skraft is already running <slug>; see the Skraft pane.` |
| end of the run (notification) | `skraft <slug>: <status> (<code>) — <reason>` |

In `/skraft decide`, a first word shaped like a key (`adr-1`) names the question; without
it, the answer goes to the question the run waits on. The words after the answer are the
reason. For a `blocked` question, every word after the key is the instruction
(`/skraft decide design-1 use the bank gateway`), and an option (`STOP`) counts only typed alone.

When the engine asks a question, the mod opens a `$.ui.ask` dialog with the question, its
options and a header (`ADR`, `Reporting`, `Environment`):

| In the dialog | Effect |
| --- | --- |
| an option that is not a refusal | recorded as the answer; the run goes on |
| a refusal (`REJECTED`) | a second dialog: `Why REJECTED? Type the reason under Other; it goes back to the agent.`; the text typed under Other is the reason; `Not now` or `Answer later` give no answer |
| text typed under Other in the first dialog | an option typed in any case is that option; other text is a refusal with that text as its reason when the question has one (`adr-ratification`, `scenario-review`), the instruction for a `blocked` question, and is refused as an answer otherwise (the run waits) |
| an instruction typed under Other | shown back in a dialog `Send this instruction to <step>? <instruction>` with `SEND` and `CANCEL`: `SEND` records it and the run goes on; `CANCEL` puts the question again |
| a text with no word typed as an instruction (`5`, `42?`, `ok`) | refused without being shown back, and the question is put again |
| dialog dismissed, the `SEND`/`CANCEL` one included | no answer: the run waits for `/skraft decide` |

A question that takes an instruction is put at most 3 times: after three texts refused or
instructions cancelled, the run waits for `/skraft decide`, nothing recorded. An instruction holds
a word: three letters in a row, combining marks counted (`करो`, `été`), or two letters of a
script written without spaces (Chinese, Japanese kana, Korean: `修复`); a digit, a sign or two
Latin letters alone is refused on every host, with a message that never repeats the text.

The **Skraft** pane shows the phases, each followed by its steps of the workflow graph
(`  ✓ design — solution-architect: done, pass 2, $1.00`: `✓` done, `▶` in progress, `·` to
come; what the step runs, its outcome, its pass from the second on, its cost), the current
agent, the last pass of each review (`review design_review: needs-rework — consistency fail
(1), fitness pass`), the quality evidence of the last delivery (`Quality evidence: build run 1, test run 4`), the cost and the latest lines of the progress log, as many as
the pane's height allows. `/skraft` prints the same view without the steps. While the run
waits, the pane and `/skraft` show the question and `answer: /skraft decide adr-1
RATIFIED|REJECTED (with your reason after REJECTED)`, or `answer: /skraft decide design-1
<instruction>|STOP` for a `blocked` question, whose only button is `STOP`.

The pane also shows one button per option of the question the run waits on. A press is the
person's answer, recorded as `/skraft decide` records it (same refusals), journaled
`by: "host"`, then the run resumes; the outcome goes to the transcript. A refusal (`REJECTED`)
first asks its reason in the dialog described above; without a reason nothing is recorded.
A press comes from the person on the pane (a click, its hotkey or Enter: `ui.press`, Claude
Code 2.1.304 mod API); no tool of the model raises one.
While a run of the session drives the pipeline, its own dialog asks and the pane shows no
button; a press then is refused (`skraft is running; answer in its dialog`). A press that fails
for another reason says `skraft: the answer could not be recorded; answer with /skraft decide`.

```console title="Skraft pane"
skraft checkout — running
▶ DESIGN
  ✓ design — solution-architect: done, pass 2, ~$1.00
  ▶ design_review — consistency, fitness: pass 2, ~$0.38
  ✓ adr — adr-ratification: answered
· DISTILL
  · distill
```

The block shows the pane's text for a `checkout` run in DESIGN, as the mod's view tests check it.
Next to a dialog, while a question waits (the figure was captured when the publication consent was
still asked inside a run; `/skraft-init` settles it beforehand now, and the question a run stops on
is one of `adr-ratification`, `scenario-review`, `environment` or `blocked`):

![Claude Code: on the left the Pull request dialog with ACCEPTED, DECLINED and Type something; on the right the Skraft pane, "skraft checkout — waiting", RESEARCH open on publish_consent, the steps of the other phases to come, then the question and how to answer it](/img/screenshots/shared/claude-skraft-pane.png)

**Tool `mcp__skraft__run_pipeline`** (called by the model): starts or resumes the pipeline
and returns at once; the run goes on in the background.

| Field | Type | Rule |
| --- | --- | --- |
| `slug` | string | kebab-case; absent or empty → resumes the active pipeline; the tool never picks a slug |
| `issue` | integer | taken only when positive |
| `title` | string | story title |
| `base` | string | git ref; only for a new slug |
| `fromArtifacts` | boolean | start in DESIGN from the DISCUSS stories, as `--from-artifacts` |

### Model and cost <!-- #claude-code-models -->

The first Claude Code model the configuration gives the agent's family goes
to `$.agent.spawn` as `model`; without one, the agent file's model decides. The effort is not
passed (`$.agent.spawn` takes no `effort`): the agent file's own applies; `skraft doctor` still
shows the effort assigned. The mod journals the session's cost before and after each agent, in
USD, approximate.

## Copilot CLI <!-- #copilot-cli -->

The `com.github.copilot/extensions/skraft-pipeline/` extension registers the `skraft-pipeline`
and `skraft-review` workflows, the `skraft_decide` tool and the `skraft-pipeline` canvas. The
working directory is the session's, read again when a run starts and on each tool call.

The plugin also ships `com.github.copilot/hooks/hooks.json` with an empty `hooks` object: Copilot
CLI reads a plugin's hooks only there, and logs an error at every session without it
([why](../explanation/guardrails.md)).

### `/skraft` command <!-- #skraft-command -->

The `skraft` plugin ships `com.github.copilot/commands/skraft.md`, which gives Copilot the syntax of
`/skraft` in Claude Code. Claude Code keeps the mod's `/skraft`: the plugin has no `commands/` folder
for it. The command prose is not verified by Vally.

**Name.** Measured by the host probe on Copilot CLI 1.0.105, in the SDK's command registry (the
interactive menu was not read): a plugin command named like its plugin is exposed without a prefix,
any other as `<plugin>:<command>`. The manifest of `skraft` is named `skraft`, so the command is
`/skraft`; `skraft-refine` of `skraft-backlog` is `/skraft-backlog:skraft-refine`. With both plugins
installed, each is listed once and none masks the other. The text typed after the command reaches
the prompt, appended at its end.

The first word picks the route. A route runs through Copilot only when the session offers the
`skraft-pipeline` and `skraft-review` workflows; otherwise the command starts no run, no review and
no agent, and says what to type.

| Typed | With the workflows | Without them |
| --- | --- | --- |
| `/skraft`, `/skraft status`, `/skraft help` | opens the `skraft-pipeline` canvas on its Run tab; starts and resumes nothing | tells you to type `skraft status` |
| `/skraft <slug> [#issue] [title…] [--base <ref>] [--from-artifacts]` | runs `skraft-pipeline` with `{ slug, issue, title, base, fromArtifacts }`, and relays its status, code and reason | starts nothing: gives the `skraft-run.mjs` line to type, or tells you to select the `Skraft - Orchestrator` agent |
| `/skraft decide [<key>] <answer> [reason…]` | reads `skraft_decide {}`, asks the exact question with the native tool, relays its human reply, resumes the same workflow run ID | MCP: native question then `skraft_answer`; without MCP: native reply then terminal `skraft decide` |
| `/skraft review <number> [--publish]` | runs `skraft-review` with `pr` and `publish` | tells you to type `skraft review --pr <number> [--publish]` |
| `/skraft backlog [criteria…]` | hands over to the backlog agents (below) | same |

A run that ended (`blocked`, `refused`, `error`) is resumed from its journal by starting `skraft-pipeline`
again, with `{}` for the active pipeline or with the same arguments. Never use `resumeFromRunId` on it:
the host answers `non_resumable`, or replays the outcome of the earlier pause while `skraft_status`
reports `running`. Only a run paused on a question resumes under its own run ID (`/skraft decide`).

Examples, the same as in Claude Code:

```console title="Claude Code"
> /skraft paiement #42 Paiement par carte
> /skraft paiement --base develop
> /skraft paiement --from-artifacts
```

Two intended differences from Claude Code. `decide` records nothing from the typed words: under
Copilot the model relays the human reply returned by the native question tool. `backlog` is a
reserved word, unless a pipeline named `backlog` already exists (`.copilot-tracking/skraft-plans/backlog/`): then
`/skraft backlog …` takes the Run route, resumes or starts that pipeline, and says that for the backlog route you
select `Skraft - Backlog Discoverer` as the chat's agent directly.

`/skraft backlog [criteria…]` needs the optional `skraft-backlog` plugin; without it the command says so and
gives `copilot plugin install skraft-backlog@skraft`, and every other route still works. With it, the command starts no
agent: you select `Skraft - Backlog Discoverer` as the chat's agent and give it the criteria, then `Skraft - Backlog Planner` to
refine the issue you choose, then `/skraft <slug> --from-artifacts` develops the story. Each step waits for you;
nothing moves to development by itself.

There is no `story` or `resume` subcommand, and no `--issue` or `--title` option in the chat. A typed `#42` alone is passed as a slug and the engine
refuses it.

### `skraft-pipeline` workflow <!-- #skraft-pipeline -->

The `skraft-pipeline` dynamic workflow starts agents through `ctx.agent`.

| Arg | Type | Rule |
| --- | --- | --- |
| `slug` | string | present → Init then run; absent → resume the active pipeline |
| `issue` | integer | issue number |
| `title` | string | story title |
| `base` | string | git ref; only for a new slug |
| `fromArtifacts` | boolean | start in DESIGN from the DISCUSS stories, as `--from-artifacts` |
| `agentIds` | object | `{ "<agent file id>": "<session agent id>" }` |

Any other key is refused (`invalid-args`), and so is an `agentIds` entry that does not name a session agent for that same agent file (`invalid-agent-ids`); nothing starts and the refused value is never echoed.

The workflow returns `{ status, slug, phase, code, reason }` (`status` = `done`, `blocked`,
`waiting` or `refused`) and logs `<slug>: <status> (<code>): <reason>`. A resume does not
restart an agent whose outputs are already filled.

When the engine asks a question, the registered workflow logs its exact text and structured
question, then pauses durably with `ctx.pause(<key>)`, without calling `session.ui`.
The model reads `skraft_decide {}`, presents that exact text and options through the offered
native `ask_user` or `askQuestions` tool, and requests any refusal reason there. Only the
returned human reply is relayed with `skraft_decide {key, answer, reason?}`, journaled
`by: "decide"` without a receipt or second confirmation. Successful record resumes the
SAME workflow run ID, never a new workflow. Missing native tool or dismissal leaves the run
paused with a concrete blocker and no record.

```
Waiting for you — <question>
{"question": {"key": "<key>", "kind": "<kind>", "text": "<question>", "options": ["<option>"], "refusals": [], "header": "<header>"}}
Present this exact question and options through the offered native ask_user or askQuestions tool.
```

Decide retains option validation, required refusal reasons and instruction limits:
an instruction over 1000 characters or without words is refused, with no record.

### `skraft-pipeline` canvas <!-- #canvas -->

| Rule | Detail |
| --- | --- |
| Input | `tab` only, the tab the page shows first (`run`, `configuration` or `workflow`); a slug or any other key is refused; it shows the active pipeline (`.active-slug`) of the session's directory, read on each open, action and refresh |
| Content | four tabs. **Run**: each phase and its steps, the last pass of each review, the quality evidence of the last delivery, the edges taken, the question waiting; no cost. **Configuration**: the forge, the components as written, the consents, the models (one text field per family and host: the names tried in order, separated by commas; a field left empty leaves the layers below it and the host to decide) and what each agent of the workflow receives per host, the quality bar read-only. **Workflow**: each workflow the run can follow, step by step, with the run's current step highlighted. **Journal**: read-only, from `events.jsonl`; each step recorded (pass, attempt, outcome, the edge taken) and each human decision (answer, reason, `by`), the last 200, with the state of the hash chain (intact, broken, unverifiable); a broken chain shows no entry |
| Action | `get_pipeline` and `get_configuration`, read-only; the page has no answer form nor route. The one write is an edit of the configuration from the Configuration tab: components and consents go to `skraft-config.json`, `assign` and `models` to `skraft-config.local.json`; the engine checks every edit as a run loads it and writes nothing it would refuse. The page applies the model-name rule as you type: a refused name is flagged on its field and nothing is sent while one is flagged |
| Server | one server on 127.0.0.1 per open instance, token in the URL, CSP `default-src 'none'`; 4 instances at most; the only route that writes is `POST /configuration` (token in `X-Skraft-Token`, JSON of at most 64 KiB) |

The question waiting is followed by `Answer it
in the Copilot chat, where Copilot puts it to you; or type skraft decide <key> <answers> in a
terminal.`; it takes no answer.

While a question waits, a **We need you** button shows in the header. It leads to the question on the Run tab, and so does the `n` key outside a field. It answers nothing: the answer goes through native chat or the standalone `skraft decide` terminal route.

The figure below was captured when the publication consent was still asked inside a run; the
button and the box work the same for the questions a run stops on today.

![skraft-pipeline canvas: status WAITING, a "We need you" button in the header and a "Pull request" box with the question and how to answer it, RESEARCH open on publish_consent, the other phases to come](/img/screenshots/shared/pipeline-canvas-question.png)

The page speaks the browser's language, French or English. The sentences the driver fixes (no working directory, an unreadable pipeline or configuration, a configuration that could not be saved, where to answer the question) and the page's own words follow it; what the engine writes (steps and their outcomes, reviews, the question, the engine's refusals) shows as the engine wrote it, and the model reads the English text of `get_pipeline` and `get_configuration`. Each phase says its state in a word (closed, under way, to come) and each step in a word only a screen reader reads; a polite live region announces a new run status and a question that comes to wait. The consents are one tab stop per choice group: the arrow keys, Home and End move the choice. Under forced colours the chosen choice, the selected tab and the phase and step under way keep a fill, a border or an outline, and `prefers-contrast: more` darkens the soft text and the rules. After five attempts to reach its server again (about 45 s) the page says to close the canvas and open it again from Copilot: a server started again has a new address and token, which a reload cannot reach. All of this is checked in a browser with emulated colours and contrast; it was not read with a screen reader nor with Windows High Contrast.

Before the first phase of a working copy, the workflow puts the `configuration` question in the chat: *Start this run with the configuration of this working copy?* `START` goes on and is kept in `skraft-config.local.json` (`configurationConfirmed`), so later runs start without asking; `STOP` starts nothing. Pass `configure: true` to the workflow to be asked again. The workflow never opens the canvas: to read or edit the configuration before you answer, ask Copilot to open it on its Configuration tab; saving an edit leaves the question waiting for your answer in the chat. The CLI and the Claude Code mod never ask it.

### `skraft_decide` tool <!-- #skraft-decide -->

`{}` reads the exact pending question as JSON without elicitation or writes.
`{key, answer, reason?}` records the native human reply relayed by the model through Decide,
with `by: "decide"`. Key and answer are required together; unknown, invalid, stale or duplicate
submissions are refused. No receipt or second confirmation. The tool answers
`Recorded: <slug>: <key> answered <answer>; run the pipeline again to go on. Resume the
paused skraft-pipeline run (/workflows).`, or `Refused: <reason>; nothing was recorded.`
Resuming the run acts on the answer; agents already done are not run again.

### `skraft-review` workflow <!-- #skraft-review -->

Arguments { `pr`, `publish`, `agentIds` }. It reviews one pull request as
`skraft review --pr` does, its lenses through `ctx.agent`. `pr` is a positive integer; any other
key or value is refused (`invalid-args`) without being echoed. With `publish: true`, the consent
is logged, then confirmed by the person in the host's dialog (`session.ui.confirm`: keep one
review comment on pull request #N) and journaled `by: host-confirmed`; in autopilot or without a
dialog nothing is recorded or posted, and the log points to `skraft review --pr <number> --publish`
in a terminal.
It returns the review's outcome and logs `skraft review #<number>: <status> (<code>): <reason>`.

### Model and cost <!-- #copilot-models -->

A dispatch carries the Copilot models the configuration gives the agent's
family (the preferred first) in the `model` option, and its effort in `reasoningEffort`. Copilot
refuses the effort: the same call goes again without it. Copilot refuses the model: the next one
in the list, then the session's model. With no model configured, the agent runs on the session's
model. No cost is journaled: Copilot counts credits.

## VS Code <!-- #vs-code -->

`skraft doctor` says which of the two drivers applies (its `vscode` check).

### Copilot SDK driver <!-- #copilot-sdk -->

```console
$ node "<plugin folder>/engine/drivers/copilot-sdk/skraft-run.mjs" [<slug>] [--issue <number>] [--title <text>] [--base <ref>] [--from-artifacts] [--allow-all-tools]
```

| Rule | Detail |
| --- | --- |
| SDK | the newest `~/.copilot/pkg/<platform>/<version>/` that holds `copilot-sdk/index.js` and the CLI entry; `COPILOT_CLI_PATH` set to that entry unless it is set |
| Run | opens a headless session in the working copy with the plugin, runs the `skraft-pipeline` workflow and follows it to a final status; the engine and the Copilot workflow driver do the rest inside the CLI |
| Permissions | each permission an agent asks for is put at the terminal (`y` approves it once); `--allow-all-tools` approves all; with no terminal, rejected |
| Question | a paused run waits: `skraft decide` in a terminal, then `skraft-run.mjs` again |
| Exit code | 0 run done or waiting; 1 otherwise; 2 malformed line |
| Failures | each SDK call has a timeout (`rpc-timeout`), following the run a deadline (`run-too-long`); Ctrl-C stops the follow; no SDK text is passed on |

A run that pauses on the ADR question, is answered with `skraft decide`, then is started again:

```console title="VS Code terminal"
$ node "<plugin folder>/engine/drivers/copilot-sdk/skraft-run.mjs" checkout --issue 42 --title "Pay by card"
skraft-run: skraft-pipeline running
skraft-run: skraft-pipeline paused
skraft: waiting (paused) — the run waits on a question: see it with skraft status, answer it with skraft decide, then start skraft-run again
$ skraft status
skraft checkout: waiting
RESEARCH  closed
DESIGN  open
DISTILL  pending
DELIVER  pending
PUBLISH  pending
question: adr-ratification (adr)
answer: skraft decide adr-1 RATIFIED|REJECTED (--reason <text> with REJECTED)
Ratify the Proposed ADRs docs/adr/adr-001-card-payment.md? RATIFIED marks them Accepted; REJECTED sends DESIGN back with your reason.
$ skraft decide adr-1 RATIFIED
checkout: adr-1 answered RATIFIED; run the pipeline again to go on
$ node "<plugin folder>/engine/drivers/copilot-sdk/skraft-run.mjs"
skraft-run: skraft-pipeline running
skraft-run: skraft-pipeline completed
skraft checkout: done in PUBLISH — PUBLISH closed
```

### `next` / `record` agent loop <!-- #agent-loop -->

Without the Copilot SDK, the `skraft-orchestrator` agent conducts the command line's loop:

1. `skraft next` runs the active pipeline until it needs agents or a human; for each agent it
   writes a brief under `<tracking folder>/results/loop/`, names the reply file to create and
   lists them in `pending.json`.
2. The orchestrator starts each agent named, on the model given, and saves its final reply in
   its reply file, which it creates.
3. `skraft record` hands the replies to the run and goes on as `next` does.
4. A question stops the loop: the orchestrator reads `skraft_status`, asks the exact text and
   options through the offered native question tool, relays the human reply with MCP
   `skraft_answer {key, answer, reason?, workspace}`, then calls `skraft_next` in that workspace.
   Without MCP, the standalone terminal route keeps `skraft decide` and its TTY consent.

Lenses run one after the other. The journal is the Copilot workflow's, without the models and
costs the loop cannot know. Synopsis, outputs and codes:
[`skraft next` and `skraft record`](./cli.md).

An architecture design runs through the same loop on every host: the session that follows the
`skraft-design` skill conducts it, with the `skraft_design`, `skraft_next` and `skraft_record`
tools where the host lists them
([Which host gets the agent loop](./mcp-server.md#agent-loop)). A story's delivery too: the
session that follows the `skraft-deliver` skill conducts it, starting with `skraft_deliver`; no
host delivers a story through a workflow of its own yet.

## What each host can do <!-- #capabilities -->

| Capability | Claude Code | Copilot CLI | VS Code + SDK | VS Code, `next` / `record` loop |
| --- | --- | --- | --- | --- |
| A review's lenses in parallel | yes (batch) | yes, bounded by `maxConcurrentSubagents` | yes (Copilot workflow) | no, one after the other |
| Model passed to the agent | yes, the family's first Claude Code model | yes, the list of Copilot models, with fallback | yes (Copilot workflow) | named in `next`'s output; the orchestrator picks it |
| Effort passed | no (the agent file's) | yes (`reasoningEffort`), dropped if Copilot refuses it | yes (Copilot workflow) | no |
| Cost journaled | yes, approximate USD | no | no | no |
| Question put in the host | yes: dialog and pane buttons | native chat tool, model relay | no: `skraft decide` | native chat tool, MCP relay |
| `by` journaled for a pipeline answer | `host` (dialog, button), `decide` (`/skraft decide`) | `decide` | `cli-tty` | `decide` (MCP), `cli-tty` (terminal) |
| Run view | Skraft pane | `skraft-pipeline` canvas (read-only) | terminal | `skraft status`, `WORKFLOW.md` |
| Review a pull request | `/skraft review <number>` | `/skraft review <number>`, or the `skraft-review` workflow | `skraft review --pr` (loop) | `skraft review --pr` (loop) |
| `/skraft` command available | yes (the mod) | yes, measured as `/skraft` in the SDK registry (CLI 1.0.105; menu not read) | wired, not measured under VS Code | wired, not measured under VS Code |
| Engineering run available | yes | yes | wired, tested on a simulated host, not yet run for real (#222) | wired, tested on a simulated host, not yet run for real (#222) |
| Design or delivery run | through the `skraft` MCP server (`skraft_design`, `skraft_deliver`, `skraft_next`) or `skraft next`; `/skraft` refuses to resume one (`run-not-conducted`) | the same; the `skraft-pipeline` workflow refuses to resume one (`run-not-conducted`) | `next` / `record` loop | yes |

## See also <!-- #see-also -->

- [The skraft command line](./cli.md)
- [Tracking folder and journal](./run-journal.md)
- [Choose the agents' models](../how-to/choose-models.md) — models and effort per host
- [Architecture](../explanation/architecture.md)

Terms to know: **host**, **host driver**, **engine**, **slug** — see the
[glossary](./glossary.md).
