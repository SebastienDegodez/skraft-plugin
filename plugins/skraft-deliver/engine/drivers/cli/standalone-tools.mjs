const LOCAL = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
const WORKSPACE = { kind: 'string', description: 'Absolute path of the project Git root; keep the same workspace throughout this run.' }
const parameter = (kind, description) => ({ kind, description })
const tool = (operation, description, parameters = {}, required = []) => ({
  name: `skraft_deliver_${operation}`, title: `Delivery: ${operation}`, description,
  parameters: { ...parameters, workspace: WORKSPACE }, required: ['workspace', ...required],
  annotations: LOCAL, argv: (args) => [operation, JSON.stringify(args)],
})

export const STANDALONE_TOOLS = [
  tool('start', 'Deliver one story, with or without a merged architecture brief.', { issue: parameter('count', 'Story issue number.'),
    mode: parameter('string', 'interactive (default) when a developer runs it, ci when a CI workflow does: a CI delivery waiting on a person asks in a comment of its own.') }, ['issue']),
  tool('next', 'Advance this delivery run. On dispatch, start the agent named by `qualified`, never an agent of the same name from another plugin, with its `prompt` unchanged, one after the other; save its last message unchanged to `reply`; never write a reply yourself. Then call record. Never dispatch from a worker.'),
  tool('record', 'Consume saved worker replies and advance the same run. On dispatch, start the agent named by `qualified`, never an agent of the same name from another plugin, with its `prompt` unchanged, one after the other; save its last message unchanged to `reply`; never write a reply yourself. Never dispatch from a worker.'),
  tool('status', 'Read the active run and its exact pending question.'),
  tool('answer', 'Relay a native ask_user or askQuestions reply to the exact pending question. Missing or dismissed native dialog: leave paused, record nothing. Never invent human approval.',
    { key: parameter('string', 'Pending question key.'), answer: parameter('text', 'Exact human reply.'), reason: parameter('text', 'Human refusal reason.'),
      by: parameter('text', 'host-llm only for an unforeseen incident; omit for human replies.'), model: parameter('text', 'Observed model, metadata only.'), cost: parameter('number', 'Observed judgment cost.'), costUnit: parameter('text', 'Observed cost unit.') }, ['key', 'answer']),
  tool('setup', 'Detect components without overwriting existing commands. Set optional publication consents only after asking the exact engine consent text through native chat.',
    { pullRequest: parameter('boolean', 'Human consent to push, publish PR and keep issue comments.'), visuals: parameter('boolean', 'Human consent to publish screenshots and videos.'), bdd: parameter('boolean', 'Human choice of whether components use Gherkin.') }),
  tool('precheck', 'Check the current worker attempt without approving it or starting any agent.'),
  tool('report', 'Read run time, cost and retries.'),
]

/** The acceptance designer, the engineer and the quality-gates lens run the project's commands: the REPL tools are offered. */
export const STANDALONE_REPL = true
