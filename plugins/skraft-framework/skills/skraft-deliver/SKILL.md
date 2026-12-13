---
name: skraft-deliver
description: Use when the developer asks to deliver one story on the architecture merged for it, or without one, or to resume a delivery left waiting (`/skraft-deliver <issue number>`). Starts the delivery run of the skraft engine and conducts it to its pull request. Not for designing an architecture (the skraft-design skill), nor for refining a backlog (the skraft-backlog plugin).
---

# skraft deliver

The skraft engine runs the delivery and decides every step: the architecture it reads on the base
branch, the light design when the story has none, the acceptance tests, their review, the code,
its review, the pull request. You start or resume the run, start the agents it lists and relay
its questions. You write no code, no test and no file under `docs/`.

## 1. The story

A delivery takes one number: the issue of the story (`issue`). Take it from the developer; never
invent one, never pick one from the code host. None given: ask which with the host's question
tool, and say nothing else.

To resume the delivery this working copy already runs, skip the start and go to *The loop*.

## 2. The start

When the host lists the `skraft_deliver` tool, use the skraft tools and never `node`:
`skraft_deliver` with `{ issue }`, then `skraft_next`. Pass `workspace`, the absolute path of the
root of the working copy, to every skraft tool call. A tool whose description names another agent
is that agent's: hand it the story and stop. When a skraft tool refuses, tell the developer its
refusal and stop: never run a `node` command in its place.

Only when the host lists no `skraft_deliver` tool, `<cli>` below is
`node "<plugin folder>/engine/drivers/cli/skraft.mjs"`, the plugin folder being the one this skill
sits in. Run it from the root of the working copy: `<cli> deliver --issue <number>`, then
`<cli> next`. Never type `skraft`: the developer may, you do not, and never search the disk for
the plugin folder.

Act on what the start answers:

- `ready`: go to *The loop*.
- `refused` or `blocked`: tell the developer the code and the reason, and stop. Never create the
  branch, the tracking folder or `.active-slug` yourself.

## 3. The loop

Act on the status of each answer of `skraft_next` or `<cli> next`, and only on it:

- `dispatch`, or `refused` with the code `not-recorded`: for each listed agent, one after the
  other, start that custom agent as a subagent with exactly its `prompt:` text, on its model
  when the subagent tool takes one, and wait for its final message; write that message,
  unchanged, to its `reply:` file. Then do what `then` names and act on what it answers. An
  agent the host cannot start: say which, and stop; never start another in its place.
- `waiting`: follow *The questions*; after a successful record, do what `then` names in the same
  workspace.
- `done`: tell the developer the pull request of the delivery, or that nothing was published when
  they refused publication. Never merge it, never mark it ready yourself.
- `refused` with the code `configuration-incomplete`: settle the configuration with the
  `skraft-init` skill, then go on with `skraft_next` or `<cli> next`.
- `blocked` or any other `refused`: relay the status, the code and the reason, and stop.

## 4. The questions

1. Read the pending question: `skraft_status` in the same workspace, else
   `<cli> status --json`.
2. Ask the EXACT text and options of the engine with the offered native `ask_user`,
   `askQuestions` or `AskUserQuestion` tool. Request a refusal reason through that tool when the
   question requires one.
3. Missing native tool or dismissal: report the concrete blocker, leave the run paused, record
   nothing. Never infer an answer, never choose `KEEP`, `REDESIGN`, `RESUME`, `CONTINUE`,
   `APPROVED`, `DESIGN` or `STOP` for the developer, never replace the tool with ordinary prose.
4. Relay ONLY the returned reply: `skraft_answer { key, answer, reason?, workspace }`, else
   `<cli> decide <key> "<answer>" [--reason "<reason>"]`; when the terminal cannot take the
   developer's consent, report that blocker and ask them to run the line themselves.
5. After a successful record: `skraft_next` in the same workspace, else what `then` names.

When the delivery waits for a design, the developer designs the story with the skraft-design
skill and merges its pull request before answering `RESUME`; do not start that design yourself.

## 5. In CI

When your task says `with mode ci`, a CI workflow runs you and no person reads your session:

- Start with `mode: "ci"` added to the `skraft_deliver` arguments, else `--mode ci` added to
  `<cli> deliver`.
- At `waiting`, report the status, the code and the reason of the answer, and stop: the engine
  asks the question in a comment and a reply resumes the run in a new job. Never ask a person,
  never relay an answer, never call `skraft_answer`, `skraft_draft` or `<cli> decide`.
- When your task says to resume the active delivery, skip the start and go to *The loop*.

Start an agent only as a `dispatch` step lists it. Never run a skraft command or tool no step
named except the ones this skill names, and never write or edit a file under
`.copilot-tracking/` other than a `reply:` file the current step lists.
