#!/usr/bin/env node
// What a run of this scenario must show whatever the model wrote: read from its journal and its
// commits, never judged by a model.
//   node check-run.mjs <working copy of the run> [--parallel]
// --parallel: the acceptance designers of the first round must also overlap in time.
// Exit: 0 every check holds, 1 one fails.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ORDER = ['orders', 'billing', 'shop-web']
const BACKS = ORDER.slice(0, 2)
const CRITERIA = { 'AC-1': 'orders', 'AC-2': 'orders', 'AC-3': 'billing', 'AC-4': 'shop-web' }

const [folder, ...flags] = process.argv.slice(2)
const cwd = resolve(folder)
const tracking = join(cwd, '.copilot-tracking/skraft-plans/issue-42')
const events = readFileSync(join(tracking, 'events.jsonl'), 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })

const designs = events.filter((event) => event.step === 'distill' && event.type === 'step.started')
const recorded = events.filter((event) => event.step === 'distill' && event.type === 'step.recorded')
const rounds = designs.filter((event) => event.round).map((event) => event.round.turns.map((turn) => turn.component))
const componentOf = new Map(designs.map((event) => [event.visit ?? 1, event.component]))
const firstTurns = ORDER.map((_, index) => recorded.filter((event) => event.outcome === 'done')[index])
const indexOf = (predicate) => events.findIndex(predicate)
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right)

const reds = events.filter((event) => event.type === 'commits.checked' && event.step === 'distill')
  .flatMap((event) => event.commits.map(({ sha }) => ({ sha, component: componentOf.get(event.visit ?? 1) })))
const outside = reds.flatMap(({ sha, component }) => git('show', '--format=', '--name-only', sha).split('\n').filter(Boolean)
  .filter((file) => !file.startsWith(`${component}/`)).map((file) => `${sha.slice(0, 7)} (${component}): ${file}`))

const plans = ORDER.map((component) => {
  const day = designs[0].outputs[0].split('/')[1]
  const text = readFileSync(join(tracking, 'details', day, `test-plan-issue-42-${component}.md`), 'utf8')
  return [...text.matchAll(/^\|\s*(S\d+)\s*\|(.*)\|\s*([\w-]+)\s*\|([^|]*)\|\s*$/gm)].map(([, number, , owner, tags]) => ({ number, owner, tags, component }))
})
const scenarios = plans.flat()
const walked = scenarios.filter(({ tags }) => tags.includes('@walking-skeleton')).map(({ number }) => number)
const integration = reds.flatMap(({ sha }) => git('show', '--format=', '--name-only', sha).split('\n')).filter((file) => /^\w+\/tests\/\w+\.IntegrationTest\/.+\.cs$/.test(file))
const reviews = events.filter((event) => event.step === 'distill_review' && event.type === 'step.started')
const firstReview = indexOf((event) => event.step === 'distill_review' && event.type === 'step.started')
const reworks = rounds.slice(1)
const concerned = events.filter((event) => event.step === 'distill' && event.round?.sentBy === 'review')
const questions = events.filter((event) => event.type === 'question.asked' && event.step === 'scenario_review')
const overlap = () => {
  const spans = ORDER.map((component) => ({
    from: Date.parse(designs.find((event) => event.component === component)?.at), to: Date.parse(recorded.find((event) => event.component === component)?.at),
  }))
  return Math.max(...spans.map(({ from }) => from)) < Math.min(...spans.map(({ to }) => to))
}

const checks = [
  ['one acceptance designer per component, back ends first', same(rounds[0], ORDER) && same(firstTurns.map((event) => event?.component), ORDER), rounds[0]],
  ['each red commit stays in its own component', reds.length >= ORDER.length && outside.length === 0, outside],
  ['one numbering across the story, S1 to the last', same(scenarios.map(({ number }) => number), scenarios.map((_, index) => `S${index + 1}`)), scenarios.map(({ number }) => number)],
  ['each criterion has one scenario, in the component the brief names', Object.entries(CRITERIA).every(([id, owner]) => same(scenarios.filter(({ tags }) => tags.split(/\s+/).includes(`@${id}`)).map(({ component }) => component), [owner])), scenarios.map(({ number, tags }) => `${number}${tags}`)],
  ['one walking skeleton per back end, on its first scenario, none in the front end', same(walked, plans.slice(0, 2).map(([first]) => first?.number)), walked],
  ['each back end commits a test of its real entry point', BACKS.every((component) => integration.some((file) => file.startsWith(`${component}/`))), integration],
  ['the review starts once every component is done', reviews.length > 0 && ORDER.every((component) => indexOf((event) => event.step === 'distill' && event.type === 'step.recorded' && event.outcome === 'done' && event.component === component) < firstReview), null],
  ['a review sends back only components it has a finding for', concerned.every((event) => event.round.turns.every((turn) => turn.feedback.length > 0)), reworks],
  ['at most one scenario review question, for the whole story', questions.length <= 1, questions.length],
  ...(flags.includes('--parallel') ? [['the first designers overlap in time', overlap(), null]] : []),
]
for (const [name, holds, seen] of checks) process.stdout.write(`${holds ? 'ok  ' : 'FAIL'} ${name}${holds || seen === null ? '' : ` — ${JSON.stringify(seen)}`}\n`)
process.exitCode = checks.every(([, holds]) => holds) ? 0 : 1
