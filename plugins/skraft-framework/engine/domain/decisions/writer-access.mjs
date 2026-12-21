/** The access a person needs to answer for the repository. */
const WRITERS = Object.freeze(['admin', 'maintain', 'write'])

/**
 * Whether a reply's author may answer for the repository, by the access the forge gives them when
 * the reply is read: null is a forge that cannot tell.
 * @param {string} author @param {string | null} permission
 * @returns {{ ok: true } | { ok: false, code: 'writer-unverifiable' | 'not-a-writer', reason: string }}
 */
export const writerAccess = (author, permission) => {
  if (permission === null) return { ok: false, code: 'writer-unverifiable', reason: `the forge cannot tell whether ${author} has write access, so the reply is not recorded` }
  return WRITERS.includes(permission) ? { ok: true } : { ok: false, code: 'not-a-writer', reason: `${author} has no write access to the repository, so the reply is not recorded` }
}
