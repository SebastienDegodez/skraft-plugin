/**
 * The branch a pull request merges into, as a check that calls no model takes it from its
 * workflow (#662): a name, never an option, a range or a shell word.
 */

const BRANCH = /^[A-Za-z0-9_][A-Za-z0-9._/-]*$/

/** @param {unknown} base */
export const branchName = (base) => typeof base === 'string' && BRANCH.test(base) && !base.includes('..') && !base.endsWith('/') && !base.endsWith('.lock')
