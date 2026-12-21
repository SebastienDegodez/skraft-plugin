# Claude Code: the mod driver

The framework's driver is `plugins/skraft-framework/engine/drivers/claude-mod/` (its README
lists each file). The mod module is `hooks/skraft-mod.tsx`, the only file that touches `$`. It
has no Node and no `import()`, which is why `domain/` and `application/` must stay free of them.

The `$` API is typed in the file the `plugin-authoring` skill writes when it loads
(`types/claude-code.d.ts`, about 14,000 lines): grep it for the call at hand.

## The calls a driver needs

| Need | Call | Notes |
| --- | --- | --- |
| Start an agent | `$.agent.spawn({ prompt, description?, subagentType?, model?, name? })` | Background. Resolves `{ model, agentId }` once started, or `{ deny }`. `agentId` is typed optional: guard it. `subagentType` is `<plugin>:<agent>` for a plugin agent. No `effort` field (the driver sets it on `turn.step`; see the claude-mod README). |
| Its answer | `on('turn.complete', …)`, `e.agentId`, `e.answer` | The answer can arrive before anyone waits: buffer it by `agentId`. |
| Ask a person | `$.ui.ask(question, { options, header, multiSelect? })` | 2 to 4 options; Other gives free text; resolves the label or the typed text (compare with the labels exactly); rejects when dismissed and under `-p`. |
| Send to a running or resting agent | `$.session.send({ to: { agentId }, text })` | Resolves `{ isDelivered }` or `{ isDelivered: false, reason }`. A finished background agent resumes with its own context. |
| Show progress | `$.ui.open` + a `ui.render` hook on `Pane`; `$.ui.status`; `$.ui.toast` | State in `atom` / `update` / `read`, declared in the plugin's `types/index.d.ts`. |
| A command | `$.command.register` at `session.start`, answered by `command.run` | Return `{ text }` at once and let the run continue: a hook has a time budget. |

## Measured on Claude Code 2.1.353 (macOS, 2026-12-21)

Proof of concept `skraft-poc`, one run:

- `$.agent.spawn` started a background `general-purpose` agent; its question came back through
  `turn.complete` with its `agentId`.
- `$.ui.ask` showed the question in the native dialog; the person typed "Ceci est un test"
  under Other and the call resolved that text.
- `$.session.send({ to: { agentId } })` to the finished agent was delivered and resumed it: its
  next answer cited its own earlier options, so its context was kept, and cited the free text
  verbatim.
- No tool was used by the agent; nothing was copied by the session's model.

Add these to `docs/v2/host-verification.md`, with a probe in `eng/host-probe/`, before a driver
relies on them.

## The proof-of-concept module, trimmed

```tsx
const answers: Record<string, string> = {}
const waiting: Record<string, (answer: string) => void> = {}
const answerOf = (agentId: string) => new Promise<string>(resolve => {
  const answer = answers[agentId]
  if (answer !== undefined) { delete answers[agentId]; resolve(answer); return }
  waiting[agentId] = resolve
})

on('turn.complete', ($, e, next) => {
  const agentId = e.agentId
  if (agentId && waiting[agentId]) { const r = waiting[agentId]; delete waiting[agentId]; r(e.answer) }
  else if (agentId) answers[agentId] = e.answer
  return next(e)
})

const conduct = async (engine: EngineInterface) => {
  const spawned = await engine.agent.spawn({ prompt: RESEARCHER, description: 'researcher' })
  if ('deny' in spawned || !spawned.agentId) return
  const agentId = spawned.agentId
  const question = lastJson(await answerOf(agentId))          // { question, options, notes }
  let reply: string
  try {
    reply = await engine.ui.ask(question.question, { options: [...question.options, STOP], header: 'skraft' })
  } catch { return /* dismissed: the run waits for decide */ }
  const kind = question.options.includes(reply) ? 'option' : 'free text'
  const next = answerOf(agentId)                                // register before sending
  const sent = await engine.session.send({ to: { agentId }, text: verbatim(kind, reply) })
  if (!sent.isDelivered) return
  const brief = lastJson(await next)
}
```

A real driver replaces `RESEARCHER` with `dispatch.prompt`, the JSON convention with the
engine's own reply contract, and `ui.ask` with `dialog-human.mjs` (refusal reason, instruction
shown back, at most three rounds).
