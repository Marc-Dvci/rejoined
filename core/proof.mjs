// Which sentence of which record proves that two pieces belong together. The keyless guide and the
// collection check use it. It tries every sentence against the same rules a model's quotation passes.

import { checkFit } from "./fit.mjs";
import { tidy } from "./text.mjs";

/**
 * The sentences of a record. A point after an initial or a short word does not end one.
 *
 * @param {string} text
 */
export const sentences = (text) =>
  tidy(text)
    .split(/(?<=[\p{Ll}\d)\]"\u201d\u2019']{2}[.!?]["\u201d\u2019)]?) (?=["\u201c(]?[\p{Lu}\d])/u)
    .filter((sentence) => sentence.split(" ").length >= 3);

/**
 * @param {any} piece
 * @param {any} neighbour
 * @param {{wholes?: string[], side?: string}} [options]
 * @returns {{side: string, words: string, state: string, from: string} | null}
 */
export function prove(piece, neighbour, { wholes = [], side = "same_work" } = {}) {
  for (const record of [piece, neighbour]) {
    for (const text of record.texts) {
      for (const words of sentences(text.words)) {
        const verdict = checkFit({ piece, neighbour, side, words, wholes });
        if (verdict.ok && verdict.from === record.ref) return { side, words, state: verdict.state, from: verdict.from };
      }
    }
  }
  return null;
}
