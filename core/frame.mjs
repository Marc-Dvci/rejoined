// What stands in the frame: the pieces that passed the rules, where each one goes, and the places
// still empty. Pure state, no page and no network.

import { checkEdge, checkFit } from "./fit.mjs";
import { checkQuote } from "./quote.mjs";
import { clip, fold, tidy, words } from "./text.mjs";

/**
 * Whether a visitor's own message names a painting or its painter. An agent may change the painting in
 * the frame only then, so that no website it talks to can do it.
 *
 * @param {string} message
 * @param {{title: string, titles?: string[], maker: string}} record
 */
export function named(message, record) {
  const said = new Set(words(message));
  const share = (text) => {
    const own = [...new Set(words(text).filter((word) => word.length > 3))];
    return own.length ? own.filter((word) => said.has(word)).length / own.length : 0;
  };
  return said.has(words(record.maker).at(-1)) || [record.title, ...(record.titles ?? [])].some((title) => share(title) > 0.6);
}

export const NOT_NAMED =
  "The visitor did not name this painting or its painter, so the frame stays as it is. Go on with the painting in the frame.";

/** Space between pieces that belong together but do not touch, in centimetres. */
const APART = 4;

/** Subjects many painters painted. */
const COMMON = new Set(
  "adoration angels child christ crucifixion evangelist flagellation john lazarus magi michael paul andrew augustine raising saint transfiguration virgin wedding with".split(
    " ",
  ),
);

const refuse = (reason) => ({ ok: false, reason });

/**
 * @typedef {import("./fit.mjs").Piece & {inventory: string, desk: string}} Record
 * @typedef {{ref: string, x: number, y: number, w: number, h: number, desk: string, museum: string, city: string, title: string, titles?: string[]}} Slot
 * @typedef {{id: string, title: string, names: string[], maker: string, year: string, width: number, height: number, slots: Slot[],
 *   gaps: {id: string, what: string, x: number, y: number, w: number, h: number}[], joins?: {piece: string, next_to: string, side: string}[], start: string, before?: string, found?: string, after?: string}} Work
 */

export class Frame {
  /**
   * @param {Work[]} works the works whose make-up is known
   * @param {() => void} [onChange]
   */
  constructor(works, onChange = () => {}) {
    this.works = works;
    this.onChange = onChange;
    /** @type {Work | null} */
    this.work = null;
    /** @type {{record: Record, x: number, y: number, state: string, words: string, from: string, edge: any, beside: string, order: number}[]} */
    this.pieces = [];
  }

  /**
   * Find a work by a piece, a title or a painter named in a sentence.
   *
   * @param {string} name
   * @returns {{work: Work, ref: string, score: number}[]} best first; `ref` is the piece the words name
   */
  find(name) {
    const asked = ` ${fold(name)} `;
    const listed = new Set(words(name).filter((word) => word.length > 3));
    const share = (text) => {
      const own = [...new Set(words(text).filter((word) => word.length > 3))];
      return own.length ? own.filter((word) => listed.has(word)).length / own.length : 0;
    };
    const holds = (text) => fold(text).length > 3 && asked.includes(` ${fold(text)} `);
    return this.works
      .map((work) => {
        const maker = holds(work.maker) || listed.has(words(work.maker).at(-1)) ? 0.8 : 0;
        const slots = work.slots.map((slot) => {
          const place = holds(slot.city) || holds(slot.museum) ? 0.5 : 0;
          const near = place > 0 || maker > 0;
          const worth = (title) => (holds(title) ? 2 : share(title) > 0.6 ? 1.2 * share(title) : 0);
          // Another name for a piece, and a title many painters used, count with the painter or the museum beside them.
          const title = Math.max(worth(slot.title), ...(near ? (slot.titles ?? []).map(worth) : []));
          const told = near || words(slot.title).some((word) => word.length > 3 && !COMMON.has(word));
          return { ref: slot.ref, score: (told ? title : 0) + place };
        });
        const best = slots.sort((a, b) => b.score - a.score)[0] ?? { ref: "", score: 0 };
        const whole = Math.max(...[work.title, ...work.names].map((title) => (holds(title) ? 3 : 1.5 * share(title))));
        // The name of the whole work names every piece at once, unless a museum or a city singles one out.
        const single = best.score >= 1 && !(holds(work.title) && best.score <= 2);
        return { work, ref: single ? best.ref : work.start, score: Math.max(whole, best.score >= 1 ? best.score : 0) + maker };
      })
      .filter(({ score }) => score >= 1.2)
      .sort((a, b) => b.score - a.score);
  }

  /** @param {string} ref */
  static workOf(works, ref) {
    return works.find((work) => work.slots.some((slot) => slot.ref === ref)) ?? null;
  }

  /**
   * Put one piece in an empty frame.
   *
   * @param {Record} record
   */
  start(record) {
    this.work = Frame.workOf(this.works, record.ref);
    this.pieces = [];
    this.#add(record, this.#spot(record), { state: "first", words: "", from: "", edge: null, beside: "" });
    this.onChange();
    return { ok: true, frame: this.snapshot() };
  }

  /**
   * Place pieces beside those already in the frame. Each one passes the rules or stays out.
   *
   * @param {{record: Record, next_to: string, side: string, words: string}[]} proposals
   */
  place(proposals) {
    if (!this.pieces.length) return refuse("The frame is empty. Put the first piece in it before you add others.");
    const placed = [];
    const refused = [];
    for (const { record, next_to, side, words: quoted } of proposals) {
      const neighbour = this.piece(next_to)?.record;
      if (this.piece(record.ref)) refused.push({ ref: record.ref, reason: "This piece is already in the frame." });
      else if (!neighbour) refused.push({ ref: record.ref, reason: `The piece ${next_to} is not in the frame.` });
      else {
        const verdict = checkFit({ piece: record, neighbour, side, words: quoted, wholes: this.wholes() });
        if (!verdict.ok) refused.push({ ref: record.ref, reason: this.#hint(verdict.reason, next_to, quoted) });
        else {
          this.#add(record, this.#spot(record, this.piece(next_to), side), {
            ...verdict,
            words: tidy(quoted),
            beside: verdict.edge.edge ? next_to : "",
          });
          this.#join(record.ref);
          placed.push(record.ref);
        }
      }
    }
    if (placed.length) this.onChange();
    return {
      ok: placed.length > 0,
      placed: placed.map((ref) => this.#told(this.piece(ref))),
      refused,
      ...(placed.length ? this.#places() : { reason: "No piece was placed." }),
    };
  }

  /**
   * When the quoted words stand in the record of another piece in the frame, the refusal says which one,
   * so that the agent can place the piece beside it. The rules stay the same.
   *
   * @param {string} reason
   * @param {string} next_to
   * @param {string} quoted
   */
  #hint(reason, next_to, quoted) {
    const holder = this.pieces.find(
      ({ record }) => record.ref !== next_to && record.texts.some((text) => checkQuote(quoted, text.words).ok),
    )?.record;
    return holder
      ? `${reason} These words stand in the record of "${holder.title}" (${holder.ref}), which is in the frame: place the piece next to it.`
      : reason;
  }

  clear() {
    if (!this.pieces.length) return refuse("The frame is already empty.");
    this.work = null;
    this.pieces = [];
    this.onChange();
    return { ok: true, pieces: 0 };
  }

  /** @param {string} ref */
  piece(ref) {
    return this.pieces.find(({ record }) => record.ref === ref) ?? null;
  }

  wholes() {
    return this.work ? [this.work.title, ...this.work.names] : [];
  }

  /** Pieces that were one panel are measured along the cut, once both are in the frame. */
  #join(ref) {
    for (const { piece, next_to, side } of this.work?.joins ?? []) {
      const [a, b] = [this.piece(piece), this.piece(next_to)];
      if (!a || !b || (a.record.ref !== ref && b.record.ref !== ref)) continue;
      const moved = a.record.ref === ref ? a : b;
      const other = moved === a ? b : a;
      const { edge, piece: own, neighbour } = checkEdge(a.record, b.record, side);
      moved.edge = { ok: true, edge, piece: moved === a ? own : neighbour, neighbour: moved === a ? neighbour : own };
      moved.beside = other.record.ref;
    }
  }

  #add(record, spot, evidence) {
    this.pieces.push({ record, ...spot, ...evidence, order: this.pieces.length });
  }

  /** Where a piece goes: its place in the known work, or beside its neighbour. */
  #spot(record, neighbour = null, side = "same_work") {
    const slot = this.work?.slots.find(({ ref }) => ref === record.ref);
    if (slot) return { x: slot.x, y: slot.y };
    if (!neighbour) return { x: 0, y: 0 };
    const { x, y } = neighbour;
    const { width: w, height: h } = neighbour.record;
    if (side === "above") return { x: x + (w - record.width) / 2, y: y - record.height };
    if (side === "below") return { x: x + (w - record.width) / 2, y: y + h };
    if (side === "left_of") return { x: x - record.width, y: y + (h - record.height) / 2 };
    if (side === "right_of") return { x: x + w, y: y + (h - record.height) / 2 };
    const right = Math.max(...this.pieces.map((piece) => piece.x + piece.record.width));
    return { x: right + APART, y };
  }

  /** Places of the known work that no piece fills yet. */
  waiting() {
    return this.work ? this.work.slots.filter((slot) => !this.piece(slot.ref)) : [];
  }

  /** The box that holds everything, in centimetres. */
  bounds() {
    const boxes = [
      ...this.pieces.map(({ x, y, record }) => [x, y, x + record.width, y + record.height]),
      ...(this.work ? [[0, 0, this.work.width, this.work.height]] : []),
    ];
    if (!boxes.length) return { x: 0, y: 0, w: 0, h: 0 };
    const [x, y] = [0, 1].map((i) => Math.min(...boxes.map((box) => box[i])));
    return { x, y, w: Math.max(...boxes.map((box) => box[2])) - x, h: Math.max(...boxes.map((box) => box[3])) - y };
  }

  /** A piece as an agent reads it: the record in the museum's own words. */
  #told({ record, state }) {
    return {
      ref: record.ref,
      title: record.title,
      ...(record.titles?.length ? { also_called: record.titles } : {}),
      painter: record.maker,
      museum: record.museum,
      city: record.city,
      size_cm: `${record.height} high, ${record.width} wide`,
      ...(state === "first" ? {} : { evidence: STATES[state] }),
      record: record.texts.map((text) => clip(text.words, 900)),
    };
  }

  /** How many places are empty, and what is lost for good. Which museum holds a piece is for the records to say. */
  #places() {
    const lost = this.work?.gaps.map(({ what }) => what).filter(Boolean) ?? [];
    return { ...(this.work ? { places_still_empty: this.waiting().length } : {}), lost };
  }

  /** What an agent may read of the frame. The records are the museums' own words. */
  snapshot() {
    if (!this.pieces.length) return { pieces: [], note: "The frame is empty." };
    return {
      ...(this.work ? { work: this.work.title, painter: this.work.maker, year: this.work.year } : {}),
      pieces: this.pieces.map((piece) => this.#told(piece)),
      ...this.#places(),
    };
  }
}

export const STATES = {
  both: "both records agree",
  one: "one record says so",
  listed: "listed as one work",
  first: "the first piece",
};
