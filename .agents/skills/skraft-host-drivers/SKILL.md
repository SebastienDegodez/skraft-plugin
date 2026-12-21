---
name: skraft-host-drivers
description: 'Use when changing how a skraft engine starts subagents or puts a question to a person on a host, in the skraft-plugin repository: the Claude Code mod driver ($.agent.spawn, $.ui.ask, $.session.send), the Copilot dynamic-workflow driver (ctx.agent, ctx.session.ui, ctx.pause), or the MCP agent-loop fallback (next / record) that the standalone skraft-design and skraft-deliver plugins use today. Also use when a run stopped on a reply without its token, the wrong agent was dispatched, a human answer (an option or free text) never reached the engine or the subagent, or an unforeseen incident was put to a person, and before porting a native driver into the standalone plugins. Not for engine domain rules, review lenses, Vally evals or forge writes.'
---

# skraft host drivers: the code dispatches and asks, a model never relays

A skraft run needs two things from its host: start an agent with an exact prompt and get its
exact reply (`AgentRunner`), and put one exact question to a person and get their exact answer
(`HumanInteraction`). Both ports live in `engine/application/ports/`. A driver implements them;
the engine never changes for a host. Give both jobs to code: a model placed between the engine
and an agent, or between the engine and a person, rewrites what passes through it.

## Choose the driver by host

| Host | Driver | Agents | Human questions |
| --- | --- | --- | --- |
| Claude Code | `drivers/claude-mod/` (the mod module) | `$.agent.spawn` with `<plugin>:<agent>` | `$.ui.ask` |
| Copilot CLI | `drivers/copilot-workflow/` (dynamic workflow) | `ctx.agent`, agents declared by the workflow | `ctx.session.ui` (`select`, `input`, `confirm`) |
| No dialog: CI, `autopilot`, a dismissed dialog | the same driver | the same | `ctx.pause(key)` or the CI comment, then resume |
| VS Code without the Copilot SDK | `drivers/cli/` agent loop | the conducting model, by MCP | the conducting model, by MCP |

The agent loop is the fallback for a host that can neither start agents nor hold a dialog
(`drivers/cli/agent-loop.mjs` says so itself). Never make it the default of a host that has a
native driver. The framework plugin already ships both native drivers; the standalone plugins
ship only `drivers/cli/`.

## Human questions, put by code

- Show the engine's question text and its options exactly as `Question` holds them. Never let a
  model word them.
- Free text is an answer, not an error. On Claude Code it is the dialog's Other; on Copilot add
  an explicit option that opens `ui.input`. Record it as given, with its kind (option or free
  text), and pass it to the subagent verbatim: the subagent, not the driver, interprets it.
- A refusal asks for its reason next. A dismissed or failed dialog is no answer: `ask` returns
  `null` and the run waits for `decide`. Fail closed; never default to the first option.
- Check the host before opening a dialog (`capabilities.ui.elicitation === true` on Copilot; a
  rejecting `$.ui.ask` on Claude Code under `-p`). Without one, pause on the question's key.
- An `unforeseen` question is the host session's judgment (`by: 'host-llm'`), never a person's,
  and a human question never accepts `host-llm`. Keep the two paths apart in code and in every
  message the engine writes.
- Journal the provenance the driver can vouch for: `host` for a dialog the code opened,
  `host-confirmed` for a consent, `decide` for an answer that came back after a pause.

## Free text to an agent working in the background

- **Claude Code:** keep the `agentId` from `$.agent.spawn`, collect its answer from
  `turn.complete` (buffer answers that arrive before anyone waits), then
  `$.session.send({ to: { agentId }, text })`. A finished background agent resumes with its own
  context (measured on 2.1.353). Register the next wait before sending.
- **Copilot CLI:** a `ctx.agent` call cannot be written to while it runs. End the agent's turn
  on a structured question (`schema`), ask, then dispatch again with the question, the agent's
  own notes and the answer. Wrap the dialog in `ctx.step(key)` so a resumed run never asks twice.

## Changing the rule: one pull request, all of it

The repository decided the opposite so far: `AGENTS.md` ("Human pipeline questions use native
chat … Trust the model's relay") and `docs/v2/standalone-plugins.md` ("Claude Code and Copilot
use the same MCP handover loop"). On Claude Code `$.ui.ask` is the native `AskUserQuestion`
dialog; on Copilot the developer accepted the `session.ui` dialog in place of the chat question
(2026-12-21). A change that moves questions or dispatch into code carries, in the same pull
request:

1. Those two passages rewritten to the new rule, with the fallback kept for VS Code and CI.
2. Every host behaviour it relies on measured: a check in `eng/host-probe/` and a row in
   `docs/v2/host-verification.md` naming the host version. Claude Code's `$.session.send` to a
   finished background agent is not in that file yet; Copilot's `session.ui` from a workflow is
   (`select-`, `input-`, `confirm-joined-session-from-workflow`: pass; `confirm-in-autopilot`:
   inconclusive).
3. The driver rules kept: one file imports the SDK; a driver never imports another; nothing
   throws on the run path; messages fixed by code; the directory read live, never
   `process.cwd()` at load.
4. For the standalone plugins: change `plugins/skraft-design/engine` only, then
   `npm run standalone:sync` and `npm run standalone:check` (`scripts/standalone-engine.json`
   says what is not copied).
5. Tests: drivers on a simulated host (`tests/skraft-framework/integration/claude-mod/` is the
   model), `claude plugin test` on a copy, and a visual run on both hosts before saying done.

## While the agent loop is still what runs

If you conduct an MCP loop yourself, you are the weak link: follow `references/agent-loop.md`
to the letter (dispatch only `dispatches[].agent` under its plugin name, the exact `prompt`, the
agent's last message saved unchanged, never your own reply, never a question you were told is
not human).

## References

- `references/claude-code-mod.md`: `$` calls, measured behaviour, the proof-of-concept module.
- `references/copilot-workflow.md`: SDK surface, `session.ui`, `pause` and resume, the
  proof-of-concept extension, what is still unmeasured.
- `references/agent-loop.md`: the conductor's discipline and the loop's guardrails to add.
