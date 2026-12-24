import { LOCAL_CONFIG_FILE } from './skraft-config.mjs'

/** The line that keeps the packages installed for the project's REPL library out of Git. */
export const REPL_PACKAGES_LINE = '/.repl/node_modules/'

/** Every line setup writes in the working copy's `.gitignore`. */
export const SETUP_IGNORES = Object.freeze([LOCAL_CONFIG_FILE, REPL_PACKAGES_LINE])

/**
 * A `.gitignore` that lists a file at the root of the working copy: the text to write, null
 * when it already lists it (`name` or `/name`).
 * @param {string | null} text the file's content, null when absent @param {string} name
 * @param {string} [written] the line written when it does not, `name` by default
 * @returns {string | null}
 */
export const ignoring = (text, name, written = name) => {
  if (text === null) return `${written}\n`
  if (text.split(/\r?\n/).some((line) => [name, `/${name}`].includes(line.trim()))) return null
  return `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${written}\n`
}
