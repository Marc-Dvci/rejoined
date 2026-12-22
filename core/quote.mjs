// The rule every quotation passes before it counts as evidence: its words appear, in order and
// without a gap, in the record it cites.

import { fold, words } from "./text.mjs";

export const MIN_QUOTE_WORDS = 3;

/**
 * Check a quotation against the text it claims to come from. Case, accents, punctuation and
 * line breaks may differ. Words may not.
 *
 * @param {string} quote
 * @param {string} source
 * @returns {{ok: boolean, reason?: string, close?: number}} `close` counts the words that do match, for a refusal
 */
export function checkQuote(quote, source) {
  const wanted = words(quote);
  if (wanted.length < MIN_QUOTE_WORDS) {
    return { ok: false, reason: `A quotation needs at least ${MIN_QUOTE_WORDS} words.` };
  }
  if (/\.\.\.|\u2026/.test(quote.trim().replace(/^(\.\.\.|\u2026)|(\.\.\.|\u2026)$/g, ""))) {
    return { ok: false, reason: "A quotation must be one unbroken run of words, with nothing left out in the middle." };
  }
  if (` ${fold(source)} `.includes(` ${wanted.join(" ")} `)) return { ok: true };
  const { matched, strange } = firstDifference(wanted, words(source));
  return { ok: false, close: matched, reason: `These words are not in the record: "${strange}".` };
}

/**
 * The first few words of a quotation that the source stops matching, for a useful refusal.
 *
 * @param {string[]} wanted
 * @param {string[]} source
 * @returns {{matched: number, strange: string}}
 */
function firstDifference(wanted, source) {
  let best = 0;
  for (let start = 0; start < source.length; start += 1) {
    let n = 0;
    while (n < wanted.length && source[start + n] === wanted[n]) n += 1;
    if (n > best) best = n;
  }
  return { matched: best, strange: wanted.slice(best, best + 6).join(" ") };
}
