// What a CI workflow hands the engine's commands as text (#662), read before the engine sees it.

/**
 * An issue number as a workflow input gives it: absent when left empty; 0, which no issue has,
 * when it is not written as one.
 * @param {string | undefined} text
 */
export const numberOf = (text) => {
  if (text === undefined || text === '') return undefined
  return /^[1-9][0-9]*$/.test(text) ? Number(text) : 0
}
