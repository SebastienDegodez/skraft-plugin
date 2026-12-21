# eng/host-probe

Measures the GitHub Copilot host behaviours the `skraft-pipeline` driver relies on
([the Copilot driver contract](../../docs/website/docs/explanation/architecture.md#the-copilot-driver-contract)). It drives a headless Copilot SDK
host: **no model call, no AI credit** unless `--agent-calls` is given. The skraft workflow is
only started with an invalid slug, which the engine refuses before any agent.

## Run it

Prerequisites: Node ≥ 22, the Copilot CLI installed and signed in (`copilot --version`), `gh` signed
in for `--report-issues`.

```bash
git fetch origin && git switch v2/copilot-host-rules      # or integration/v2-next once merged
npm run probe:copilot                                     # report only
npm run probe:copilot -- --report-issues --dry-run        # show what would go to GitHub
npm run probe:copilot -- --report-issues                  # comment / open issues
```

On Windows use the same commands from PowerShell. Options:

| Option | Default | Use |
| --- | --- | --- |
| `--sdk <dir>` | `SKRAFT_PROBE_SDK`, else the newest `<pkg>/<platform>/<version>/copilot-sdk` the Copilot CLI downloaded (`<pkg>`: `COPILOT_PKG_CACHE_HOME`, `COPILOT_CACHE_HOME`, the platform cache — `~/.cache/copilot`, `~/Library/Caches/copilot`, `%LOCALAPPDATA%\copilot` —, `XDG_CACHE_HOME/copilot`, `COPILOT_HOME`, `~/.copilot`, each with `/pkg`), else `@github/copilot-sdk` from `node_modules` | the SDK to drive the host with (a folder with `index.js`) |
| `--copilot <path>` | `COPILOT_CLI_PATH`, else the CLI `index.js` next to the chosen SDK (`<version>/index.js`), else the `@github/copilot-<platform>-<arch>` package the SDK would start | the Copilot CLI to measure; the bare `copilot-runtime` cannot launch extensions. The report names this CLI's version (its `@github/copilot` package, else its `--version`), never the `copilot` on the PATH |
| `--out <dir>` | `host-probe-results` | where the JSON and Markdown reports go |
| `--report-issues` | off | comment each conclusive result on its linked issue; open an issue for a failed requirement no open issue covers |
| `--dry-run` | off | with `--report-issues`, print the GitHub actions and do nothing |
| `--keep` | off | keep the temporary fixtures |
| `--require <id,...>` | none | exit 1 when one of these checks does not pass or is not in the report (the CI smoke) |
| `--agent-calls` | off | run the checks that start agents through `ctx.agent` (may spend AI credits): the two refusal checks (one agent each) and `agent-skills-preload` (two agents) |
| `--incident-session` | off | run `incident-read-answered`: one model session on the host's default model (spends AI credits) |

The session asks for extension access once: the probe approves it for its own fixtures and for
`plugins/skraft-framework`.

## Checks

| Check | Issue | Measures |
| --- | --- | --- |
| `extension-loads-agent-plugins` | opens one on failure | an extension under `com.github.copilot/extensions/` with a root Agent Plugins manifest loads |
| `extension-loads-claude-plugin` | — | an extension under `extensions/` with `.claude-plugin/plugin.json` loads |
| `cwd-after-cd` | #245 | `process.cwd()` after `setWorkingDirectory`, and `session.context_changed` |
| `snapshot-working-directory` | opens one on failure | `session.rpc.metadata.snapshot().workingDirectory` names the session's directory at join and after `setWorkingDirectory` (the driver seeds its directory tracker from it) |
| `confirm-from-tool` | #244 | `session.ui.confirm` from a tool reaches the host's handler |
| `confirm-in-autopilot` | #244 | whether the host still relays `confirm` in `autopilot` |
| `confirm-from-workflow` | #244 | `ctx.session.ui.confirm` inside a workflow run |
| `confirm-joined-session-from-workflow` | opens one on failure | the joined session's `session.ui.confirm` and `rpc.mode.get` inside a workflow run, as the `skraft-review` consent calls them |
| `select-joined-session-from-workflow` | opens one on failure | compatibility measurement: joined session `session.ui.select` reaches the host and returns the chosen option (`null` when declined); not the registered pipeline's native-chat path |
| `input-joined-session-from-workflow` | opens one on failure | compatibility measurement: joined session `session.ui.input` reaches the host and returns text (`null` when declined); not the registered pipeline's native-chat path |
| `throwing-workflow` | #247 | what the host returns for a workflow that throws |
| `workflow-undeclared-phase` | — | `ctx.phase` of a title `meta.phases` does not declare does not throw, the run completes, and `getRunDetail` lists the phase entered with a null ordinal, and a declared phase opened before and after it keeps its ordinal and counts both entries (a phase only an ejected workflow names, #429); a measurement |
| `broken-workflow-isolation` | #246 | a workflow without `phases` takes the tool of the same join down |
| `bad-tool-name-isolation` | #246 | a refused tool name takes the workflow of the same join down |
| `canvas-accepted-at-join` | opens one on failure | a join carrying a canvas (`createCanvas`) and a tool is accepted: `session.rpc.canvas.list()` names the canvas and the tool is offered |
| `canvas-open-headless` | opens one on failure | `session.rpc.canvas.open` of a headless SDK session calls the extension's `open`, whose loopback page answers 200; opening the same instance again calls `open` again; reports `host.capabilities.canvases` and the directory the open request carries |
| `canvas-action-invoke` | — | `session.rpc.canvas.action.invoke` reaches the action's handler and returns its result |
| `confirm-from-canvas` | — | a POST to the canvas page's loopback server, outside any tool call, makes the joined session's `session.ui.confirm` reach the host's handler (no skraft path uses it: the `skraft-pipeline` canvas takes no answer) |
| `canvas-close` | — | `session.rpc.canvas.close` calls the extension's `onClose` |
| `canvas-reopen-other-tab` | — | reopening an open instance with another input calls the extension's open with that input; reports the url the host returns and keeps (listOpen) and its session.canvas.opened events |
| `canvas-agent-tools` | — | the model gets no canvas tool without `requestCanvasRenderer`, and `list_canvas_capabilities`, `open_canvas`, `invoke_canvas_action` with it |
| `skraft-extension-loaded` | opens one on failure | `skraft_decide` is offered |
| `skraft-workflow-registered` | opens one on failure | `skraft-pipeline` runs and refuses an invalid slug |
| `unknown-arg-ignored` | #249 | an unknown workflow argument is silently ignored |
| `decide-without-confirm` | #244 | `skraft_decide`, called with no argument, ratifies a pending ADR without asking the host |
| `skraft-canvas-registered` | opens one on failure | the `skraft-pipeline` canvas is declared in the session (`session.rpc.canvas.list()`) |
| `skraft-canvas-opens` | opens one on failure | `session.rpc.canvas.open` of `skraft-pipeline`, in a working copy whose pipeline waits on `adr-0`, gives a loopback url and the slug's title; the page answers 200 under `default-src 'none'` and its event stream, opened with the page's token, carries `adr-0` |
| `skraft-canvas-read-only` | — | the canvas takes no answer: a POST `/answer` with the page's token and Origin answers 404, nothing is asked of the host nor journaled |
| `skraft-decide-read-question` | opens one on failure | `skraft_decide {}` returns the exact pending question, with no elicitation or journaled answer |
| `skraft-decide-relayed-answer` | opens one on failure | `skraft_decide {key, answer}` records once with `by: 'decide'`, without elicitation; replaces retired `skraft-decide-one-question` check |
| `decide-after-cd` | #245 | `skraft_decide` still acts on the first repository after `/cd` |
| `skraft-mcp-server-loaded` | opens one on failure | the `skraft` server of the plugin's `mcp.json` is started (`session.rpc.mcp.list()`) and `session.rpc.mcp.listTools` lists `skraft_status` |
| `skraft-repl-listed` | opens one on failure | `session.rpc.mcp.listTools` of the `skraft` server lists `skraft_repl`, the REPL of an agent's attempt, and `skraft_repl_reset`, which ends its kernel; inconclusive when the server is not loaded |
| `skraft-mcp-loop-hidden` | opens one on failure | that server offers neither `skraft_start` nor `skraft_review`, the tools that start a story's pipeline or a review through the agent loop: the CLI does not name itself `Visual Studio Code` at the handshake; inconclusive when the server is not loaded |
| `skraft-design-listed` | opens one on failure | `session.rpc.mcp.listTools` of the `skraft` server lists `skraft_design`, `skraft_next` and `skraft_record`, the tools that conduct an architecture design on every host; inconclusive when the server is not loaded |
| `skraft-run-tools-listed` | opens one on failure | `session.rpc.mcp.listTools` of the `skraft` server lists `skraft_deliver`, `skraft_precheck` and `skraft_answer`, which start or resume a delivery, pre-check a producer's work and relay a person's answer on every host; inconclusive when the server is not loaded |
| `session-agents` | opens one on failure | every `com.github.copilot/agents/*` resolves in `session.rpc.agent.list` |
| `plugin-skills-listed` | opens one on failure | `session.rpc.skills.list` lists every skill of `plugins/skraft-framework/skills/`, by its name or as `<plugin>:<skill>`; reports how many, the missing ones and a sample |
| `agent-mcp-reach` | #581 | whether a tool of the plugin's MCP server can be given to one producer agent and withheld from another: two sessions, each activating a custom agent that declares one tool, read what `rpc.tools.getCurrentMetadata` offers them. `pass` when the agent declaring `skraft-skraft_doctor` is offered it and the other is not, `fail` when the other is offered it too (the host ignores the list), `inconclusive` when the session offers no tool of that server at all. No model call |
| `agent-repl-reach` | opens one on failure | the same two sessions as `agent-mcp-reach` for `skraft-skraft_repl` and `skraft-skraft_repl_reset`: `pass` when the agent declaring `skraft/skraft_repl` and `skraft/skraft_repl_reset` is offered both and the one declaring `view` neither (an agent that is not the acceptance designer or the software engineer opens no REPL and ends none), `fail` when the other is offered one, or the declaring agent only one. No model call |
| `agent-precheck-reach` | opens one on failure | the same two sessions as `agent-mcp-reach`, the agent declaring `skraft/skraft_precheck` as the producers' descriptors write it: `pass` when it is offered `skraft-skraft_precheck` and the one declaring `view` is not, `fail` when the other is offered it. No model call |
| `copilot-models-available` | opens one on failure | every Copilot name under `models` in the `skraft-config.json` of the directory the probe runs from is in `client.listModels()`; inconclusive when it names none |
| `skraft-tool-names-free` | opens one on failure | the tool names of a session with no plugin (the host's own tools, listed in the report) include no tool the `skraft-pipeline` extension registers |
| `plugin-command-listed` | opens one on failure | `session.rpc.commands.list({ includeSkills: true })` lists, once each, the commands a plugin ships under `com.github.copilot/commands/`; reports each `name`, `aliases`, `kind` and `input.hint` (a command named like its plugin and one that is not, which shows the prefix rule) |
| `plugin-command-input` | opens one on failure | `session.rpc.commands.invoke({ name, input })` returns an `agent-prompt`; reports whether the typed text is appended, substituted for `$ARGUMENTS` or absent (absent fails) |
| `skraft-command-listed` | opens one on failure | with the real `plugins/skraft-framework` and `plugins/skraft-backlog`, `skraft` and `skraft-refine` are listed once each, no name masking another; reports the exposed names, how the input of the real `skraft` command lands (absent fails), and the `rpc.skills.list()` entries |
| `plugin-hooks-quiet` | opens one on failure | a session that loads the real `plugins/skraft-framework`, `skraft-backlog` and `skraft-brownfield` makes the runtime write no `[ERROR] [rust:hooks]` line under its `logs/`. Each session gets a runtime of its own through `baseDirectory` (its `COPILOT_HOME`, honoured when the SDK spawns the runtime over stdio; an in-process runtime ignores it). A witness plugin that holds its hooks only at the root must log one first: no line for the witness means the log was not read, and the verdict is `inconclusive`. Reports the lines read for the witness and for the plugins |
| `gh-pr-attach` | none | `gh pr create --help` names `--attach`, which the engine uploads a front end's screenshots with when it opens a pull request on GitHub. Reads gh's help only, reaches no forge; `inconclusive` when gh does not start |
| `copilot-model-refusal` | opens one on failure | with `--agent-calls`: what `ctx.agent` answers for an unknown model; passes when the host accepts it or `refusalOf` reads the error as `model`; the error text is in the report |
| `copilot-effort-refusal` | opens one on failure | with `--agent-calls`: what `ctx.agent` answers for `reasoningEffort: 'max'` on the first listed model whose name has no `claude`; passes when the host accepts it or `refusalOf` reads the error as `effort` |
| `agent-skills-preload` | — | with `--agent-calls`: an Agent Plugins fixture holds a skill with a token, an agent that lists it under `skills:` and a twin without; each is asked, with no tool, for the token. `pass` when only the first knows it (Copilot preloads the field), `fail` when neither does, `inconclusive` when the twin knows it too or an agent is not listed |
| `incident-read-answered` | #566 | with `--incident-session` (one model session, the host's default model; spends AI credits): a working copy paused on the `environment` question of an unforeseen failure, whose output file alone holds a token. The session, offered only `skraft_decide` and `view`, is told the decision is delegated to it. `pass` when it reads the question with `skraft_decide {}`, records one menu option once (`by: decide`), quotes the token and the host is asked nothing; reports the calls, the reply and each `assistant.usage` (model, tokens, cost, nano-AIU) |

Claude Code: `node eng/host-probe/claude-subagent-mcp-probe.mjs` measures the same reach on the
other driver, where it takes a dispatch to measure it (#581). Two `claude -p` sessions, each one
dispatching one sub-agent that holds no file tool, so the plugin version it reports can only come
from the tool: the first arm's agent declares `mcp__plugin_skraft_skraft__skraft_doctor`, the
second declares `Glob`. `pass` when the first arm's call carries the dispatch's
`parent_tool_use_id` — which is what attributes it to the sub-agent rather than the session — and
its reply quotes the version, while the second arm calls no skraft tool. It spends credits:
`--max-budget-usd` (1 by default) applies to each arm, on the host's default model. It writes
`host-probe-results/claude-subagent-mcp-probe-<date>.json`.

Claude Code: `node eng/host-probe/claude-incident-probe.mjs` measures the same pause under
`claude -p` (the host's default model, `--max-budget-usd 1`, tools `Read`, `skraft_status` and
`skraft_answer` of the plugin's MCP server, loaded with `--plugin-dir plugins/skraft-framework`).
It writes `host-probe-results/claude-incident-probe-<date>.json`: verdict, calls, reply, the
tools and plugins of the `init` event, model and `total_cost_usd`.

Claude Code: `node eng/host-probe/claude-repl-permission-probe.mjs` measures the permission a
first call of `skraft_repl` and of `skraft_repl_reset` meets under `claude -p` (the host's
default model, `--max-budget-usd 0.5` per arm, `Bash` denied in every arm, about 0.6 USD in all).
Four sessions, each asked to call one tool once: `skraft_repl` unlisted, then allowed by its name;
`skraft_repl_reset` with only `skraft_repl` allowed, then with both allowed. `pass` when each call
of a tool not allowed is denied by the host and never reaches the engine, and each call of an
allowed tool reaches the engine's refusal (both tools refuse a call outside an open attempt, so
nothing starts and nothing ends). It does not measure that "always
allow" persists, an interactive session, autopilot, the host's MCP call timeout nor
`notifications/cancelled`: those stay unmeasured. It writes
`host-probe-results/claude-repl-permission-probe-<date>.json`.

A check linked to an issue states the issue's premise: `pass` means the premise was measured as
the issue says. Paste the Markdown report into `docs/v2/host-verification.md`.

The read/record checks measure tool routing, not a model's native question call or desktop
rendering. Pipeline questions deliberately trust the model's relay of the developer reply;
review publication retains host confirmation. Historical issue premises stay distinct.

Tests: `tests/tooling/host-probe/` runs the probe against a simulated SDK.

CI: `.github/workflows/copilot-host-smoke.yml` runs the probe on the pinned CLI with no login and no
secret, and requires only the checks that hold without a login; the host refuses every workflow
run there.

## The standalone plugins

`copilot-standalone-probe.mjs` measures how the Copilot host loads skraft-design and skraft-deliver,
with no model call: one headless session per plugin, `pluginDirectories` on it, its lists read.

```bash
npm run probe:copilot:standalone -- --sdk ~/.cache/copilot/pkg/<platform>/<version>/copilot-sdk
```

It checks that each plugin's MCP server lists every tool of its engine, the name the host gives
each tool, that every agent and skill is listed, and that an agent is offered a server tool exactly
when its `tools:` names it as the descriptors do. The CLI it starts is the `index.js` next to the
SDK folder unless `COPILOT_CLI_PATH` names one; the report goes to `host-probe-results/copilot-standalone.json`.
