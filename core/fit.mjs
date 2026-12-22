// The rules a piece passes before it enters the frame. Plain code decides, whatever a model says:
// the quoted words stand in a museum's record and name the other piece, the cut edges are the same
// length, and the same hand painted both in the same years.

import { checkQuote } from "./quote.mjs";
import { fold } from "./text.mjs";

/** How far two cut edges may differ, in centimetres or as a share of the longer one. */
export const EDGE_CM = 2.5;
export const EDGE_SHARE = 0.05;
/** Years two date ranges may lie apart. */
export const YEARS_APART = 5;

export const SIDES = ["above", "below", "left_of", "right_of", "same_work"];

/**
 * @typedef {{ref: string, title: string, titles?: string[], maker: string, from: number, to: number, height: number, width: number,
 *   museum: string, museums?: string[], city: string, texts: {words: string, listed?: boolean}[]}} Piece
 * @typedef {"both" | "one" | "listed"} State what stands behind a match: both museums' records name the other piece or
 *   the whole, one does, or both are only listed under the same work
 */

const cm = (value) => `${Math.round(value * 10) / 10} cm`;

/**
 * Compare the two edges that would meet. A piece above or below another shares its width. A piece
 * beside another shares its height.
 *
 * @param {Piece} piece
 * @param {Piece} neighbour
 * @param {string} side where the piece goes, seen from its neighbour
 * @returns {{ok: boolean, edge: "width" | "height" | null, piece?: number, neighbour?: number, reason?: string}}
 */
export function checkEdge(piece, neighbour, side) {
  if (side === "same_work") return { ok: true, edge: null };
  const edge = side === "above" || side === "below" ? "width" : "height";
  const [a, b] = [piece[edge], neighbour[edge]];
  const allowed = Math.max(EDGE_CM, EDGE_SHARE * Math.max(a, b));
  const measured = /** @type {const} */ ({ edge, piece: a, neighbour: b });
  if (Math.abs(a - b) <= allowed) return { ok: true, ...measured };
  return {
    ok: false,
    ...measured,
    reason: `The edges do not meet: "${piece.title}" has a ${edge} of ${cm(a)} and "${neighbour.title}" ${cm(b)}. If the record says they belong to one work but do not touch, use the side same_work.`,
  };
}

/**
 * Same painter, compatible years.
 *
 * @param {Piece} piece
 * @param {Piece} neighbour
 * @returns {{ok: boolean, reason?: string}}
 */
export function checkHand(piece, neighbour) {
  const names = (maker) =>
    fold(maker)
      .split(" ")
      .filter((word) => word.length > 3);
  const [fewer, more] = [names(piece.maker), names(neighbour.maker)].sort((a, b) => a.length - b.length);
  if (!fewer.length || !fewer.every((word) => more.includes(word)))
    return { ok: false, reason: `Two painters: ${piece.maker} for "${piece.title}", ${neighbour.maker} for "${neighbour.title}".` };
  const gap = Math.max(piece.from, neighbour.from) - Math.min(piece.to, neighbour.to);
  if (gap > YEARS_APART)
    return {
      ok: false,
      reason: `The dates are ${gap} years apart: ${piece.from} to ${piece.to}, and ${neighbour.from} to ${neighbour.to}.`,
    };
  return { ok: true };
}

/**
 * The names by which a record can point at a piece: its titles, its museum, its city.
 *
 * @param {Piece} piece
 * @param {string[]} [wholes] names of the whole work
 * @returns {string[]}
 */
export function namesOf(piece, wholes = []) {
  return [piece.title, ...(piece.titles ?? []), piece.museum, ...(piece.museums ?? []), piece.city, ...wholes]
    .map(fold)
    .filter((name) => name.length > 3);
}

/**
 * Whether some words name a piece or the whole it came from.
 *
 * @param {string} words
 * @param {Piece} piece
 * @param {string[]} [wholes]
 */
export function mentions(words, piece, wholes = []) {
  const text = ` ${fold(words)} `;
  return namesOf(piece, wholes).some((name) => text.includes(` ${name} `));
}

/**
 * The names of the whole work that count in a record: never the title of the record's own piece, since a
 * record that only names itself says nothing about another piece.
 *
 * @param {Piece} record
 * @param {string[]} wholes
 */
const wholesFor = (record, wholes) => {
  const own = [record.title, ...(record.titles ?? [])].map(fold);
  return wholes.filter((name) => !own.includes(fold(name)));
};

/**
 * What two records say about each other.
 *
 * @param {Piece} a
 * @param {Piece} b
 * @param {string[]} [wholes]
 * @returns {State | "none"}
 */
export function agreement(a, b, wholes = []) {
  const says = (from, about, listed) =>
    from.texts.some((text) => !!text.listed === listed && mentions(text.words, about, wholesFor(from, wholes)));
  const told = Number(says(a, b, false)) + Number(says(b, a, false));
  if (told) return told === 2 ? "both" : "one";
  return says(a, b, true) || says(b, a, true) ? "listed" : "none";
}

/**
 * Decide whether a piece may join a neighbour, on the strength of some quoted words. The words may
 * come from either record, and must name the other piece, its museum or the whole work.
 *
 * @param {{piece: Piece, neighbour: Piece, side: string, words: string, wholes?: string[]}} proposal
 * @returns {{ok: boolean, reason?: string, state?: State, from?: string, edge?: ReturnType<typeof checkEdge>}}
 */
export function checkFit({ piece, neighbour, side, words, wholes = [] }) {
  const refuse = (reason) => ({ ok: false, reason });
  if (!SIDES.includes(side)) return refuse(`The side must be one of ${SIDES.join(", ")}.`);
  if (piece.ref === neighbour.ref) return refuse("A piece cannot be its own neighbour.");
  let from = "";
  let reason = "Neither record holds these words.";
  let closest = -1;
  for (const [record, other] of [
    [piece, neighbour],
    [neighbour, piece],
  ]) {
    for (const text of record.texts) {
      const verdict = checkQuote(words, text.words);
      if (verdict.ok && mentions(words, other, wholesFor(record, wholes))) from ||= record.ref;
      else if (verdict.ok) {
        closest = Infinity;
        reason = `These words do not name "${other.title}", its museum or the whole work. Quote the sentence that does.`;
      } else if ((verdict.close ?? 0) > closest) {
        closest = verdict.close ?? 0;
        reason = verdict.reason;
      }
    }
  }
  if (!from) return refuse(reason);
  const hand = checkHand(piece, neighbour);
  if (!hand.ok) return refuse(hand.reason);
  const edge = checkEdge(piece, neighbour, side);
  if (!edge.ok) return refuse(edge.reason);
  const state = agreement(piece, neighbour, wholes);
  return { ok: true, state: state === "none" ? "one" : state, from, edge };
}
