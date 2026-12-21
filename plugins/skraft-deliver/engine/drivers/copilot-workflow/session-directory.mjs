import { isAbsolute } from 'node:path'

/**
 * @typedef {{ type?: unknown, data?: { cwd?: unknown } }} SessionEvent
 * @typedef {{ onEvent: (event: SessionEvent) => void, seed: (path: unknown) => void, current: () => string | null }} SessionDirectory
 */

/**
 * The Copilot session's working directory, live: the extension process keeps the directory it
 * started in (Copilot CLI 1.0.101, `cwd-after-cd`), and the session moves it with
 * `session.context_changed` (`data.cwd`), which `onEvent` follows. `seed` gives the directory the
 * session had when it was joined, unless an event already moved it. Only an absolute path is taken.
 * @returns {SessionDirectory}
 */
export const createSessionDirectory = () => {
  const state = { cwd: /** @type {string | null} */ (null) }
  return Object.freeze({
    onEvent: (event) => { if (event?.type === 'session.context_changed') adopt(state, event.data?.cwd) },
    seed: (path) => { if (state.cwd === null) adopt(state, path) },
    current: () => state.cwd,
  })
}

/** @param {{ cwd: string | null }} state @param {unknown} path */
const adopt = (state, path) => {
  if (typeof path === 'string' && isAbsolute(path)) state.cwd = path
}
