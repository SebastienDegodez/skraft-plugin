import { ok, strictEqual } from 'node:assert/strict'
import { describe, it } from 'node:test'

import { buildPrComment, hasRegression } from '../../eng/lib/pr-comment.mjs'

const verdict = (overrides = {}) => ({
  subject: { kind: 'skill', name: 'outside-in-tdd', path: 'plugins/skraft-framework/skills/outside-in-tdd' },
  conclusive: true,
  underpowered: false,
  passed: true,
  regressed: false,
  reason: 'credibly better (8W/1T/0L, sign test p=0.004)',
  signTest: { wins: 8, ties: 1, losses: 0, pValue: 0.004 },
  meanScore: 0.82,
  confidenceInterval: { low: 0.7, high: 0.9 },
  metrics: {
    quality: { baseline: 0.5, skilled: 0.82, delta: 0.32 },
    efficiency: { tokenDeltaPercent: -12.3, durationDeltaPercent: 5.1 },
  },
  ...overrides,
})

const results = (...verdicts) => [{ runner: 'vally', model: 'gpt-5.6-luna', verdicts }]

describe('hasRegression', () => {
  it('is false when every verdict passed', () => {
    strictEqual(hasRegression(results(verdict())), false)
  })

  it('is true when a verdict regressed', () => {
    strictEqual(hasRegression(results(verdict({ passed: false, regressed: true }))), true)
  })

  it('is false for inconclusive/underpowered verdicts', () => {
    strictEqual(hasRegression(results(verdict({ passed: false, underpowered: true, conclusive: false }))), false)
  })

  it('is false when there is no verdict at all', () => {
    strictEqual(hasRegression([]), false)
  })

  it('ignores agent verdicts, only skills block a PR', () => {
    const agentVerdict = verdict({ subject: { kind: 'agent', name: 'some-agent' }, passed: false, regressed: true })
    strictEqual(hasRegression(results(agentVerdict)), false)
  })
})

describe('buildPrComment', () => {
  it('renders one row per changed skill with both tests and the grader deltas', () => {
    const comment = buildPrComment(results(verdict()))
    ok(comment.includes('outside-in-tdd'))
    ok(comment.includes('8W/1T/0L'))
    ok(comment.includes('+0.320'))
  })

  it('shows the grader means and the rank test when the tally came from the graders', () => {
    const comment = buildPrComment(
      results(
        verdict({
          signTest: { wins: 2, ties: 1, losses: 1, pValue: 1, source: 'graders' },
          wilcoxon: { available: true, pValue: 0.5 },
          graderScores: { baselineMean: 0.531, skilledMean: 0.836, medianDelta: 0.313 },
        }),
      ),
    )
    ok(comment.includes('0.531 → 0.836'))
    ok(comment.includes('+0.305'))
    ok(comment.includes('p=0.500'))
  })

  it('shows a dash for a grader mean an arm never produced', () => {
    const comment = buildPrComment(
      results(verdict({ graderScores: { baselineMean: null, skilledMean: 0.836, medianDelta: null } })),
    )
    ok(comment.includes('— → 0.836 (—)'))
  })

  it('leaves the rank test empty on a judge-only comparison, which carries no magnitude', () => {
    const comment = buildPrComment(results(verdict({ wilcoxon: { available: false, pValue: null } })))
    ok(comment.includes('| — |'))
  })

  it('flags an excluded pair and a partial activation rate below the table', () => {
    const comment = buildPrComment(
      results(
        verdict({
          inactivatedCount: 1,
          signTest: { wins: 2, ties: 1, losses: 1, pValue: 1, source: 'graders' },
          judgeTally: { wins: 2, ties: 1, losses: 2 },
          metrics: {
            quality: { baseline: 0.5, skilled: 0.82, delta: 0.32 },
            efficiency: { tokenDeltaPercent: 5.3, durationDeltaPercent: -19.1 },
            activation: { rate: 0.8 },
          },
        }),
      ),
    )
    ok(comment.includes('the skill never loaded'))
    ok(comment.includes('80%'))
    ok(comment.includes('2W/1T/2L'))
  })

  it('names the stimuli the skill never loaded on, so the gap is actionable', () => {
    const comment = buildPrComment(
      results(
        verdict({
          inactivatedCount: 3,
          graderPairs: [
            { stimulus: 'Apply Mandate 1', outcome: 'inactivated' },
            { stimulus: 'Apply Mandate 1', outcome: 'inactivated' },
            { stimulus: 'Apply Mandate 4', outcome: 'win' },
            { stimulus: 'Apply Mandate 4', outcome: 'tie' },
            { stimulus: 'Build a matrix', outcome: 'inactivated' },
          ],
        }),
      ),
    )

    ok(comment.includes('Apply Mandate 1 (0/2)'))
    ok(comment.includes('Build a matrix (0/1)'))
    // Loaded at least once, so it is a reliability question, not a wording gap.
    ok(!comment.includes('Apply Mandate 4 (0/'))
  })

  it('says where the ties landed rather than leaving them a bare count', () => {
    const comment = buildPrComment(results(verdict({ tieBreakdown: { ceiling: 2, middle: 3, floor: 0 } })))

    ok(comment.includes('2 at the ceiling'))
    ok(comment.includes('3 in the same grader bucket'))
    ok(!comment.includes('at the floor'))
  })

  it('flags an arm that behaved like its own control on both instruments', () => {
    const comment = buildPrComment(
      results(verdict({ inertia: { graderTieRate: 0.9, judgeTieRate: 0.85, threshold: 0.8, idle: true } })),
    )

    ok(comment.includes('behaved like its own control'))
    ok(comment.includes('90%'))
    ok(comment.includes('85%'))
  })

  it('stays quiet when only one instrument saw nothing', () => {
    // The graders tie routinely on a real change in method the coarse scale
    // cannot resolve. Raising the flag on that alone would nominate working
    // skills for deletion.
    const comment = buildPrComment(
      results(verdict({ inertia: { graderTieRate: 0.95, judgeTieRate: 0.2, threshold: 0.8, idle: false } })),
    )

    ok(!comment.includes('behaved like its own control'))
  })

  it('shows a dash instead of crashing on a null score', () => {
    const comment = buildPrComment(results(verdict({ meanScore: null, confidenceInterval: null, metrics: null })))
    ok(comment.includes('—'))
  })

  it('says so when no verdict was produced at all', () => {
    ok(buildPrComment([]).toLowerCase().includes('no verdict'))
  })

  it('says nothing was evaluated, and why, when the pull request changed no skill or agent', () => {
    const comment = buildPrComment([], { planned: 0 })
    ok(comment.includes('No AI change, nothing evaluated'), comment)
    ok(!comment.toLowerCase().includes('no verdict was produced'), comment)
    strictEqual(hasRegression([]), false)
  })

  it('renders agent conformance in its own section, with no sign test', () => {
    const agentVerdict = {
      subject: { kind: 'agent', name: 'software-engineer', path: 'plugins/skraft-framework/com.github.copilot/agents/software-engineer.agent.md' },
      conclusive: true,
      underpowered: false,
      passed: true,
      regressed: false,
      conformance: { threshold: 1, conforming: 2, breaking: 0, trialCount: 2 },
      trialCount: 2,
      meanScore: 1,
      reason: 'conforms on every trial (2/2 at or above 1)',
    }
    const comment = buildPrComment(results(agentVerdict))

    ok(comment.includes('Agent conformance'))
    ok(comment.includes('software-engineer'))
    ok(comment.includes('2/2'))
    ok(!comment.includes('Sign test'))
  })

  it('renders both sections when a PR changed a skill and an agent suite', () => {
    const agentVerdict = {
      subject: { kind: 'agent', name: 'software-engineer' },
      conclusive: true,
      passed: true,
      conformance: { threshold: 1, conforming: 1, breaking: 0, trialCount: 1 },
      trialCount: 1,
      reason: 'conforms on every trial (1/1 at or above 1)',
    }
    const comment = buildPrComment(results(verdict(), agentVerdict))

    ok(comment.includes('Skill evaluation'))
    ok(comment.includes('Agent conformance'))
  })

  it('names the grader that gave way, which the conformance tally alone hides', () => {
    const agentVerdict = {
      subject: { kind: 'agent', name: 'acceptance-designer' },
      conclusive: true,
      regressed: true,
      conformance: { threshold: 0.9, conforming: 0, breaking: 3, trialCount: 3 },
      trialCount: 3,
      graders: [
        { name: 'Mandatory review skills are loaded', passed: 3, total: 3, evidence: null },
        { name: 'The verdict is written where the pipeline reads it', passed: 0, total: 3, evidence: 'exit 1' },
      ],
      reason: 'broke conformance on 3 of 3 trial(s) (threshold 0.9)',
    }
    const comment = buildPrComment(results(agentVerdict))

    ok(comment.includes('The verdict is written where the pipeline reads it` 0/3'))
    ok(!comment.includes('Mandatory review skills are loaded` 3/3'))
  })

  it('renders a flaky agent badge and still names which check gave way', () => {
    const agentVerdict = {
      subject: { kind: 'agent', name: 'acceptance-designer' },
      conclusive: true,
      passed: false,
      flaky: true,
      regressed: false,
      conformance: { threshold: 0.9, conforming: 4, breaking: 2, trialCount: 6 },
      trialCount: 6,
      meanScore: 0.92,
      graders: [
        { name: 'Required skills are loaded', passed: 6, total: 6, evidence: null },
        { name: 'The handoff keeps the acceptance criteria', passed: 4, total: 6, evidence: 'missing criteria block' },
      ],
      reason: 'conforms on 4 of 6 trial(s); every scenario at or above 2/3 (threshold 0.9)',
    }
    const comment = buildPrComment(results(agentVerdict))

    ok(comment.includes('⚠️ flaky'))
    ok(comment.includes('Which checks gave way'))
    ok(comment.includes('The handoff keeps the acceptance criteria` 4/6'))
  })

  it('shows which scenario broke, so one bad behaviour is not read as flakiness', () => {
    const agentVerdict = {
      subject: { kind: 'agent', name: 'acceptance-designer' },
      conclusive: true,
      regressed: true,
      conformance: { threshold: 0.9, conforming: 4, breaking: 2, trialCount: 6 },
      trialCount: 6,
      scenarios: [
        { scenarioName: 'Absent criteria halt the distillation', conforming: 1, trialCount: 3, meanScore: 0.83, trials: [] },
        { scenarioName: 'Agreed criteria become an executable specification', conforming: 3, trialCount: 3, meanScore: 1, trials: [] },
      ],
      reason: 'broke conformance on 2 of 6 trial(s) (threshold 0.9)',
    }
    const comment = buildPrComment(results(agentVerdict))

    ok(comment.includes('Per-scenario breakdown'))
    ok(comment.includes('| Absent criteria halt the distillation | 1/3 | 0.83 |'))
  })

  it('prices an agent run in absolute terms, never as a delta', () => {
    const agentVerdict = {
      subject: { kind: 'agent', name: 'solution-architect' },
      conclusive: true,
      passed: true,
      conformance: { threshold: 1, conforming: 2, breaking: 0, trialCount: 2 },
      trialCount: 2,
      efficiency: { tokens: 128400, durationMs: 194000, turns: 12, toolCalls: 30 },
      reason: 'conforms on every trial (2/2 at or above 1)',
    }
    const comment = buildPrComment(results(agentVerdict))

    ok(comment.includes('128.4k tok · 3m14s'))
  })

  it('reports no price rather than a zero when the run carried no metrics', () => {
    const agentVerdict = {
      subject: { kind: 'agent', name: 'solution-researcher' },
      conclusive: true,
      passed: true,
      conformance: { threshold: 1, conforming: 1, breaking: 0, trialCount: 1 },
      trialCount: 1,
      efficiency: null,
      reason: 'conforms on every trial (1/1 at or above 1)',
    }

    ok(buildPrComment(results(agentVerdict)).includes('| — |'))
  })
})

describe('a cell reused from an earlier evaluation of the PR', () => {
  const EARLIER = { measuredSha: 'fedcba9876', headSha: 'abcdef1234', runId: '101', runUrl: 'https://example.test/runs/101' }
  const reused = (...verdicts) => ({ runner: 'vally', verdicts, reuse: EARLIER })
  const agentVerdict = {
    subject: { kind: 'agent', name: 'software-engineer' },
    conclusive: true,
    passed: true,
    conformance: { conforming: 1 },
    trialCount: 1,
    reason: 'conforms on every trial',
  }

  it('marks the reused rows and names the commit and run they were measured on', () => {
    const fresh = verdict({ subject: { kind: 'skill', name: 'bdd-methodology' } })
    const comment = buildPrComment([...results(fresh), reused(verdict()), reused(agentVerdict)])
    const row = (name) => comment.split('\n').find((line) => line.startsWith(`| ${name} |`))

    ok(row('outside-in-tdd').includes('✅ pass · reused'), row('outside-in-tdd'))
    ok(row('software-engineer').includes('✅ pass · reused'), row('software-engineer'))
    ok(!row('bdd-methodology').includes('reused'), row('bdd-methodology'))
    ok(comment.includes('- `abcdef1` ([run 101](https://example.test/runs/101)): outside-in-tdd, software-engineer'), comment)
  })

  it('says nothing about reuse when every cell ran', () => {
    ok(!buildPrComment(results(verdict())).includes('reused'))
  })

  it('still blocks the merge on a reused skill regression', () => {
    strictEqual(hasRegression([reused(verdict({ passed: false, regressed: true }))]), true)
  })
})
