---
title: "Design the architecture before delivery"
description: "Start the design run of a story or of an epic's open stories, answer its questions, share a draft, and merge its architecture pull request."
persona: tech-lead
---

# Design the architecture before delivery

Have skraft research, design and review the architecture of one story, or of the open stories of
an epic, and publish it as one pull request of documents, before any code is written.

A design run writes documents only: the research, the context map, the tactical design and event
model of each bounded context, the ADRs, and one brief per story. It delivers no story and runs
no project command.

## Prerequisites

- A repository whose `origin` holds the base branch (`baseBranch` of `skraft-config.json`, else
  `main`), and no tracked change left uncommitted in the working copy.
- The publication consent settled
  ([`/skraft-init`](./publish-pull-request.md#2-give-the-consent)). A design needs no
  `skraft-config.json`: without one, `/skraft-init` asks only that consent and keeps it in your own
  `skraft-config.local.json`, which Git ignores, and the run designs for the projects it finds in
  the working copy.
- `gh` installed and signed in (`az` on Azure DevOps): the engine reads the issue through it.
- An open issue for the story, or an epic with open stories under it: on GitHub its sub-issues,
  on Azure DevOps its child work items of a story type.
- `skraft` is the command that [`npm i -g @skraft/cli`](./install-on-a-host.mdx#skraft-command) sets up; the long line `node "<plugin folder>/engine/drivers/cli/skraft.mjs"` works without it.

## 1. Start the design

Ask your chat for the design of the issue, or call the `skraft-design` skill with its number:

```text
/skraft-design 42
```

The skill starts the run, then conducts it: it starts each agent the engine lists and brings you
its questions. Give it one number; for an epic, say that it is one.

| Host | How the skill starts the run |
| --- | --- |
| VS Code | it hands the number to the **Skraft - Orchestrator** agent, which calls the `skraft_design` tool of the [skraft MCP server](../reference/mcp-server.md), then `skraft_next` |
| Claude Code, Copilot CLI | it calls the same tools itself: `skraft_design`, then `skraft_next` and `skraft_record` |
| a host that lists no `skraft_design` tool | it runs the command line itself: `design`, then `next` and `record` |

The start, typed in a terminal, prints one line:

```console
$ skraft design --issue 42
```

```text
skraft issue-42: ready — issue-42 is the active design run
```

`--epic 40` starts `epic-40` on the open stories under the epic; closed ones are left out. The
engine creates the branch `design/issue-42` from the base branch as `origin` has it, and makes the
run the active one. A start that is not ready prints its code and reason
([`skraft design`](../reference/cli.md)); the same line resumes the run this working copy left.
The `/skraft` command of the Claude Code mod and the Copilot workflow conduct no design run: they
refuse to resume one (`run-not-conducted`); go on with `skraft next` or the `skraft_next` tool.

## 2. Let the run design

The run follows its own workflow ([The design run](../reference/phases.md#design-run)):

1. **Research.** `solution-researcher` writes the research; the engine keeps it in one comment
   of the issue, where the next design of that issue reads it.
2. **Design.** `solution-architect` designs the stories of the pass, twenty at most: the shared
   documents of each bounded context, the ADRs, and one brief per story under
   `docs/architecture/runs/<run>/`.
3. **Review.** The lenses `consistency`, `architecture-compliance` and `fitness` read the design,
   a refuter challenges their findings, and a finding to fix sends the architect back.
4. **Ratification.** You accept or reject the `Proposed` ADRs.
5. An epic of more than twenty stories goes through steps 2 to 4 again for the next twenty.

## 3. Answer its questions

The chat asks each question with the engine's exact text and options, and relays your answer
([Answer a run's question](./answer-a-question.mdx)).

| Question | When | Answers |
| --- | --- | --- |
| `contracts-location` | several components, and `AGENTS.md` does not say where their contracts live; asked once per project, before any agent | `BESIDE`: in `docs/contracts/`, beside the architecture; a folder, such as `../shop-contracts` for a repository of the contracts; `STOP` |
| `architecture-blocked` | the architect lists stories it cannot design before a person decides something; the text names each story with the architect's reason | `CONTINUE`: the run goes on without them, and a later run designs them once refined; `REFRESH`; `STOP` |
| `architecture-questions` | in CI only: the architect designed with an option it assumed and lists the choice for a person | one answer per question (`Q1: B`, or your own words); the design runs again once with them; `STOP` |
| `adr-ratification` | the review approved a design that holds `Proposed` ADRs; in CI (`--mode ci`), only when one of them is not the run's own | `RATIFIED`; `REJECTED`, with a reason the architect gets |
| `architecture-concurrent` | another `design/*` branch of `origin` changes a bounded context this design changes | `CONTINUE`: the design is published beside them; `STOP`: design again once they are merged |
| `blocked` | an agent cannot go on, or a loop reached its ceiling | an instruction, `REFRESH` or `STOP` |

`REFRESH` is for a design that waits on something the base branch now holds: a component, a
configuration, a document merged since the run started. The run merges the base branch into its
own and designs again from its first step ([`REFRESH` in a design run](../reference/phases.md#refresh)).

## 4. Share a draft while a question waits

While the run waits on `architecture-blocked`, the people who must decide can read what is
designed so far on the code host. Ask the chat for a draft, or type:

```console
$ skraft draft
```

It pushes the branch and opens a draft pull request, or brings it up to date. It answers nothing:
the question still waits ([`skraft draft`](../reference/cli.md#skraft-draft---json)).

## 5. Merge the pull request

Once every story is designed or left out, `pr-writer` writes the summary and the run pushes its
branch and opens its pull request on the base branch.

Result: a pull request titled `docs: <the summary pr-writer wrote>`, whose description starts with
`Refs #<issue>`. It never closes the issue: the story is still to deliver. The description lists
under "Decisions applied" the stories the run left out, and any shared document past 15 KB, to
split.

Review it as any pull request, then merge it. A story's run started afterwards leaves from a
base branch that holds these documents, and its RESEARCH and DESIGN phases read `docs/` first.

## Troubleshooting

| Message | Action |
|---|---|
| `refused (config-invalid)` at the start | Fix the file the reason names (`skraft-config.json`, `skraft-config.local.json` or `~/.skraft/config.json`), then start again. |
| `refused (architecture-repository-unavailable)` | Commit or set aside the tracked changes, check that `origin` gives the base branch, and check out the run's branch `design/<run>` when it already exists. |
| `refused (forge-unreachable)` or `(forge-unreadable)` | Sign `gh` (or `az`) in; the reason names what could not be read. |
| `refused (no-open-story)` | Every story under the epic is closed, or it has none: open or add one. |
| `refused (configuration-incomplete)` at the first `skraft next` | Settle the publication consent with `/skraft-init`, then go on. Without `skraft-config.json`, it keeps the consent in `skraft-config.local.json` and writes nothing else. |
| The architect is sent back about a brief | Nothing to do: the engine tells it what the brief owes (its header, the story it designs, what it cites) and it writes it again. |

Every code of the start: [`skraft design`](../reference/cli.md).

## Next steps <!-- #next-steps -->

- [Phases — the design run](../reference/phases.md#design-run)
- [Tracking folder and journal](../reference/run-journal.md) — the `architecture.*` events.
- [Publish a run's pull request](./publish-pull-request.md)
- [Answer a run's question](./answer-a-question.mdx)
