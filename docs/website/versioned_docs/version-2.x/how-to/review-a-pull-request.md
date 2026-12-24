---
title: "Review a pull request with skraft"
description: "Put any pull request through skraft's DELIVER review with no run, read the verdict, keep it in a comment, review again after a push."
persona: reviewer
---

# Review a pull request with skraft

Get, on any pull request, written by a person or opened by a skraft run, the verdict of its DELIVER review (lenses,
refutation, computed verdict), and keep it in a comment if needed.

## Prerequisites

- The `skraft` plugin installed; `skraft` is the command that [`npm i -g @skraft/cli`](./install-on-a-host.mdx#skraft-command) sets up; the long line `node "<plugin folder>/engine/drivers/cli/skraft.mjs"` works without it.
- On GitHub: `gh` installed and signed in to the repository's host (`gh auth status`). On Azure Repos: `az` with its `azure-devops` extension, signed in to the organization (Azure DevOps Services only). The review never goes through an MCP server.
- A clone of the repository, at whose root you run everything.

## 1. Check out the pull request

```console
$ gh pr checkout 42
$ git fetch origin main
$ git status
```

On Azure Repos, check it out with `az repos pr checkout --id 42` instead of `gh pr checkout 42`.

The working copy must be on the pull request's head commit, Git must know its base commit
(`main` here), and nothing may stay uncommitted outside `.copilot-tracking/`.

The review workflow, `skraft-config.json` and the project rules (`AGENTS.md`, `CLAUDE.md`,
`CONTRIBUTING.md`, `.github/copilot-instructions.md`, the indexed ADRs) are read **at the base
commit**: a rule the pull request changes does not count.

## 2. Start the review

| Host | Command |
|---|---|
| Claude Code | `/skraft review 42`: the review runs in the background, the **Skraft** pane follows it |
| Copilot CLI | `/skraft review 42`, or ask to run the `skraft-review` workflow with `pr` set to `42` |
| VS Code, terminal | `skraft review --pr 42`, then the loop below |

**On the command line**, the review hands its lenses to the conducting agent, then waits:

```console
$ skraft review --pr 42
pr-42: review of pull request #42 (test-integrity, architecture-boundaries, cold-reader, mock-fidelity, contract-fidelity) — reviewer · economy · model chosen by the host
skraft review #42: dispatch — start these 3 agents, one after the other, save each final reply as it is to its reply file, then record
agent 1: test-integrity-lens on the session's model
  prompt: Your brief is the file ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-1.brief.md. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-1.<token>.reply.md
agent 2: architecture-boundaries-lens on the session's model
  prompt: Your brief is the file ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-2.brief.md. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-2.<token>.reply.md
agent 3: cold-reader-lens on the session's model
  prompt: Your brief is the file ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-3.brief.md. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-3.<token>.reply.md
then: node "<plugin folder>/engine/drivers/cli/skraft.mjs" review --pr 42 --record
```

Have each agent started with its `prompt` (by your chat's agent, or by hand), save its final
reply as it is to the `reply` file, then run the `then:` command. Repeat while the output says
`dispatch`: the refuter is handed over the same way.

## 3. Read the verdict

Here the pull request turned `Assert.Equal(90m, total)` into `Assert.NotNull(total)`: the
`test-integrity` lens flags it, the refuter confirms it. Progress lines start with `pr-42:`.

```console
$ skraft review --pr 42 --record
pr-42: review of pull request #42 (test-integrity, architecture-boundaries, cold-reader, mock-fidelity, contract-fidelity) — reviewer · economy · model chosen by the host
pr-42: verdict refutes test-integrity F1 — standard · model chosen by the host
pr-42: NEEDS_REWORK: 1 reason to address
skraft review #42: NEEDS_REWORK, pass 1 — NEEDS_REWORK: 1 reason to address
  to address: test-integrity F1 G9 blocker at tests/Checkout.UnitTest/CheckoutTests.cs:7: Assert.Equal(90m, total) became Assert.NotNull(total)
  details: ~/shop/.copilot-tracking/skraft-reviews/pr-42/reviews/verdict-1/verdict.yaml
```

| Status | Meaning |
|---|---|
| `APPROVED` | no blocking finding survives the refutation |
| `NEEDS_REWORK` | each `to address:` line is for the author |
| `BLOCKED` (`lens-inconclusive`) | a lens did not conclude: run the review again, or read its answer in `verdict.yaml` |
| `stopped`, `refused` | the review did not start or stopped; the code in brackets says why (Troubleshooting) |

How the refuter's answer turns a finding into a status: [From finding to status](../reference/pull-request.md#finding-to-status).

`verdict.yaml` details each lens, the refuted findings and the notes.

## 4. Keep the verdict in a comment (optional)

| Host | Command |
|---|---|
| Claude Code | `/skraft review 42 --publish` |
| Copilot CLI | `/skraft review 42 --publish`, or the `skraft-review` workflow with `pr` set to `42` and `publish` to `true` |
| Terminal | `skraft review --pr 42 --publish` |

skraft keeps **one** comment, found by its marker `<sub>skraft-review pr=42</sub>` and rewritten on
every pass; never a GitHub review nor a change request. On Azure Repos the comment is a **thread**,
created with the status *Closed* so that a "comment resolution" branch policy does not wait on it; its first
comment is the one rewritten. Never a vote, never a reply. It asks your consent once per repository
(terminal, dialog, or Copilot's confirmation) and keeps it in your `~/.skraft/config.json`. A team
can decide for everyone with `publish.reviewComment` in the base branch's `skraft-config.json`
([skraft-config.json](../reference/skraft-config.md#publish)). Without
consent nothing is posted; `comment.md`, next to `verdict.yaml`, keeps the text.

The comment is in the pull request's language. It holds a heading, a counts line and one table by status, described in [Review comment](../reference/pull-request.md#review-comment).

![GitHub: comment on pull request #4, "skraft review · #4 — NEEDS_REWORK (pass 1)", the summary line, the two findings to address with their file, line and suggestion, then the marker skraft-review pr=4](/img/screenshots/shared/github-pr-review-comment.png)

*Figure 1 — The review comment on the [demo pull request](https://github.com/SebastienDegodez/skraft-demo-meetup/pull/4), as an earlier version laid it out, before its findings became one table by status.*

## 5. Review again after a new push

```console
$ gh pr checkout 42
```

Start the review again: it is the next pass (`verdict-2/`). A lens whose inputs did not move and
that found nothing is reused without running again. A finding the last pass refuted, at the same
place, stays refuted without a new check; one new on a line the push did not touch is a note
([incremental re-review](../reference/gates.md#incremental)).

When a skraft run of this working copy opened the pull request, and its tracking folder
`.copilot-tracking/skraft-plans/<slug>/` is still there, the review also reads the documents that
run's own review read (the story, the plans, the change-log and its `PLAN_DEVIATION` lines),
copied under `.copilot-tracking/skraft-reviews/pr-<number>/run/`. It ignores them when no run or
several name the pull request, or when the pull request itself holds a file under
`.copilot-tracking/`. The project rules stay those of the base.

## Troubleshooting

| Code | Action |
|---|---|
| `forge-unavailable` | Install `gh` and sign in (`gh auth login --hostname <host>`); on Azure Repos, install `az` and its extension and sign in (`az login`); check that the working copy has a remote to the forge. |
| `pr-not-found`, `pr-unreadable` | Check the number, and that `gh repo set-default` names the right repository. On Azure Repos, the pull request must be in the project and repository the Git remote names. |
| `pr-not-checked-out` | `gh pr checkout <number>` (`az repos pr checkout --id <number>` on Azure Repos), then run again. |
| `pr-base-missing` | `git fetch origin <base>`, then run again. |
| `working-copy-dirty` | Commit or set aside the changes outside `.copilot-tracking/`. A finished run can leave some (a design diagram, an event model): commit them, or `git stash -u`, then review again. |
| `workflow-invalid` | The base's `.skraft/review.skraft.dot` removes a mandatory node: fix it on the base branch. |
| `pipeline-locked` | Another session reviews this pull request: wait until it finishes. |
| `journal-unverifiable` | The review started on another machine: `skraft journal adopt --pr <number>` in your terminal. |
| `not-recorded` | Handed-over agents have no reply: finish the loop, then `--record`. |

## Next steps <!-- #next-steps -->

- [`skraft review`](../reference/cli.md) — the rules of each step, `--json`
  output.
- [`skraft-review` workflow](../reference/hosts.md#skraft-review)
- [Add a lens to a review](./customise-review.md) — the review
  follows `.skraft/review.skraft.dot` when it exists.
- [Gates: review](../reference/gates.md#review-run) — lenses, refutation,
  verdict.
