/**
 * The tests of a pull request, shown red on its base and green on it (#662): the stage of a pull
 * request's review that calls no model and reads the repository alone, whoever wrote the pull
 * request. For each component, the files the pull request adds or changes under its tests
 * folders are its tests. Its test command runs on the pull request, then on the base with those
 * files: it should pass there and fail here. Only the command's exit code is read, so a test that
 * does not compile on the base fails it as a failing test does: the summary says so.
 *
 * @typedef {import('../config/skraft-config.mjs').Component} Component
 * @typedef {'proved' | 'passes-on-base' | 'fails-here' | 'no-tests' | 'not-examined' | 'not-run'} Verdict
 * @typedef {{ name: string, verdict: Verdict, reason: string, tests: string[] }} Examined
 * @typedef {'passed' | 'failed' | 'unstarted' | 'unfinished' | 'stopped'} Ran how one run of a test command ended:
 *   unfinished, at its time limit; stopped, by a signal before it exited
 */
import { PLUGIN_SOURCE } from '../architecture/ci-settings.mjs'

const PR_TESTS_WORKFLOW = 'skraft-pr-tests.yml'

/** Its workflow, shipped beside the delivery's: where a project holds it, the command that writes it, what it reads. */
export const PR_TESTS = Object.freeze({
  workflow: PR_TESTS_WORKFLOW,
  file: `.github/workflows/${PR_TESTS_WORKFLOW}`,
  command: 'ci-pr-tests-install',
  secrets: Object.freeze([]),
  variables: PLUGIN_SOURCE,
})

/** The longest a test command runs, on each side. */
export const RUN_MINUTES = 60

/** Where the base is checked out, inside the working copy, which the launcher never leaves. */
export const WORKTREE = '.copilot-tracking/skraft-pr-tests/base'

const BRANCH = /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/

/** A branch name a check takes: no option, no range, no shell word. @param {unknown} base */
export const branchName = (base) => typeof base === 'string' && BRANCH.test(base) && !base.includes('..') && !base.endsWith('/') && !base.endsWith('.lock')

/** @param {string} folder @param {string} other */
const holds = (folder, other) => folder === '.' || other === folder || other.startsWith(`${folder}/`)

/**
 * Why a component cannot be examined; null when it can. A component that names no tests folder
 * has its whole root for one (skraft-config.mjs), which holds its sources.
 * @param {Component} component
 */
export const unexaminable = ({ root, paths, commands }) => {
  if (root === '..' || root.startsWith('../')) return 'its root is outside the repository'
  if (typeof commands.test !== 'string') return 'it names no test command'
  if (paths.tests.some((tests) => paths.src.some((src) => holds(tests, src)))) return 'its tests share a folder with its sources: paths.tests holds a folder of paths.src'
  return null
}

/** @param {string} root @param {string} folder */
const prefixOf = (root, folder) => `${root === '.' ? '' : `${root}/`}${folder}/`

/**
 * The files of a component's tests folders the pull request adds or changes.
 * @param {Component} component @param {string[]} changed relative to the working copy
 */
export const testsOf = ({ root, paths }, changed) => changed.filter((file) => paths.tests.some((folder) => file.startsWith(prefixOf(root, folder))))

/** @param {string} name @param {Verdict} verdict @param {string} reason @param {string[]} [tests] @returns {Examined} */
export const examined = (name, verdict, reason, tests = []) => ({ name, verdict, reason, tests })

/** @param {Component} component */
export const noTests = ({ name, paths }) => examined(name, 'no-tests', `the pull request changes no file under ${paths.tests.join(', ')}`)

const NOT_RUN = Object.freeze({
  unstarted: (side) => `the test command could not start ${side}`,
  unfinished: (side) => `the test command did not finish within ${RUN_MINUTES} minutes ${side}`,
  stopped: (side) => `the test command was stopped before it ended ${side}`,
})

/** A component's run on the pull request that leaves nothing to run on the base; null when it passed. @param {string} name @param {Ran} ran @param {string[]} tests */
export const failedHere = (name, ran, tests) => {
  if (ran === 'passed') return null
  if (ran === 'failed') return examined(name, 'fails-here', 'the test command failed here: its output is in the job\'s log', tests)
  return examined(name, 'not-run', NOT_RUN[ran]('here'), tests)
}

/** A component's run on the base, once it passed here. @param {string} name @param {Ran} ran @param {string[]} tests */
export const onBase = (name, ran, tests) => {
  if (ran === 'failed') return examined(name, 'proved', 'the test command passed here and failed on the base', tests)
  if (ran === 'passed') return examined(name, 'passes-on-base', 'the test command passed on the base with these tests: none of them shows the change', tests)
  return examined(name, 'not-run', NOT_RUN[ran]('on the base'), tests)
}

/** @param {string} name @param {string[]} tests */
export const unprepared = (name, tests) => examined(name, 'not-run', 'the base could not be prepared in a worktree', tests)

const FAILING = Object.freeze(['passes-on-base', 'fails-here', 'not-run'])

/** @param {Examined[]} components */
export const failing = (components) => components.some(({ verdict }) => FAILING.includes(verdict))

const SAID = Object.freeze({
  'proved': 'fails on the base, passes here',
  'passes-on-base': 'passes on the base too',
  'fails-here': 'fails here',
  'no-tests': 'no test changed',
  'not-examined': 'not examined',
  'not-run': 'not run',
})

/** @param {Examined} component */
const rowOf = ({ name, verdict, reason, tests }) => `| ${name} | ${SAID[verdict]} | ${reason} | ${tests.map((file) => `\`${file}\``).join(', ')} |`

/**
 * What a person reads of a check, in Markdown.
 * @param {{ branch: string, commit: string }} base @param {Examined[]} components
 */
export const summaryOf = (base, components) => [
  '## skraft: the tests of the pull request',
  '',
  `Base: ${base.branch} at ${base.commit.slice(0, 7)}. The test command of each component whose tests the pull request changes runs here, then on the base with those tests: it should pass here and fail there. Its exit code does not tell a failing test from one that does not compile on the base.`,
  '',
  '| Component | Verdict | Why | Tests changed |',
  '| --- | --- | --- | --- |',
  ...components.map(rowOf),
  '',
].join('\n')
