---
name: skraft-design
description: Use when the developer asks to design the architecture of one story, or of the open stories of an epic, before any code is written, or to resume an architecture design left waiting (`/skraft-design <issue number>`). Starts the design run of the skraft engine and conducts it to its architecture pull request. Not for delivering a story, nor for refining a backlog (the skraft-backlog plugin).
---

# skraft design

The skraft engine runs the design and decides every step: the research, the architect's passes,
their review, the ratification of the decision records, the pull request. You start or resume
the run, start the agents it lists and relay its questions. You design nothing and write no file
under `docs/`.

## 1. The scope

A design takes one number: the issue of a story (`issue`), or an epic whose open stories it
designs (`epic`). Take it from the developer; never invent one, never pick one from the code
host. Neither or both given: ask which with the host's question tool, and say nothing else.

To resume the design this working copy already runs, skip the start and go to *The loop*.

## 2. The start

When the host lists the `skraft_design` tool, use the skraft tools and never `node`:
`skraft_design` with `{ issue }` or `{ epic }`, then `skraft_next`. Pass `workspace`, the
absolute path of the root of the working copy, to every skraft tool call. A tool whose
description names another agent is that agent's: hand it the scope and stop. When a skraft tool
refuses, tell the developer its refusal and stop: never run a `node` command in its place.

Only when the host lists no `skraft_design` tool, `<cli>` below is
`node "<plugin folder>/engine/drivers/cli/skraft.mjs"`, the plugin folder being the one this skill
sits in. Run it from the root of the working copy: `<cli> design --issue <number>` or
`<cli> design --epic <number>`, then `<cli> next`. Never type `skraft`: the developer may, you
do not, and never search the disk for the plugin folder.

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
- `done`: tell the developer the pull request of the design, or that nothing was published when
  they refused publication. Say that a delivery reads this architecture only once that pull
  request is merged. Never merge it, never mark it ready yourself.
- `refused` with the code `configuration-incomplete`: settle the configuration with the
  `skraft-init` skill, handing it the reason, then go on with `skraft_next` or `<cli> next`.
- `blocked` or any other `refused`: relay the status, the code and the reason, and stop.

## 4. The questions

1. Read the pending question: `skraft_status` in the same workspace, else
   `<cli> status --json`.
2. Ask the EXACT text and options of the engine with the offered native `ask_user`,
   `askQuestions` or `AskUserQuestion` tool. Request a refusal reason through that tool when the
   question requires one.
3. Missing native tool or dismissal: report the concrete blocker, leave the run paused, record
   nothing. Never infer an answer, never choose `REFRESH`, `CONTINUE` or `STOP` for the
   developer, never replace the tool with ordinary prose.
4. Relay ONLY the returned reply: `skraft_answer { key, answer, reason?, workspace }`, else
   `<cli> decide <key> "<answer>" [--reason "<reason>"]`; when the terminal cannot take the
   developer's consent, report that blocker and ask them to run the line themselves.
5. After a successful record: `skraft_next` in the same workspace, else what `then` names.

While the run waits on the stories its architect cannot design, the developer may want others to
read what is designed so far. Only when they ask for it: `skraft_draft`, else `<cli> draft`. It
opens or updates a draft pull request and answers no question: the question still waits, ask
it. A refusal of the draft is told with its reason; the run stays paused.

## 5. In CI

When your task says `with mode ci`, a CI workflow runs you and no person reads your session:

- Start with `mode: "ci"` added to the `skraft_design` arguments, else `--mode ci` added to
  `<cli> design`.
- At `waiting`, report the status, the code and the reason of the answer, and stop: the engine
  asks the question in a comment and a reply resumes the run in a new job. Never ask a person,
  never relay an answer, never call `skraft_answer`, `skraft_draft` or `<cli> decide`.
- When your task says to resume the active design, skip the start and go to *The loop*.

Start an agent only as a `dispatch` step lists it. Never run a skraft command or tool no step
named except the ones this skill names, and never write or edit a file under
`.copilot-tracking/` other than a `reply:` file the current step lists.
