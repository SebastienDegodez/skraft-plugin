---
title: "Run skraft in CI"
description: "Install the design and delivery workflows on GitHub Actions, start a run from an issue, answer its questions in comments, and merge its pull request."
persona: tech-lead
---

# Run skraft in CI

Let GitHub Actions run a design or a delivery, and let your team answer its questions in
comments instead of a developer's host.

A run started in CI runs with `mode ci`. It asks no one in a dialog. When it waits on a
person, it posts the question in a comment of its own, stops, and keeps its state. A reply
starts a new job that picks the same run up where it stopped.

## Prerequisites

- A GitHub repository. Azure DevOps records no reply, because it gives no access level for a
  comment's author.
- The plugin's `skraft` command in a terminal at the root of the working copy
  ([Install skraft on a host](./install-on-a-host.mdx#skraft-command)).
- A `skraft-config.json` committed on the default branch
  ([Configure the components](./configure-components.md)).
- For a delivery, the project's toolchain in a composite action,
  `.github/actions/skraft-toolchain/action.yml`. The workflow runs it when the run's branch holds
  it. The agents never install a toolchain.

## 1. Install the workflows

```console
$ skraft ci install
```

The command writes `.github/workflows/skraft-design.yml` and
`.github/workflows/skraft-deliver.yml` exactly as the plugin ships them, then lists the secrets
and variables they read. Commit both files. Committing them is the team's consent to publish:
each job writes that consent in its own `skraft-config.local.json`, which is never committed.

Do not edit them. `skraft ci install --check` fails on a file that differs from the plugin's.
Take the new version with `skraft ci install --force` after a plugin update.

## 2. Set the secrets and variables

| Name | Kind | Value |
|---|---|---|
| `SKRAFT_JOURNAL_KEY` | secret | 64 hexadecimal characters (`openssl rand -hex 32`), one for both workflows; the job that resumes checks the journal the paused job signed |
| `ANTHROPIC_API_KEY` | secret | the key Claude Code runs with; not needed with `SKRAFT_HOST` set to `copilot` |
| `SKRAFT_FORGE_TOKEN` | secret, optional | a token with contents, pull requests and issues `write` and actions `read`; a pull request opened with the workflow's own token starts none of your workflows |
| `SKRAFT_HOST` | variable | `claude` (default) or `copilot` |
| `SKRAFT_PLUGIN_REF` | variable | the tag, branch or commit of the plugin; `main` by default, pin a tag |
| `SKRAFT_PLUGIN_REPOSITORY` | variable | the plugin's repository when you use a fork |

A delivery's agents run the project's commands and never install a toolchain: commit it as a
local action, `.github/actions/skraft-toolchain/action.yml`. For a Java 21 project built with
Maven, for instance:

```yaml
name: skraft toolchain
description: What the project's commands need on the runner
runs:
  using: composite
  steps:
    - uses: actions/setup-java@<commit> # pin the release you trust
      with:
        distribution: temurin
        java-version: '21'
        cache: maven
```

A design needs no toolchain.

## 3. Start a run

In **Actions**, choose **skraft-design** or **skraft-deliver**, then **Run workflow**:

- `skraft-design` takes a story issue or an epic;
- `skraft-deliver` takes a story issue.

A start is refused while the remote already holds the branch of a run of the same issue
(`run-exists`).

## 4. Answer its questions

The run posts each question in its own comment, on the issue while its branch has no commit,
then on its draft pull request. The comment mentions the issue's assignees, otherwise the
catch-all owners of `.github/CODEOWNERS`, and is written in the story's language. It gives the
answers and what each one does, then the reply to copy.

Reply with one comment that starts with `/skraft-answer`:

| Question | Reply |
|---|---|
| a choice | `/skraft-answer APPROVED` (any case) |
| a refusal | `/skraft-answer REVISE mail the receipt from orders`, the corrections on the same line or the next ones |
| a blocked step | `/skraft-answer` followed by your instruction |
| the architect's open questions (design) | one line per question, `Q1: B`, the option's id or your own words |
| a delivery waiting on a design | merge the design, then `/skraft-answer RESUME`; or `CONTINUE` for a light design |
| the default branch moved | `/skraft-answer REFRESH` where it is offered |

Only a person with `admin`, `maintain` or `write` access is recorded. Once a reply is recorded,
the question's comment says what was recorded and who answered.

A reply to the open questions written in your own words, without `Q1:` lines, is read by the
`reply-interpreter` agent when the run resumes. It records the reading only if it answers every
question. Otherwise the question still waits on you.

## 5. Merge the pull request

The ADRs a CI run writes are marked accepted on its branch: merging the pull request accepts
them. The run leaves its pull request ready for review, the draft it opened to ask a question
included. Under **Decisions applied**, the pull request lists each ADR as `accepted only if this
pull request merges`, then each question a person answered (a question about the machine, such as
`RETRY`, excluded), who answered, and how each reply
written in a person's own words was read, or why it could not be.

## 6. Check every pull request (optional)

```console
$ skraft ci install pr-checks
```

The command writes `.github/workflows/skraft-pr-tests.yml` and
`.github/workflows/skraft-pr-messages.yml`. They run on every pull request, skraft's or not, call
no model and write nothing on the forge; each job's summary says what it found.

- The tests the pull request changes must fail on its base and pass on it. Each component's
  `commands.test` runs twice, 60 minutes at most each time: on a private repository, that is
  billed runner time on every push. Install the project's toolchain in a local action,
  `.github/actions/skraft-toolchain/action.yml`; the job runs it when it exists.
- A scenario, a `Then` or a row of `Examples` the pull request removes or changes is listed for a
  reviewer. It fails nothing.
- Every message the merge keeps follows the commit convention, and a `feat` or a `fix` cites its
  issue.

## 7. Let a conductor launch the runs of a board (optional)

```console
$ skraft ci install conductor
```

The command writes `.github/workflows/skraft-conductor.yml`. Run it by hand (Actions tab, or
`gh workflow run skraft-conductor.yml`): it reads each card a person moved to `Ready` on a board
of the repository, and where its design stands, then says in the job's summary what it would
launch: a design for an epic whose open stories have no design, a delivery for a story. Set the
secret `SKRAFT_BOARD_TOKEN` to a token that reads the boards.

- Shadow is the default: nothing is launched or moved. Read a few summaries before you set the
  variable `SKRAFT_CONDUCTOR_MODE` to `act`.
- Acting, it starts each workflow with `gh workflow run`, within its guard rails:
  `SKRAFT_CONDUCTOR_PAUSED`, `SKRAFT_CONDUCTOR_DAILY_LAUNCHES` (5 by default) and
  `SKRAFT_CONDUCTOR_RUNNING_RUNS` (2). It never moves a card and never merges.
- A card's `Design` field (`auto`, `full`, `light`) changes what it launches for that card.

### Without a board: the labels of the refinement

Set the variable `SKRAFT_CONDUCTOR_READY_BY` to `labels`: the conductor then reads no board, and
needs no `SKRAFT_BOARD_TOKEN`. An epic is ready once each open issue right under it carries
`skraft/ready`, the label the [refinement workflow](./refine-backlog.md) sets and removes.

| Epic | Would |
| --- | --- |
| Every open story is ready, one of them with no design or a stale one | a design of the epic |
| One story is not ready | wait; the summary names it |
| No story is ready | nothing; it is not listed |

It launches no delivery by the labels yet, and you still run it by hand.

### With a board

What each card in `Ready` would get:

| Card in Ready | Would |
| --- | --- |
| A story | a delivery: on its merged design, on a light design when it has none, after a question when its design is stale |
| An issue with stories, one of them with no design or a stale one | a design of the epic |
| An issue with stories, all designed | nothing: move each story to `Ready` |
| A card whose design or delivery is on the way | wait |
| A card blocked by an issue still open (GitHub's "blocked by") | wait until that issue is closed |
| A story in a bounded context another delivery is on the way in, or a card with a lower number goes first in | wait: one delivery at a time per context, by the contexts its merged brief cites |
| An issue with stories whose merged run left its branch on the remote | blocked: delete that branch first |

The `Design` field, a single-select field of the board:

| Design | A story | An issue with stories |
| --- | --- | --- |
| empty or `auto` | as above | as above |
| `full` | designed first when it has no design or a stale one, then delivered | as above |
| `light` | as above | not designed: move each story to `Ready`, delivered on a light design |
| anything else | blocked until a person sets one of these | blocked |

The cards take the launches left in the order of their numbers; a launch past a guard rail is
held, and the card says which rail holds it.

## Troubleshooting

| What you see | What to do |
|---|---|
| The job fails on `question-unasked` | The forge refused the comment, or the branch could not be pushed. Read the job's log, then start the run again. |
| The job fails on `run-incomplete` | The run neither finished nor waits on a person. Read the run report the job kept. |
| A reply starts no job, or the job runs nothing | The author lacks write access, the comment does not start with `/skraft-answer`, or it answers another workflow's run. |
| `kept-run-expired` | GitHub no longer keeps the saved run. Start a new run of the issue. |
| `push-failed` | The remote refused commits. They are kept in `ci-commits.bundle` in the run's saved state. |

Every `skraft ci` command, with its codes: [CLI reference](../reference/cli.md).

## Next steps <!-- #next-steps -->

- [Design the architecture before delivery](./design-the-architecture.md)
- [Deliver a story](./deliver-a-story.md)
- [Answer a run's question](./answer-a-question.mdx)
