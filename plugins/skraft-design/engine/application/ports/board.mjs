/**
 * The project boards the repository's issues are cards of, read from the issues' side.
 *
 * @typedef {{
 *   cards: () => Promise<{ ok: true, cards: Array<{ issue: number, statuses: string[], design: string, blockedBy: number[] }> } | { ok: false, reason: string }>,
 * }} Board
 *   cards: every open issue of the repository, with the column (the `Status` field) it is in on
 *   each board it is a card of: none for an issue on no board, an empty text for a card in no
 *   column; design: its Design field on a board it is in Ready on, empty when it has none there;
 *   blockedBy: the issues still open it is blocked by;
 *   a fixed reason when the boards cannot be read.
 */
export {}
