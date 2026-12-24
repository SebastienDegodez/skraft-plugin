---
title: "Publish a run's pull request"
description: "Consent, set up gh, let the run open its pull request or publish it with skraft publish, and follow its issue."
persona: software-engineer
---

# Publish a run's pull request

Have a completed run push its branch and open (or update) its pull request, with its description
rendered from the journal.

## Prerequisites

- A repository with a GitHub, GitHub Enterprise or Azure DevOps remote (`origin`, else the first remote).
- `gh` installed (`az`, the Azure CLI, on Azure DevOps: see [On Azure DevOps](#azure-devops)); Git and ssh able to push without asking for a password.
- For `/skraft <slug>`, a branch of your own, not the base branch. A design and a delivery create theirs (`design/<run>`, `deliver/<run>`).
- `skraft` is the command that [`npm i -g @skraft/cli`](./install-on-a-host.mdx#skraft-command) sets up; the long line `node "<plugin folder>/engine/drivers/cli/skraft.mjs"` works without it.

## 1. Sign `gh` in to the remote's forge

```console
$ gh auth login --hostname github.com
```

Replace `github.com` with your GitHub Enterprise host if needed. skraft runs `gh` with
`--repo <host>/<owner>/<repo>` from the remote's URL. The engine reads the issue and opens the pull request through `gh` only, never through an MCP server ([GitHub through gh](../reference/skraft-config.md#github-through-gh)). With the consent accepted, a forge `gh` cannot reach refuses the run at its start, before the first agent and without asking anything: fix it (`gh auth login`), then start the run again.

## 2. Give the consent

`/skraft-init` asks whether skraft may push the branch, open or update its pull request, and keep
one comment up to date on the story's issue. Answer yes, and it writes the answer in
`skraft-config.json`. Until it is settled there, a run that would publish is refused
(`configuration-incomplete`) before its first agent:

```json
{
  "publish": {
    "pullRequest": true,
    "questionVersions": { "pullRequest": 2 },
    "draft": false
  }
}
```

- `draft`: without it, the pull request is opened as a draft; `false` opens it ready for review,
  and `skraft publish` then makes ready the draft the run opened before you wrote it.
- No run asks the question. Without `/skraft-init`, write the two keys `pullRequest` and
  `questionVersions` by hand.

## 3. Let the run publish

Every run ends with the PUBLISH phase, whether you started `/skraft-design`, `/skraft-deliver` or
`/skraft`. It has two steps:

1. **`pr-writer`**, an agent started for this only, writes the summary line, what changes, why, and
   what is out of scope. It reads the run's documents and changes no code.
2. **`publish`**, done by the engine with no agent, adds the other sections from the journal
   (decisions, tests, evidence, review) and opens the pull request.

The `publish` node pushes the branch (never forced, never the base nor the default branch) and opens the pull
request, on the run's base (`baseBranch`, `--base`, else `main`). A pull request already open for
the branch is updated.

Result: the notification `skraft <slug>: done — PUBLISH closed`, and the pull request on the
forge, starting with `Refs #<issue>` (`Closes #<issue>` when it targets the default branch; a design never
closes its issue, the story is still to deliver).

![GitHub: draft pull request #4 "Refuse a driver whose licence is suspended", 11 commits from suspended-licence into main, 18 files changed; its description begins with Closes #2, then What changes (HTTP, Domain, Application, Specs) and Why](/img/screenshots/shared/github-pr-published.png)

*Figure 1 — The pull request a run opened on the [demo repository](https://github.com/SebastienDegodez/skraft-demo-meetup/pull/4), as a draft.*

### What the description holds

The description starts with `Refs #<issue>`; what decides shows under headings, the rest is folded and opens by itself on a failed gate or a finding to fix or to decide. It is written in the story's language; past the forge's limit, folded sections go to a `skraft · run details` comment. Under QA, one line says how many scenarios passed on the final commit and by which run; the folded table traces each one ([Attach QA evidence](./attach-screenshots.md)). Each section, what it is for and when to act: [Pull request and review comment](../reference/pull-request.md#description).

## 4. Publish later with `skraft publish`

Without consent, a remote, `gh` or its sign-in, the run completes locally and keeps the
description in `.copilot-tracking/skraft-plans/<slug>/pull-request.md`. Fix the cause, then:

```console
$ skraft publish
```

```text
pull request #128 opened as a draft: https://github.com/acme/shop/pull/128
```

Typed by you, the command is the consent for that one publication, even with
`"pullRequest": false`; the setting does not change.

The command does not start `pr-writer` again: it reuses its text. To change that text, edit
`details/<date>/pull-request-prose-<slug>.md` in the run's tracking folder, then type
`skraft publish`: the pull request is updated.

## 5. Follow the run on its issue

Start the run with the issue's number: `/skraft checkout #42 Pay by card`,
`skraft init checkout --issue 42`, or the Copilot workflow's `issue` argument. With the consent of
step 2, the run keeps one comment on the issue, rewritten at each closed phase, review sent back
and end of run, in the story's language, the pull request named once by its URL. Its last body
stays in `.copilot-tracking/skraft-plans/<slug>/issue-progress.md`. Each line of that comment: [Issue comments](../reference/issue-comments.md#progress).

## On Azure DevOps <!-- #azure-devops -->

With `forge` set to `azure-devops` in `skraft-config.json`, or a remote on `dev.azure.com`,
`ssh.dev.azure.com` or `*.visualstudio.com`, the run publishes with `az repos` instead of `gh`.

1. Install the Azure CLI, then `az extension add --name azure-devops`.
2. Sign in once: `az login`, or `az devops login --organization <organization URL>` with a
   personal access token.

The pull request is linked to the story's work item; a work item Azure DevOps refuses to link does
not keep the pull request from opening. Only Azure DevOps Services is reached, and under Windows
`az` must come from the Azure CLI installer (MSI or winget). `skraft doctor` reports the forge on
its `forge` line; the rest is in [Forge](../reference/skraft-config.md#azure-devops-through-az).

## Troubleshooting

| Message | Action |
|---|---|
| `<slug> has not completed; skraft publish opens the pull request of a completed run` | Finish or resume the run first. |
| `pull request not opened: skraft-config.json sets publish.pullRequest to false; …` | `skraft publish` for this one; for the next runs, set the key to `true` or run `/skraft-init`. |
| `pull request not opened: gh, the GitHub CLI, is not installed; …` | Install `gh`, `gh auth login`, then `skraft publish`. |
| `pull request not opened: az, the Azure CLI, is not installed; …` or `the azure-devops extension of the Azure CLI is not installed; run az extension add --name azure-devops` | Install `az` and the extension, sign in, then `skraft publish`. |
| `HEAD is on <branch>, the branch the pull request would merge into` | Switch to a working branch, then `skraft publish`. |
| `HEAD is detached, on no branch to push` | `git switch -c <branch>`, then `skraft publish`. |
| The push fails on a password or a passphrase | Set up an ssh agent or a credential manager: git never prompts during a run. |

Every message: [`skraft publish`](../reference/cli.md).

## Next steps <!-- #next-steps -->

- [Review a pull request](./review-a-pull-request.md)
- [Attach QA evidence](./attach-screenshots.md)
- [Phases — PUBLISH](../reference/phases.md#publish)
- [skraft-config.json — `publish`](../reference/skraft-config.md#publish)
- [Tracking folder and journal](../reference/run-journal.md) —
  `pull-request.md`, `issue-progress.md`, `qa-report.md`.
