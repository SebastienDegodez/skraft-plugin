---
title: "Deliver a story"
description: "Deliver one story on its merged architecture or a light design, answer the run's questions, and merge its pull request."
persona: tech-lead
---

# Deliver a story

Have skraft deliver one story as one pull request: its acceptance tests, then the code that makes
them pass, on the architecture a design run merged for it, or on a light design of its own when
none was.

## Prerequisites

- A repository whose `origin` holds the base branch (`baseBranch` of `skraft-config.json`, else
  `main`), and no tracked change left uncommitted in the working copy.
- A `skraft-config.json` that reads, with the publication consent settled
  ([`/skraft-init`](./publish-pull-request.md#2-give-the-consent)).
- `gh` installed and signed in (`az` on Azure DevOps): the engine reads the issue through it.
- An open issue for the story. To deliver on a design, its design pull request merged
  ([Design the architecture before delivery](./design-the-architecture.md)).

## 1. Start the delivery

Ask your chat to deliver the issue, or call the `skraft-deliver` skill with its number:

```text
/skraft-deliver 42
```

The skill starts the run, then conducts it: it starts each agent the engine lists and brings you
its questions. On every host it calls the `skraft_deliver` tool of the
[skraft MCP server](../reference/mcp-server.md), then `skraft_next` and `skraft_record`; on a host
that lists no such tool it runs the command line itself. Typed in a terminal:

```console
$ skraft deliver --issue 42
```

```text
skraft issue-42: ready — issue-42 is the active delivery run
```

The engine creates the branch `deliver/issue-42` from the base branch as `origin` has it, and
makes the run the active one. The same line resumes the run this working copy left
([`skraft deliver`](../reference/cli.md)).

## 2. Let the run read its architecture

The run reads, on the base branch, what was designed for the story
([The delivery run](../reference/phases.md#delivery-run)):

- **A brief merged for the story.** The run binds it, with each document it cites, as the base
  branch holds them; its agents and lenses read those, never the working copy's.
- **No brief.** A light designer writes one before DISTILL, and an ADR only for a decision that
  deserves one. When it wrote an ADR, assumed something the story leaves open or goes beyond a
  light design, you read it (below); otherwise the run goes on.
- **A brief the delivery cannot rely on.** One not merged yet, one whose cited document is
  missing, changed since the design or an ADR no longer `Accepted`: the run waits for a design.

## 3. Answer its questions

The chat asks each question with the engine's exact text and options, and relays your answer
([Answer a run's question](./answer-a-question.mdx)).

| Question | When | Answers |
| --- | --- | --- |
| `architecture-wait` | the delivery waits for a design; the text says why | `RESUME` once the design is merged: the run reads the base branch again; `CONTINUE`: a light design instead; `STOP` |
| `architecture-refresh` | the issue changed since its brief was designed | `KEEP` the brief; `REDESIGN`: wait for a new design |
| `light-design-review` | the light design wrote an ADR, assumed something or goes beyond a light design | `APPROVED`: its ADRs are ratified (in CI, accepted for the merge of the pull request) and DISTILL relies on it; `REVISE` with your corrections; `DESIGN`: wait for a design run, whose merged brief then replaces the light one: the light brief and its unratified ADRs leave the branch in one commit; `STOP` |
| `scenario-review` | before DELIVER builds the scenarios | `APPROVED`; `REVISE`, with your corrections |
| `blocked`, `environment` | an agent cannot go on, a loop reached its ceiling, or the machine cannot run a step | an instruction, `RETRY` or `STOP` |

To design the story while the run waits, start its design run with the `skraft-design` skill,
merge its pull request, then come back to the delivery's branch and answer `RESUME`.

## 4. Merge the pull request

Once DELIVER and its review pass, the run retires the brief from its branch, then `pr-writer`
writes the summary and the run opens the pull request on the base branch.

Result: a pull request titled `feat: <the summary> (#42)`, which closes the issue when it merges
into the default branch. The brief leaves the base branch with it: the briefs that stay are those
of the stories still to deliver. [Review it](./review-a-pull-request.md) as any pull request, then merge it.

## Troubleshooting

| Message | Action |
|---|---|
| `refused (config-invalid)` at the start | Write `skraft-config.json` with `/skraft-init`, then start again. |
| `refused (architecture-repository-unavailable)` | Commit or set aside the tracked changes, check that `origin` gives the base branch, and check out `deliver/<run>` when it already exists. |
| `refused (issue-not-a-story)` | The number names an epic or a feature: deliver each of its stories, or design the epic first. |
| `refused (forge-unreachable)` or `(forge-unreadable)` | Sign `gh` (or `az`) in; the reason names what could not be read. |
| The light designer is sent back about its brief | Nothing to do: the engine tells it what the brief owes, with the failure code `light-brief`. |

## Next steps <!-- #next-steps -->

- [Phases — the delivery run](../reference/phases.md#delivery-run)
- [Design the architecture before delivery](./design-the-architecture.md)
- [Answer a run's question](./answer-a-question.mdx)
