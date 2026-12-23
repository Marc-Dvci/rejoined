// Text helpers shared by the sites, the kit and the tests. No dependencies.

/**
 * Take out soft hyphens and repeated spaces.
 *
 * @param {string} text
 * @returns {string}
 */
export function tidy(text) {
  return String(text ?? "")
    .replace(/\u00ad/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fold a text for comparison: no case, no accents, no punctuation, single spaces.
 *
 * @param {string} text
 * @returns {string}
 */
export function fold(text) {
  return tidy(text)
    .replace(/\u00df/g, "ss")
    .replace(/\u00e6/gi, "ae")
    .replace(/\u0153/gi, "oe")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * The words of a text, folded.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function words(text) {
  const folded = fold(text);
  return folded ? folded.split(" ") : [];
}

/**
 * Cut a text at a word boundary.
 *
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
export function clip(text, max) {
  const clean = tidy(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:]+$/, "")}\u2026`;
}

/**
 * A model's answer as one line of prose: no Markdown marks, and list items joined by semicolons.
 *
 * @param {string} text
 * @returns {string}
 */
export function plain(text) {
  return String(text ?? "")
    .replace(/^\s*#+\s+(.+?)\s*$/gm, "$1:")
    .replace(/(^|\n)[ \t]*(?:[-*\u2022]|\d{1,2}[.)])\s+/g, "$1; ")
    .replace(/\s[-\u2022]\s+(?=[*_]|\p{Lu})/gu, " ; ")
    .replace(/\*\*|__|`/g, "")
    .replace(/(^|[\s(])[*_](?=\S)([^*_\n]+?)[*_](?=[\s.,;:!?)]|$)/g, "$1$2")
    .replace(/([:.!?])\s*;\s*/g, "$1 ")
    .replace(/^\s*;\s*/, "")
    .replace(/\s+/g, " ")
    .replace(/ ;/g, ";")
    .trim();
}

/**
 * The full sentences of a text that a preview may have cut short.
 *
 * @param {string} text
 */
export const fullSentences = (text) => {
  const clean = tidy(text).replace(/(?:\.{3}|\u2026)$/, "");
  if (/[.!?]["\u201d\u2019)*]*$/.test(clean)) return clean;
  return /^.*\p{L}{2}[.!?]["\u201d\u2019)*]*(?= )/u.exec(clean)?.[0] ?? clip(clean, Math.max(12, clean.length - 1));
};
