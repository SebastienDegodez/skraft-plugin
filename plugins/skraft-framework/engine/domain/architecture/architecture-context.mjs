/**
 * What the agents and the lenses of a delivery are told of the architecture its run bound
 * (architecture/context.json): where it is and how to read each of its modes. A run that bound
 * none tells nothing.
 */
const RULES = Object.freeze([
  '- When architecture/context.json is listed in the inputs or review context, read it before architecture documents; it scopes every DESIGN requirement in agent and skill instructions.',
  '- mode=merged: resolve every architecture source path through its documents mapping, relative to the run tracking folder; never substitute working-copy architecture. Unlisted architecture documents are not required.',
  "- mode=light: this delivery's light design wrote the brief and its ADRs, which a person or the engine approved; resolve them through its documents mapping, relative to the run tracking folder, as for mode=merged.",
  '- mode=absent: no prior DESIGN document or ADR is required. Derive the smallest implementation structure from the issue criteria and existing code; do not invent ADRs or block merely because architecture is absent.',
])

const CONTEXT = /[/\\]architecture[/\\]context\.json$/

/** The lines that name the run's architecture context among those paths, and its rules; none without one. @param {string[]} paths absolute */
export const architectureContextLines = (paths) => {
  const context = paths.find((path) => CONTEXT.test(path))
  return context === undefined ? [] : [`- Architecture context: ${context}`, ...RULES]
}
