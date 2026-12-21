# Standalone design and delivery plugins

`skraft-design` and `skraft-deliver` are independently installed plugins. Neither imports
`skraft-framework` or the other plugin. Their only interchange is versioned architecture
documents merged into the project's base branch. `skraft-framework` remains unchanged.

## Architecture brief v1

The architecture lasts by bounded context: `docs/architecture/context-map.md` and its
`## Glossary`, then `docs/architecture/contexts/<context>/tactical-design.md` and
`docs/architecture/contexts/<context>/event-model/<slice>.md`. A design run refuses a document it
creates elsewhere; one an earlier run left at an older path keeps it.

A story brief lives at `docs/architecture/runs/<run>/<number>-<slug>.md` (an earlier run's at
`docs/architecture/stories/<number>-<slug>.md` still reads). Its first block is
an HTML comment containing JSON:

```markdown
<!-- skraft-architecture-brief:v1
{
  "version": 1,
  "issue": 42,
  "forge": "github",
  "repository": "owner/project",
  "bodySha256": "<SHA-256 of the issue body, with CRLF normalized to LF>",
  "components": ["api"],
  "criteria": [
    { "id": "AC-1", "components": ["api"], "adrs": ["docs/adr/adr-001-checkout.md"] }
  ],
  "adrs": ["docs/adr/adr-001-checkout.md"],
  "documents": ["docs/architecture/context-map.md"]
}
-->

# Checkout

Story-specific design and mapping of acceptance criteria to components and decisions.

- docs-relied-on: docs/architecture/context-map.md, docs/adr/adr-001-checkout.md
- consistency-gate: PASS
```

`forge` is `github` or `azure-devops`. `repository` is the repository identity returned by
the selected forge. Component and criterion identifiers are non-empty, unique strings.
GitHub.com uses `owner/repository`; GitHub Enterprise prefixes its canonical host,
`host/owner/repository`. Azure DevOps uses `organization/project/repository`.
Every criterion references declared components and ADRs. Empty ADR lists are valid; no ADR
is invented merely to fill a brief. Document paths are repository-relative Markdown paths
under `docs/architecture/`, `docs/adr/` or `docs/domain/event-model/`, without traversal,
backslashes or fragments. Shared architecture documents contain no issue or criterion references.
ADRs retain their existing files and lifecycle; there is no consolidated `architecture.md`.

The design engine supplies the body fingerprint and forge identity from the issue it read,
not from a model's assertion. Before publication it verifies every selected story has either
a valid brief or an explicit blocked reason. New ADRs are marked Accepted on the branch with
`ratified_by: "architecture PR merge"` and take effect only if that PR is merged; no separate
ADR ratification is asked. A Proposed ADR already on the merge base is not accepted by this run.

For GitHub epic discovery, terminal sub-issues are stories; do not nest technical tasks
under those stories. Azure DevOps uses its native story types. An entirely excluded scope
stops without publishing an empty architecture PR.

## Questions and modes

When a choice belongs to the product owner, the architect writes it to
`details/open-questions.json` (id, story, criterion, question, two or more options with their
consequence, the option it assumed) and designs the rest of the pass on that assumption; a story it
cannot design at all goes to `details/blocked-stories.json`. Before the review, the run waits on one
`architecture-questions` decision holding every question; a full set of answers runs DESIGN again
once, and STOP ends the run.

`skraft_design_start` takes `mode`, `interactive` by default or `ci`. An interactive run asks its
questions through the host's native chat. A CI run that waits on a person publishes its draft pull
request itself, the pending question in its body, and asks each question in a comment of its own
there, its marker naming the question's key (`<!-- skraft-design:question:v1 key=… -->`); while its
branch holds no commit (GitHub opens no pull request without one), it pushes the branch and asks in
a comment on the issue or epic instead. A question is posted once, never rewritten by the next one;
once a person answered it, the engine rewrites its comment to say what it recorded, keeping the
question as it was asked folded below, without the reply to copy, and the pull request's decisions
list every answer. A design run always ends on a pull request ready for review,
whatever `publish.draft` says, its merge being the ratification: it opens it ready, or makes ready
the draft it opened to ask a person; a forge that refuses leaves the publication local, saying why.
`publish.draft` keeps its meaning for skraft-deliver. `skraft_deliver_start` takes the same `mode`,
journaled as `run.mode`: a CI delivery asks each of its questions in a comment of its own, on the
story's issue until its branch holds a commit, then on its draft pull request, and records
`/skraft-answer` replies the same way; a refusal takes its corrections after it
(`/skraft-answer REVISE …`). A reply on the
story or the draft resumes the story's latest delivery (`deliver/issue-<n>`, or its newest
`-run-<k>`); a reply to a design run is left to skraft-design's
workflow. The workflow's consent (`ci-consent.mjs`) is kept in the job's
`skraft-config.local.json`, never committed and read over the team's file, by both plugins:
committing the workflow is the team's consent, whatever `publish` its `skraft-config.json` holds.
A working copy that still holds `skraft-design-config.json`, `skraft-deliver-config.json` or
either's `.local.json` is refused until the file is renamed. A scope question stops it at once. A
`/skraft-answer` comment (then one `Q1: B` line per question, one option, or one JSON object; the
key may be left out) is recorded by `engine/drivers/cli/ci-reply.mjs`, without a model, only
when the forge says its author has `admin`, `maintain` or `write` access, with the provenance
`pr-comment`. The word a project's own workflow once asked before a reply, `design` or
`delivery`, routes nothing: it is left out of what is recorded when a reply follows it (an
option, a refusal with its reason, the lines per question, the JSON object), and kept when it
opens a person's own words. Between the pausing and the resuming job, the run's tracking folder travels as a
workflow artifact and the journal is signed with the `SKRAFT_DESIGN_JOURNAL_KEY` repository
secret (`SKRAFT_DELIVER_JOURNAL_KEY` for a delivery).

### The CI workflow

Each plugin ships one GitHub Actions workflow, `ci/skraft-design.yml` or `ci/skraft-deliver.yml`,
the same in every project: it holds no prompt, no list of tools, no host version and nothing a
project edits. Its steps call the engine's commands under `engine/drivers/cli/`, each printing one
JSON outcome with a fixed reason:

| Command | What it decides |
| --- | --- |
| `ci-install.mjs [--check] [--force]` | Run in a project: writes the workflow as `.github/workflows/<plugin>.yml`, word for word, and lists the secrets and variables it reads. A file that is not the plugin's is replaced only with `--force`; `--check` writes nothing and fails on a missing or changed file. |
| `ci-scope.mjs` | Before anything is installed, what the event is for: a launch by hand starts a run; a `/skraft-answer` comment resumes this plugin's latest run of that issue when the last question asked there is this plugin's and the author may write; anything else runs nothing. It names the run's `lane`, its branch, and the workflow lets one job at a time work in a lane. |
| `ci-restore.mjs --branch <branch>` | Brings back the tracking folder a former job kept at the newest commit of the run's branch that has one, among its last 20; a run that expired and one never kept are told apart. |
| `ci-reply.mjs` | Records the reply, without a model, when its author has write access. |
| `ci-consent.mjs` | Records the workflow's publication consent in the job's own files. |
| `ci-run.mjs` | Checks what is asked (one issue or one epic for a design, one story for a delivery; no start while the remote holds a branch of a run of the same issue) and hands the workflow the host's program, its arguments and prompt in a launch file, and the npm package, pinned, the job installs it from. The engine launches nothing: the job starts the program. |
| `ci-check.mjs` | Fails the job when the run waits on a question that neither a draft pull request nor an issue comment holds, so a refused publication is never a passed job. |
| `ci-keep.mjs` | Pushes the run's branch and names what the job keeps: the tracking folder, as an artifact named `<plugin>-<run>-at-<commit>`, so the job that resumes takes the state that goes with the commits it has. |

What a project chooses is outside the file: the secrets `SKRAFT_DESIGN_JOURNAL_KEY` or
`SKRAFT_DELIVER_JOURNAL_KEY`, `ANTHROPIC_API_KEY` (Claude Code only) and the optional
`SKRAFT_FORGE_TOKEN`; the variables `SKRAFT_HOST` (`claude` by default, or `copilot`),
`SKRAFT_PLUGIN_REF` (`main` by default) and `SKRAFT_PLUGIN_REPOSITORY`. The job takes the plugin
at that ref into the runner's temporary folder, outside the working copy. A delivery's toolchain
is the project's local action `.github/actions/skraft-toolchain/action.yml`, run when the branch
of the run holds it: the agents never install one.

Not measured by a real run yet: the workflow as a whole on either host, the local action guarded
by `hashFiles`, Copilot billed through the workflow's token on a personal account, and Claude Code
reading the plugin outside the working copy. The host arguments are read from the help of Claude
Code 2.1.332 and of Copilot CLI 1.0.111; the job installs Claude Code 2.1.332 and Copilot CLI
1.0.115.

skraft-design alone also answers where the design of an issue stands, which its conductor reads
(below): `ci-design-state.mjs --issue <number>` prints one of five states, with its reason, the
branch of the run when there is one and, for an issue with stories below it, the state of each
open one.

| State | When |
| --- | --- |
| `delivered` | The issue is closed, or every story below it is. Nothing else is read. |
| `in-progress` | The latest run branch (`design/issue-N`, `design/epic-N`, `-run-K`) of the issue or of one of its parents, however far above, is on the remote and its pull request is not merged: open, closed without a merge, or not opened yet. Or a brief of the story sits on an architecture branch not merged yet. |
| `designed` | A brief of the story is in the merged base and reads the issue as it is now, its ADRs Accepted. |
| `stale` | A brief is merged and delivery could not rely on it: the issue was edited since, an ADR is not Accepted, the brief is invalid. |
| `absent` | None of the above. |

An issue with stories answers for its open ones, the least designed first: `in-progress`, then
`absent`, `stale`, `designed`. The parents are read in one GraphQL call (`parent`, eight levels;
measured with gh 2.102.0 on github.com), on GitHub only: on Azure DevOps the command is refused.

### The conductor, in shadow

The board is the instruction, the remote and the merged base what was done. skraft-design ships a
third workflow, `ci/skraft-conductor.yml`, which `ci-conduct-install.mjs` writes in a project as
`ci-install.mjs` writes the design's (`--check`, `--force`). It calls no model. Only run by
hand (no schedule, no event), `ci-conduct.mjs --summary "$GITHUB_STEP_SUMMARY"` reads every open issue with
the column (`Status`) it is in on each board it is a card of, keeps the cards in `Ready`, the
only column a person sets for skraft, and decides for each one from its design state and the run
branches on the remote:

| Card in Ready | Its design | Would |
| --- | --- | --- |
| Any | `delivered` | Nothing: nothing is left to do. |
| A story | A `deliver/issue-N` branch, or `-run-K`, is on the remote | Wait: a delivery run is on that branch. |
| A story | `in-progress` | Wait: its design is on the way. |
| A story | `designed`, `absent` or `stale` | `gh workflow run skraft-deliver.yml -f issue=N`. With no design the delivery designs it lightly; with a stale one it asks before it relies on it. |
| An issue with stories | `in-progress` | Wait. |
| An issue with stories | `designed` | Nothing: each open story is delivered from Ready. |
| An issue with stories | `absent` or `stale`, a merged run's branch left on the remote | Blocked: a launch is refused while that branch exists (`run-exists`); a person deletes it. |
| An issue with stories | `absent` or `stale` | `gh workflow run skraft-design.yml -f epic=N`. |

A card's single-select field `Design`, read with its column (both under GraphQL aliases, the first
card of the issue in Ready that has one), changes them: `full` designs a story with no design or a
stale one first (`skraft-design.yml -f issue=N`, blocked like an epic by a merged run's branch
left on the remote); `light` designs no issue with stories (`nothing`); empty or `auto` keeps the
table; any other value blocks the card. Not measured yet: the aliased field read with a token
that reads projects.

A card that would launch waits while an issue it is blocked by (GitHub's issue dependency, read
with the boards: `blockedBy(first: 20) { nodes { number state } }`) is still open. Measured with
gh 2.102.0 on the fork: the field on issues that have no dependency; one that has some is not.

One delivery at a time per bounded context. A story's contexts are those of the documents its
merged brief cites (`docs/architecture/contexts/<context>/…`), which `ci-design-state` now gives
as `contexts`. A delivery on the way (a `deliver/issue-N` branch on the remote, or a run titled
`skraft-deliver issue #N` still going) holds the contexts of its issue's brief, the lowest issue
named; then the cards, in the order of their numbers, each delivery taking its contexts. A story
that would be delivered in a held context waits. A design launch holds none, nor a story whose
brief names no context (a light design, none merged), nor a delivery whose design cannot be read.

In shadow, the conductor launches nothing, moves no card and writes nothing on the forge: the
table above goes to the run's summary, with what was examined (open issues, how many on a board,
how many in Ready), and a person launches by hand. A board, a branch or a card that cannot be
read fails the job, and the summary says why; the cards that were read are still listed. Acting
on a decision is the `act` mode below; moving a card is not built yet.

Acting (`SKRAFT_CONDUCTOR_MODE` `act`; `shadow`, the default, or empty, only says), the conductor
starts each launch a card keeps after the rails with `gh workflow run <file> --repo=<host>/<owner>/<repo>
-f <input>`, in the order of the cards; a launch GitHub refuses is `launch-failed` with a fixed
reason, stops none of the others and fails the job (`launches-failed`). The job holds `actions:
write`. A card whose issue a run still queued or going names waits, in both modes: its branch is
not on the remote yet. The design's and the delivery's workflows give a run launched by hand the
title `skraft-design epic #N`, `skraft-design issue #N` or `skraft-deliver issue #N` (`run-name`),
which the runs list gives as `display_title`. Not measured yet: that title on a runner, a launch
from a workflow with its own token (GitHub documents `workflow_dispatch` as the event such a
token may still trigger), and the board read.

Guard rails hold a launch past them; the card says `held` and which rail holds it. Each one is a
repository variable the workflow passes to `ci-conduct.mjs`, empty for its default; a value out
of range fails the job, the summary naming the variable and not repeating the value.

| Variable | Default | Holds a launch |
| --- | --- | --- |
| `SKRAFT_CONDUCTOR_PAUSED` | `false` | Every one, while `true`: the summary still says what each card would do. |
| `SKRAFT_CONDUCTOR_DAILY_LAUNCHES` | `5` | Past that many runs of `skraft-design.yml` and `skraft-deliver.yml` created today (UTC), whoever started them; from 1 to 100. |
| `SKRAFT_CONDUCTOR_RUNNING_RUNS` | `2` | Past that many runs of those two workflows not completed, whenever they started; from 1 to 100. |

The cards in Ready take the launches left in the order of their numbers; a card that would launch
nothing takes none. The runs are read since the day before, so that a run still going is among
them: `gh api --paginate --slurp repos/<owner>/<name>/actions/workflows/<file>/runs?created=>=<day>`.
Measured with gh 2.102.0 on github.com: a finished run's `status` is `completed` and its
`created_at` in UTC; a workflow file the repository does not hold answers 404, read as no run.
Not measured yet: a run still going, and the count on a runner.

The boards are read from the issues' side, in one paginated GraphQL call
(`repository.issues(states: OPEN) { projectItems { fieldValueByName(name: "Status") } }`, an
archived card left out), with the token of the secret `SKRAFT_BOARD_TOKEN`. Measured with gh
2.102.0 on github.com: a token without the `read:project` scope is refused
(`INSUFFICIENT_SCOPES`), which the survey reports with a fixed reason. Not measured yet: the
answer of a token that reads projects, the workflow on a runner, and whether a card's move can
wake a repository workflow. A schedule was left out on purpose: a wake every 15 minutes is
about 2,900 billed minutes a month on a private repository, for a survey nobody acts on in
shadow.

A run keeps the default branch it started from, its research and `plans/components.json`. A
person who sees the default branch moved while the run waited (a merged back end, a new
configuration) answers `REFRESH` to its blocking question (`blocked`, `architecture-blocked`), in
chat or with `/skraft-answer REFRESH`. In the same run and journal, the engine takes the default
branch into the run's branch (a fast-forward while it holds no commit of its own, a merge commit
otherwise), journals `run.refreshed` with both commits, detects the components again and starts
again from RESEARCH, each node keeping its count of visits. A merge conflict is undone and asks
the person to merge the branch themselves, then answer REFRESH again. A delivery offers no
REFRESH.

Once every pass of a run is accepted, the engine rewrites each of its briefs at `"version": 2`
with `"pins"`: the SHA-256 of each cited document's text, newlines normalised. Delivery refuses a
brief whose pinned document reads otherwise on the merged base (`architecture-stale`, naming the
file). A brief at version 1, without pins, still reads.

Before its pull request, a design run lists the other open `design/*` branches of origin and
what each changes since it left the merged base. One that changes a context folder this run
changes asks a person (`architecture-concurrent`: CONTINUE or STOP); two pull requests could
otherwise each merge without a conflict and still change what the other designed.

### The tests of a pull request

The review's first stage calls no model and reads the repository alone, so it holds for every
pull request, written by skraft or not: nothing proves that a pull request comes from skraft,
and `.copilot-tracking` is never committed, so no journal is read. skraft-deliver ships
`ci/skraft-pr-tests.yml`, which `ci-pr-tests-install.mjs` writes in a project, on
`pull_request` with one run per pull request. `ci-pr-tests.mjs --base "$GITHUB_BASE_REF"`:

1. reads where the pull request forks from `refs/remotes/origin/<base>` (`git merge-base`; the
   checkout fetches the whole history) and the files it adds or changes (`git diff --name-only
   --no-renames --diff-filter=d -z`);
2. for each component of `skraft-config.json`, keeps the files under its `paths.tests`; a
   component whose root is outside the repository, that names no `commands.test`, or whose tests
   folders hold one of its sources folders (`paths.tests` absent reads as the whole root) is not
   examined;
3. runs each test command on the pull request, through the machine's shell, its output to the
   job's log; the components that pass are run again on the base, checked out in a worktree under
   `.copilot-tracking/skraft-pr-tests/base` with their changed tests (`git checkout <head> --
   <files>`); the worktree is removed;
4. gives each component a verdict: `proved` (fails on the base, passes here), `passes-on-base`,
   `fails-here`, `not-run` (refused, not started, stopped, past 60 minutes), `no-tests`,
   `not-examined`. The job fails on `passes-on-base`, `fails-here` and `not-run`.

Only the exit code is read (decided 2026-12-01): a per-test verdict would need each tool's
report, and the JUnit XML of Node's test runner (22.22.2) names no file for a test, so the tests
of a pull request could not be told from the others there. A test that does not compile on the
base therefore counts as a failing one, which the summary says. Measured in tests on a real
repository and real processes; not measured yet on a runner.

The same workflow runs `ci-pr-scenarios.mjs --base "$GITHUB_BASE_REF"` first. It reads, with
`git diff --name-status --no-renames -z <fork> HEAD -- '*.feature'` and `git show`, each side of
the `.feature` files the pull request adds, changes or deletes, and lists for each scenario of
the base (known by its feature and its title, wherever its file goes) a scenario removed, a
`Then` removed or changed (the `And`, `But` and `*` after a `Then`, its table rows and doc string
included), a row of `Examples` removed or changed. It fails nothing: a person judges. A `Given` or
a `When` changed, or anything added, is not listed. Only English Gherkin is read; a file whose
`# language:` is another is named and not compared.

The messages a merge keeps have a workflow of their own, `ci/skraft-pr-messages.yml`
(`ci-pr-messages-install.mjs`), on `pull_request` with `edited`: an edited title must not run the
tests' workflow, whose skipped job a required check would read as passed. `ci-pr-messages.mjs
--pull-request <n>` reads in one paginated GraphQL call the pull request, its commits (`message`,
`parents { totalCount }`) and the repository's merge settings. Measured with gh 2.102.0 on
microcks-foundry: all three ways allowed, `squashMergeCommitTitle` `COMMIT_OR_PR_TITLE`,
`squashMergeCommitMessage` `COMMIT_MESSAGES`, `mergeCommitTitle` `MERGE_MESSAGE`; so a squash
there keeps the commit's title when the pull request has one commit, which a check of the title
alone would miss (decided 2026-12-01: judge what the merge keeps). Kept: a squash's one message
(title by the setting, body `PR_BODY`, `COMMIT_MESSAGES` or none); a merge commit's title when
`PR_TITLE`; every commit but the branch's merges for a rebase or a merge commit. Each follows
`type(scope)!: subject` with the engine's types, and a `feat` or a `fix` cites an issue in its
title or body. Not measured yet: the workflow's own token reading the merge settings on a runner.

The engine titles its own pull requests so: the pull-request writer's summary, else the story's
title, typed by the plugin (`docs: …` for a design, `feat: … (#<issue>)` for a delivery,
`domain/reporting/pull-request-type.mjs`, which each plugin holds in its own version), the whole
cut to 72 characters; a summary already typed is kept as it is. A design's pull request titled
`[EP-001] …`, seen on the fork, broke the convention before.

## Merged-base reads

Delivery resolves the configured base branch on the configured remote, obtains its commit,
and reads briefs, cited documents and ADR status from that immutable commit. It never uses
working-tree contents as merged architecture. It copies those inputs into its own tracking
folder for subsequent agent reads and resume.
Its `architecture/context.json` maps source paths to those snapshots and records the
merged commit. Producers and reviewers resolve architecture only through that mapping.
With no brief, the manifest records `mode=absent`; no prior DESIGN document or ADR is required.

A brief delivery cannot rely on does not refuse the run: it pauses it for a design. That is an
unmerged brief (`architecture-unmerged`), a cited ADR with any status other than `Accepted`
(`architecture-stale`), an invalid brief, or a changed issue body for which a human answered
`REDESIGN` rather than `KEEP`. Only a merged base Git cannot read refuses. Forge and repository
identity must match, so another repository's issue with the same number is not accepted.

## Light design

With no brief merged for its story, delivery records a notice and writes
`plans/light-design.json`: the story's identity, the path of its brief
(`docs/architecture/runs/<run>/<number>-<slug>.md`) and the components it may cite. The
workflow's `architecture_mode` node, answered by the engine, then leads to `light_design`
instead of DISTILL; it never runs RESEARCH. `deliver-light-designer` writes the brief, in the
same v1 format, and an ADR only for a decision that passes the eligibility gate. It writes
nothing else: no document of `docs/architecture/` but its brief, no code, no test.

The engine checks each attempt as it checks any other: the brief reads, carries the engine's
identity, cites only the plan's components and existing files, and cites each ADR it relies on,
`Accepted` or written by this light design; every ADR it wrote is cited, under a number no open
`design/*` branch gives another ADR. The ADR checks of every step apply as well.

`light_design_review` then settles it. With no ADR, no assumption in its `## Assumptions` and
nothing beyond a light design, the engine approves it; an assumption is shown to the person, who
answers it with REVISE. Beyond a light design means, each read without a model: an ADR that replaces
or amends a decision already taken, a bounded context the brief marks `(new)`, more than two
ADRs, more than eight criteria, more than three components, more than two bounded contexts in its
`## Context` or more than six use cases in its `## Use cases`. Otherwise a person reads each ADR's
decision and each reason: `APPROVED` marks the ADRs Accepted on the branch, effective on the
merge of the delivery pull request, `REVISE` runs the light design again with their words,
`DESIGN` pauses the delivery, `STOP` ends it. The engine keeps the SHA-256 of each ratified ADR
(`plans/ratified-adrs.json`) and refuses any later attempt that changes or deletes one: what the
person ratified is what the pull request merges. An approved brief is bound as `mode=light` in `architecture/context.json`, read by
DISTILL, DELIVER and their lenses as a merged one, and leaves the branch before the pull request
as a merged one does.

A paused delivery waits on `design_wait`. Each visit reads the merged base again: a brief merged
for the story since is bound without a question, and the light brief and unratified ADRs leave
the branch in one engine commit. Otherwise a person answers `RESUME` once skraft-design merged
its pull request and the delivery branch is checked out again, `CONTINUE` to deliver on a light
design, or `STOP`. skraft-deliver never starts skraft-design: the two plugins share nothing but
the merged documents.

## Isolation and hosts

| Surface | Design | Delivery |
| --- | --- | --- |
| Install identity | `skraft-design` | `skraft-deliver` |
| Team configuration | `skraft-config.json`, optional | `skraft-config.json`, the same file |
| Local configuration, publication consent | `skraft-config.local.json` | `skraft-config.local.json`, the same file |
| User settings, journal keys | `~/.skraft-design/` | `~/.skraft-deliver/` |
| Tracking | `.copilot-tracking/skraft-design-runs/` | `.copilot-tracking/skraft-deliver-runs/` |
| Workflow overrides | `.skraft-design/` | `.skraft-deliver/` |
| Agent identifier prefix | `design-` | `deliver-` |
| Internal skill prefix | `design-` | `deliver-` |
| Forge comment prefix | `skraft-design` | `skraft-deliver` |
| MCP tool prefix | `skraft_design_` | `skraft_deliver_` |
| Working branch | `design/issue-<n>` or `design/epic-<n>` | `deliver/issue-<n>` |

Each tracking root owns its mandatory `.active-slug`, signed `events.jsonl` journal, run
lease and agent handover files. No mutable state is shared. The engines preserve configured
component commands, quality thresholds, write scopes and publication consents.

On Claude Code and Copilot, code conducts the run: the `/skraft-design` and `/skraft-deliver`
commands start a Claude Code mod (`hooks/`, `engine/drivers/claude-mod/`) or a Copilot dynamic
workflow (`com.github.copilot/extensions/`, `engine/drivers/copilot-workflow/`). Both drive the
same host conductor (`application/pipeline/host-conductor.mjs`): start, next, start each listed
agent by its qualified name `<plugin>:<agent>` with its exact prompt, save its last message
unchanged as its reply, record, repeat. Questions are put to the person in the host's own dialog
and journaled `by: 'host'`; an unforeseen incident goes to a judge agent, journaled
`by: 'host-llm'` with its observed model and cost. A host reconnect resumes the same run; it
never selects a run by guessing its folder. Workers never dispatch workers. No user CLI is
installed.

Agents run on the model of their tier, on both hosts, and never on the session's in its place:

| Tier | Claude Code | Copilot, tried in order |
| --- | --- | --- |
| `economy` | `haiku` | `claude-haiku-5.5`, `gpt-6-luna`, `gpt-5.6-luna` |
| `standard` | `sonnet` | `claude-sonnet-5.6`, `claude-sonnet-5.5`, `gpt-6.1-terra`, `gpt-6.1-sol` |
| `frontier` | `opus` | `claude-opus-5.5`, `gpt-6.1-sol`, `gpt-6-sol` |
| `premium` | `fable` | `claude-fable-5.2`, `claude-fable-5.1`, `gpt-6-astra` |

When Copilot refuses every model of the list, the agent does not run and the run says so: name
one it offers under `models.<tier>.copilot.model` in `skraft-config.json`.

The skills are named `sk-design` and `sk-deliver`, in these plugins and in `skraft-framework`: a
mod cannot register a command named like a skill, even of another plugin (Claude Code 2.1.353).

The MCP agent loop is the fallback where no driver runs (VS Code without the SDK, a session
without the command): the model conducts the same protocol, asks through native `ask_user` or
`askQuestions` and relays only the returned human answer. Missing or dismissed native questions
leave the run paused. The MCP server stays loaded in every host as the agents' toolbox
(`precheck`, `repl`).
The MCP process and internal bounded `git`, `gh`, `az` and configured gate commands are not
user-facing entry points.

## One engine source

Each plugin installs alone, so each ships its engine. `plugins/skraft-design/engine` is the
source; `plugins/skraft-deliver/engine` is its copy, every `design` name written as the delivery
plugin's (`skraft-deliver`, `skraft_deliver_`, `SKRAFT_DELIVER_`, `deliver-`), `design-records`
kept. Change a shared file in the source only, then `npm run standalone:sync`;
`npm run standalone:check`, which CI runs, fails on a copy that differs from its source.

`scripts/standalone-engine.json` lists what is not copied:

- `ownedBySource`, `ownedByCopy`: the files only one plugin has (the design run, the delivery run).
- `ownedByBoth`: the files each plugin writes its own version of: its MCP tools, server and run
  driver, the DESIGN records check, and the two modules the shared pipeline asks what a plugin
  adds (`application/architecture/checkpoint.mjs`, `publish-research.mjs`), which skraft-deliver
  writes as doing nothing.
- `pending`: shared files whose two versions still differ, each to merge into the source; none
  since #621 was reconciled.

Behaviour one plugin needs and the other never reaches stays in the shared file when it acts only
on what that plugin records: a delivery's brief retirement acts on a brief the delivery accepted,
the Gherkin checks run only for a workflow that writes scenarios.
