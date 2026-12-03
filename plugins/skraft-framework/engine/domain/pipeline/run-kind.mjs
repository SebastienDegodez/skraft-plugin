/**
 * The kind of a run, written once in its `run.started` event: what it delivers and the workflow it
 * follows. A journal that names none is a pipeline's, as every journal was before a run had a kind.
 * @typedef {'pipeline' | 'design' | 'delivery'} RunKind
 */

export const PIPELINE = 'pipeline'

/** A design run: the architecture of a story, or of an epic's open stories, as one pull request of documents. */
export const DESIGN = 'design'

/** A delivery run: one story delivered from the architecture merged on the base branch, else from a light design of its own. */
export const DELIVERY = 'delivery'

/** @param {{ kind?: RunKind } | undefined} started the `run.started` event @returns {RunKind} */
export const kindOf = (started) => started?.kind ?? PIPELINE

/** Whether merging the run's pull request delivers its story, which then closes the story's issue. @param {RunKind} kind */
export const deliversStory = (kind) => kind === PIPELINE
