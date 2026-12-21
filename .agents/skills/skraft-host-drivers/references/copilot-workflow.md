# Copilot CLI: the dynamic-workflow driver

The framework's driver is `plugins/skraft-framework/engine/drivers/copilot-workflow/`:
`register.mjs` defines the workflows and joins the session, `ctx-agent-runner.mjs` implements
`AgentRunner`, `ctx-human.mjs` implements `HumanInteraction`, and `host-confirmation.mjs` wraps
`session.ui`. `skraft-backlog` uses the same SDK surface (`prd-backlog/register.mjs`,
`workflow.mjs`).

## SDK surface (CLI 1.0.130-1, `copilot-sdk/workflow.d.ts`, `types.d.ts`)

The extension does not ship the SDK: the CLI provides `@github/copilot-sdk/extension` (the
docs spell `@microsoft/copilot-sdk`; skraft's extensions and the user's own import `@github/…`).
The SDK version is the installed CLI's.

| Need | Call | Notes |
| --- | --- | --- |
| Register | `defineWorkflow({ meta, agents?, run })`, `joinSession({ workflows, commands })` | `agents` are workflow-scoped: they never enter the session's catalog, so no other plugin's agent can be picked. A command handler may call `session.workflow.start(name)`. |
| Start an agent | `ctx.agent(prompt, { label, schema?, agent?, model?, timeoutSeconds? })` | Awaited. An ordinary failure resolves `null`, never throws. With `schema`, the parsed JSON. No way to write to it while it runs. |
| Ask a person | `ctx.session.ui.select(message, options)`, `.input(message)`, `.confirm(message)`, `.elicitation(schema)` | Only when `ctx.session.capabilities.ui?.elicitation === true`. `select` / `input` resolve `null` when declined. |
| Pause | `ctx.pause(key)` | One-shot durable checkpoint: the first attempt pauses (aborts); a resumed attempt runs from the start, replays the journal, and passes the key. Main flow only, not inside `parallel` / `pipeline`. |
| Journal | `ctx.step(key, producer)` | Replayed on resume; version the key when its meaning changes. |
| Resume | `session.workflow.resume(runId)` | No arguments resent: the answer must come from disk, the forge or the journal. |

`ctx.session` refuses only starting, resuming or pausing a workflow. Since 1.0.130 it is typed
`JoinedSession`, which extends `CopilotSession` (so `ui` stays).

## Measured (`docs/v2/host-verification.md`, probe 2026-10-30)

| Check | Verdict |
| --- | --- |
| `confirm-from-workflow`, `confirm-joined-session-from-workflow` | pass |
| `select-joined-session-from-workflow` (accepted returns the label, declined `null`) | pass |
| `input-joined-session-from-workflow` (accepted returns the text, declined `null`) | pass |
| `confirm-in-autopilot` | inconclusive |

Proof of concept below, one interactive run on CLI 1.0.130-1 (macOS, 2026-12-21): the workflow
started from the extension's `/skraft-poc` command (offered in the slash-command list) and
completed with 2 subagents for 10.5 credits; the question showed in the `select` dialog, the
free-text option opened `input`, and the re-dispatched researcher cited the typed text verbatim
and recalled its own options from the re-sent question. Add a probe check and a row before a
driver relies on it.

Not measured yet: a question left open for long inside an attempt (does it count against
`timeoutSeconds`?), and the `ctx.pause` path in `autopilot`.

## Today's gap

`register.mjs` passes `dialog: null` to the pipeline workflow, so `ctx-human.mjs` logs the
question and pauses, and the model relays the answer through `skraft_decide`. The code path that
asks through `session.ui` (`host-question.mjs`) exists and is used only when a dialog is
injected. Moving pipeline questions into the dialog means passing the host dialog there, keeping
`ctx.pause` for no elicitation, `autopilot`, a dismissed dialog and long waits (a merge).

## The proof-of-concept extension, trimmed

`skraft-native-poc/.github/extensions/skraft-poc/extension.mjs` (outside the repository):

```js
const askInDialog = (ctx, question) =>
  ctx.step('human-answer-v1', async () => {
    const ui = ctx.session.ui
    const choice = await ui.select(question.question, [...question.options, OTHER, STOP])
    if (choice === null) return null
    if (choice === OTHER) {
      const text = await ui.input('Your answer, passed to the researcher as it is:')
      return text?.trim() ? { kind: 'free', text } : null
    }
    if (choice === STOP) return { kind: 'stop', text: (await ui.input('Why stop?')) ?? '' }
    return { kind: 'option', text: choice }
  })

run: async (ctx) => {
  const question = await ctx.agent(RESEARCHER, { label: 'researcher-question', schema: QUESTION_SCHEMA })
  if (!question) return { status: 'error', reason: 'no question' }
  const answer = ctx.session.capabilities?.ui?.elicitation === true
    ? (await askInDialog(ctx, question)) ?? await askThroughPause(ctx, question)
    : await askThroughPause(ctx, question)
  if (answer.kind === 'stop') return { status: 'stopped', reason: answer.text }
  const brief = await ctx.agent(continued(question, answer), { label: 'researcher-brief', schema: DONE_SCHEMA })
  return brief ? { status: 'done', summary: brief.summary } : { status: 'error', reason: 'no brief' }
}
```

`continued` re-sends the question, the agent's notes and the answer verbatim, labelled
"option" or "free text". A real driver follows the driver rules of `AGENTS.md` instead of the
shortcuts taken here (live directory, fixed messages, one file importing the SDK).
