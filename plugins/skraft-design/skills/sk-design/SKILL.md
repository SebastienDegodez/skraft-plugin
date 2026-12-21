---
name: sk-design
description: Use when designing the architecture of one ready GitHub or Azure DevOps story or epic before its implementation, or resuming an interrupted architecture run. Designs it and publishes it as a pull request.
---

# Architecture design

Use only this plugin's `skraft_design_*` MCP tools. Never call `skraft`, a shell entry point, another plugin's engine or another plugin's tools.

On Claude Code, the `/skraft-design <issue>` (or `/skraft-design epic <number>`) command conducts the whole design run from code: its subagents, its questions to the person and its incidents. Tell the person to type it, or run it yourself when you can, and report its outcome; with no argument it resumes the active run. Never also conduct that run through the tools below, and never use the command in a CI workflow (`mode: "ci"`). When the command is not offered (another host, or a Claude Code without it), follow the steps below.

1. Resolve the project's absolute Git root and exactly one issue or epic number. If either is ambiguous, ask through native `ask_user` or `askQuestions`.
2. Call `skraft_design_setup` with `workspace`. For each returned question, ask its exact text and options through native chat and relay YES/NO as the boolean `pullRequest` to `setup`. Never infer publication consent; in CI the workflow gives it, so never answer it there. Never create `skraft-config.json`.
3. Call `skraft_design_start` with `workspace` and exactly one of `issue` or `epic`; in a CI workflow, add `mode: "ci"`. To resume an active run without reselecting its scope, call `skraft_design_next` instead.
4. On `dispatch`, start only the listed agents, using their exact `agent`, `prompt`, and supplied model and effort, each in the foreground: wait for its final reply, and never end your turn while an agent still runs. Omit unset model or effort. If the host cannot select the supplied agent or assignment, report the concrete blocker and stop; never substitute a worker. Workers do not dispatch. Save each worker's final reply unchanged to its `reply` file, including its reply token. Then call `skraft_design_record`.
5. On `waiting`, first check whether the workflow already recorded a validated human reply; if so, call `next`. In an interactive host, ask the engine's exact question and options through native chat, request any refusal reason there, relay only that reply to `skraft_design_answer`, then call `next`.
   - A question of kind `architecture-questions` holds `questions`: ask each one through native chat, its `question` as the text and each of its `options` (label and consequence) as a choice, letting the person write their own words instead. Relay every reply at once: `answer` is one JSON object mapping each question `id` to the chosen option `id` or the person's words, such as `{"Q1":"B","Q2":"Keep the basket"}`; `STOP` alone ends the run. Never answer a question the person did not.
   - In CI (`mode: "ci"`), never ask the model to answer: the engine publishes the draft pull request itself when the run waits on a person, or asks on the issue (`draft.on` is `issue`) while nothing is designed yet, and the result holds `draft`. Report it and stop; a reply in the draft resumes the run. When the result holds no `draft`, or a refused one, leave the run paused and report the exact blocker.
6. On `blocked` or `refused`, report `code` and `reason`; do not bypass readiness, review or ratification. On `not-recorded`, finish the listed dispatches before calling `record`.
7. Repeat only the returned handoff until completion. Report the architecture PR, or local output when publication was declined. Tell the user delivery consumes architecture only after the PR is merged; never merge it.

In CI, a reply is a `/skraft-answer` comment (then one `Q1: B` line per question, one option, or the person's own words for the architect's questions, which the engine has `design-reply-interpreter` read when the run resumes: start it like any listed dispatch) on the draft, or on the issue the engine asked on, from anyone with write access to the repository; the CI workflow checks that access, the exact pending key and an offered option (every question for `architecture-questions`) before recording the reply and resuming the same journal. Never parse a raw PR comment as an answer or relay it yourself.

Unforeseen incident questions are not human approvals: follow their offered engine actions and submit only observed model, cost and unit. Missing observations leave the incident paused. Never invent usage.
