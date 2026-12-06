/**
 * How a run is driven, written once in its `run.started` event: a developer's host asks people in
 * its own dialogs; a CI workflow asks no one in a dialog, and nobody ratifies an ADR before the
 * pull request: merging it accepts them. A journal that names no mode is a developer's.
 * @typedef {'interactive' | 'ci'} RunMode
 */

export const INTERACTIVE = 'interactive'

/** A run a CI workflow started and resumes. */
export const CI = 'ci'

/** @param {unknown} mode */
export const isMode = (mode) => mode === INTERACTIVE || mode === CI

export const MODE_REFUSAL = Object.freeze({ code: 'invalid-mode', reason: 'Choose the mode interactive, or ci for a CI workflow.' })

/** @param {{ mode?: RunMode } | undefined} started the `run.started` event @returns {RunMode} */
export const modeOf = (started) => started?.mode ?? INTERACTIVE

/** What `run.started` holds of the mode: nothing for a developer's run, as before a run had one. @param {RunMode} mode */
export const namedMode = (mode) => (mode === CI ? { mode } : {})
