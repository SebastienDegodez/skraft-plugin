# The MCP agent loop: conducting it, and hardening it

The loop (`drivers/cli/agent-loop.mjs`, `loop-agent-runner.mjs`) hands each dispatch to the
model that conducts the session, and takes the replies back on `record`. It exists for a host
that can neither start agents nor hold a dialog. Until the standalone plugins get native
drivers, it is also what runs on Claude Code and Copilot.

## If you are the conductor

Each answer of `start`, `next` or `record` carries `status`, `dispatches` and `then`. Do exactly
this, nothing else:

1. For each entry of `dispatches`, start `dispatches[].agent` under its plugin
   (`skraft-design:design-solution-researcher`, never a same-named agent of another plugin),
   with `dispatches[].prompt` unchanged. Do not do its work yourself.
2. Save that agent's last message, unchanged, to `dispatches[].reply`. Do not add, fix or
   append anything, the token included: a reply without its token means the agent did not read
   its brief, and that is the engine's to judge.
3. Call what `then` names.
4. `status: waiting` on a human question: show its exact text and options in the native
   question tool, ask a refusal for its reason, and relay the reply as given, free text
   included. A dismissed dialog: leave the run paused, record nothing.
5. `status: waiting` with `code: unforeseen`: this is your judgment as the host, not the
   person's. Read the incident log, choose one offered action, report the observed model and
   cost with its unit. Do not open a dialog.
6. Something you cannot do (no native question tool, the agent cannot be started): report the
   blocker with its code and leave the run paused.

## Guardrails the loop should add

| Today | Change |
| --- | --- |
| `dispatches[].agent` is the bare file id | write the plugin-qualified name the host must start |
| a reply without its token becomes `unforeseen` / `agent-failed` / owner `unknown` | refuse in `record` with a dedicated code and a fixed reason: "the reply must be the dispatched agent's last message, unchanged" |
| an `unforeseen` outcome also carries the human-question guidance | one guidance per question kind |
| a reply that matches no option is dropped by the conductor | the guidance says every reply is relayed; the engine judges it |

Each change is an engine change: write it in `plugins/skraft-design/engine`, then
`npm run standalone:sync` and `npm run standalone:check`.
