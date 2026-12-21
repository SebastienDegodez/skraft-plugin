// skraft-design as a Claude Code mod: the pipeline is conducted by code, not by a model on the MCP loop.
//   /sk-design <issue> | epic <number> | status
//   with no argument  the active run resumes
// The run's steps are `engine/drivers/cli/step.mjs` processes; each agent is a subagent started with the
// qualified name and the exact prompt the engine hands over; a person's questions come in `$.ui.ask`.
// The MCP server stays loaded as the agents' toolbox and as the fallback when this command is not offered.
import type { EngineInterface, Register } from 'claude-code'
import { createAnswerBook } from '../engine/drivers/claude-mod/answer-book.mjs'
import { createRunController } from '../engine/drivers/claude-mod/run-controller.mjs'

const NAME = 'skraft-design'
// Not `skraft-design`, which the typeahead turns into the skill of that name, nor `skraft:design`, never served (Claude Code 2.1.353); not `design`, taken elsewhere.
const COMMAND_NAME = 'sk-design'
const COMMAND = {
  name: COMMAND_NAME,
  description: 'Design the architecture of one issue or epic: runs the whole design pipeline from code.',
  argumentHint: '<issue> | epic <number> | status',
}
const UNEXPECTED = `${NAME}: unexpected failure; nothing was started.`

const answers = createAnswerBook()
const controller = createRunController({ name: NAME, command: `/${COMMAND_NAME}`, epic: true })

/** What this event's `$` offers the run: it keeps it after the command answered. */
const sessionOf = ($: EngineInterface) => ({
  stepScript: `${$.plugin.root}/engine/drivers/cli/step.mjs`,
  host: {
    spawn: (args: { prompt: string; subagentType: string; description: string; model?: string }) => $.agent.spawn(args),
    answers,
    ask: (question: string, options: { options: readonly string[]; header: string }) => $.ui.ask(question, options),
    write: (path: string, text: string) => $.fs.write(path, text),
    sessionCostUsd: () => $.session.usage().then((usage) => usage.cost?.usd ?? null, () => null),
  },
  run: (argv: string[], init: { cwd: string; timeoutMs: number; env: Record<string, string> }) => $.process.run(argv, init),
  cwd: () => $.session.cwd(),
  later: (run: () => void) => void $.clock.after(0, run),
  status: (text: string | undefined) => void $.ui.status(text),
  notify: (line: string) => void $.ui.log(line),
})

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register(COMMAND)
    return next(e)
  })

  on('turn.complete', ($, e, next) => {
    answers.complete(e)
    return next(e)
  })

  on('command.run', { command: COMMAND_NAME }, async ($, e) => ({ text: await controller.command(e.args, sessionOf($)) })).catch(() => ({ text: UNEXPECTED }))
}
