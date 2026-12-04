---
title: "The skraft MCP server"
description: "The plugin's MCP server: how a host starts it, its tools and prompts, which a host is offered, the folder a tool works in and the refusals."
persona: software-engineer
---

# The skraft MCP server

The skraft plugin ships an MCP server that offers the [skraft commands](./cli.md) to an agent host as tools: each tool runs the command line it stands for, in the same process, and answers what that command prints.

Why the engine decides and a driver only executes: [Architecture](../explanation/architecture.md).

:::caution[Not verified on V2]
Only GitHub Copilot CLI has been measured loading this server (1.0.105, then 1.0.111): it reads
`mcp.json`, starts the server once, is offered neither `skraft_start` nor `skraft_review`, and is
listed the three tools of an architecture design. Claude Code 2.1.332 has been measured naming
itself `claude-code` at the handshake. Under VS Code and Claude Code, the manifest, the name VS
Code gives at the handshake and the names under which any host shows the tools and prompts are
read in specifications and sources, not observed. No session of Claude Code or of Copilot CLI
has been observed conducting an architecture design through these tools.
:::

## How a host starts it <!-- #start -->

The host starts the server when it loads the plugin; a person never types it. The line it runs
is `node "<plugin folder>/engine/drivers/cli/skraft.mjs" mcp`.

| Host | Manifest | Plugin folder in the line |
| --- | --- | --- |
| GitHub Copilot CLI, VS Code | `mcp.json` at the plugin root (Agent Plugins 1.0.0) | `${PLUGIN_ROOT}` |
| Claude Code | `mcpServers` of `.claude-plugin/plugin.json` | `${CLAUDE_PLUGIN_ROOT}` |

The server speaks JSON-RPC 2.0 over stdin and stdout, one message per line, protocol versions
`2025-11-25`, `2025-06-18`, `2025-03-26` and `2024-11-05`. It writes nothing but the protocol on
stdout; its log goes to stderr. It stops when the host closes stdin, once the calls still running
end.

## Tools <!-- #tools -->

Every tool also takes `workspace` ([the folder a tool works in](#workspace)). Its answer is the
command's stdout, then its log; it is an error only when the command failed without printing an
answer, so a failing doctor still answers its JSON.

| Tool | Arguments | Command line | Offered to |
| --- | --- | --- | --- |
| `skraft_doctor` | — | `doctor --json` | every host |
| `skraft_init` | `add?` (folders) | `init [--add <folder>]...` | every host |
| `skraft_start` | `slug`, `issue?`, `title?`, `base?`, `fromArtifacts?` | `init <slug> [--issue <n>] [--title <t>] [--base <ref>] [--from-artifacts]` | VS Code |
| `skraft_design` | `issue` or `epic`, exactly one; `mode` | [`design (--issue <n> \| --epic <n>) [--mode <m>] --json`](./cli.md) | every host |
| `skraft_deliver` | `issue`; `mode` | [`deliver --issue <n> [--mode <m>] --json`](./cli.md) | every host |
| `skraft_next` | — | `next --json` | every host; outside VS Code, an architecture design or a story's delivery only |
| `skraft_record` | — | `record --json` | every host; outside VS Code, an architecture design or a story's delivery only |
| `skraft_draft` | — | [`draft --json`](./cli.md#skraft-draft---json) | every host |
| `skraft_status` | — | `status --json` | every host |
| `skraft_report` | — | `report --json` | every host |
| `skraft_journal` | `last?` | `journal show [--last <n>] --json` | every host |
| `skraft_precheck` | — | `precheck --json` | every host |
| `skraft_repl` | `code` | the REPL of the open attempt, [`skraft_repl`](./repl.md); no command line: the use case answers, outside the queue | every host; the agents that name it |
| `skraft_repl_reset` | — | ends the kernel of the open attempt and its runs, even mid-cell ([`skraft_repl_reset`](./repl.md#cell)); no command line: the use case answers, outside the queue, never refused as busy; marked destructive | every host; the agents that name it |
| `skraft_review` | `pr`, `record?` | `review --pr <n> [--record] --json` | VS Code |
| `skraft_workflow_check` | `design?` | `workflow check [design] --json` | every host |
| `skraft_workflow_diff` | `design?` | `workflow diff [design] --json` | every host |
| `skraft_workflow_eject` | `review?` or `design?`, never both | `workflow eject [review \| design]` | every host |
| `skraft_migrate` | — | `migrate --dry-run --json` | every host |

`skraft_status`, `skraft_report`, `skraft_journal`, `skraft_workflow_check`,
`skraft_workflow_diff` and `skraft_migrate` are marked read-only. Calls run one after the other,
except `skraft_repl` and `skraft_repl_reset`, which wait in no queue. When the host sends a `progressToken`, each line of the command's log reaches it as a
`notifications/progress` while the call runs.

`skraft_design` and `skraft_deliver` answer the outcome of the start (`status`, `slug`, `code`,
`reason`), as the command prints it; `skraft_next` then runs the design or the delivery.

A step of `skraft_start`, `skraft_next`, `skraft_record` or `skraft_review` names in `then` the
tool to call next, with the same `workspace`, for example
`call the skraft_record tool with {}`.

## Which host gets the agent loop <!-- #agent-loop -->

`skraft_start`, `skraft_review` and the `run` and `review` prompts start a story's pipeline or a
review through the agent loop. The server offers them only to a host that names itself
`Visual Studio Code` or `Visual Studio Code - Insiders` at the handshake (`clientInfo.name`).

`skraft_design`, `skraft_deliver`, `skraft_next` and `skraft_record` are offered to every host:
no host runs an architecture design or a story's delivery by itself. Outside VS Code they
conduct a design or a delivery run alone, and their descriptions keep them for the session that
follows the `skraft-design` skill (`skraft_design`), the `skraft-deliver` skill
(`skraft_deliver`), or either (`skraft_next`, `skraft_record`).

| Host at the handshake | `skraft_start`, `skraft_review`, `run`, `review` | How a story's pipeline runs | How an architecture design or a story's delivery runs |
| --- | --- | --- | --- |
| `Visual Studio Code`, `Visual Studio Code - Insiders` | offered | the Skraft - Orchestrator agent calls `skraft_start`, then `skraft_next` and `skraft_record` | the Skraft - Orchestrator agent calls `skraft_design` or `skraft_deliver`, then `skraft_next` and `skraft_record` |
| GitHub Copilot CLI | not offered | the `skraft-pipeline` and `skraft-review` workflows | the session that follows the `skraft-design` or the `skraft-deliver` skill calls `skraft_design` or `skraft_deliver`, then `skraft_next` and `skraft_record` |
| `claude-code` (Claude Code) | not offered | `/skraft` and the `run_pipeline` tool of the mod | the same |
| any other name, or none | not offered | the agent loop through `node "<plugin folder>/engine/drivers/cli/skraft.mjs"` | the same |

A tool or prompt not offered is refused as unknown (`-32602`), and nothing runs. The
instructions the server gives the host at the handshake say the same.

Outside VS Code, `skraft_next` and `skraft_record` refuse the active pipeline of a story before
they read or run anything of it:

| Refusal | Reason |
| --- | --- |
| `run-not-conducted` | `<slug> is a pipeline run: the agent loop conducts only a design or a delivery run on this host; nothing ran` |

Each agent `skraft_next` hands over carries the model of its family for the host that conducts
the loop: Claude Code's for `claude-code`, Copilot's for every other name, none when the
configuration gives none. An agent of the working copy is read where that host reads its agents:
`.claude/agents/` for Claude Code, `.github/agents/` for every other.

## The folder a tool works in <!-- #workspace -->

1. The `file:` roots the host lists (`roots/list`), when it declared the `roots` capability. The
   server waits 10 seconds for the list.
2. Otherwise, the folder the host started the server in, unless it lies inside the plugin.
3. With several folders, `workspace` names one, by its path or its folder name.
4. With none (no root, and the server started inside the plugin, as the Copilot runtime does),
   `workspace` is the absolute path of the root of a git working copy outside the plugin.

| Refusal | Case |
| --- | --- |
| `no-workspace` | no root, the server started inside the plugin, and no `workspace` |
| `relative-workspace` | no folder offered, and `workspace` is no absolute path |
| `plugin-workspace` | no folder offered, and `workspace` lies inside the plugin |
| `no-working-copy` | no folder offered, and `workspace` is no root of a git working copy |
| `several-workspaces` | several roots and no `workspace` |
| `unknown-workspace` | `workspace` names no folder the host shares |
| `closed` | the host closed the connection before the call ran |

Each refusal is a tool error whose text starts with its code; nothing runs.

## Arguments <!-- #arguments -->

Each tool declares a closed input schema. A text argument is non-empty and never starts with
`-`; a number is a positive whole number; `add` is a list of such texts. An argument the tool
does not take, of the wrong kind or missing is refused before anything runs, and the refusal
names the argument, never the value written. `skraft_design` is refused the same way unless the
call gives exactly one of `issue` and `epic`; `skraft_deliver` unless it gives `issue`.

## Prompts <!-- #prompts -->

| Prompt | Arguments | What it asks the model | Offered to |
| --- | --- | --- | --- |
| `init` | — | `skraft_doctor`, then the `skraft-init` skill | every host |
| `run` | `slug` (kebab-case), `issue?` | `skraft_start`, then `skraft_next`, and the loop rules | VS Code |
| `status` | — | `skraft_status` and `skraft_report`, summed up | every host |
| `review` | `pr` | `skraft_review`, and the loop rules | VS Code |

A malformed or missing argument is refused (`-32602`).

## What stays in a terminal <!-- #terminal -->

`skraft decide`, `skraft publish`, `skraft review --publish`, `skraft journal adopt` and
`skraft migrate` without `--dry-run` take a person's yes: they are not tools. `skraft_draft` is
one because its yes is written beforehand, `publish.pullRequest: true` in `skraft-config.json`,
and it answers no question. A command that asks
for a confirmation gets none through the server, so no tool records a human decision.

## See also <!-- #see-also -->

- [The skraft command line](./cli.md)
- [Setup and maintenance](./cli-maintenance.md)
- [Hosts](./hosts.md)
