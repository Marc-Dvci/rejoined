// What a museum's desk answers: a search over its own records. The desk's page, its bridge to other
// sites and the evaluation all call this.

import { clip, words } from "./text.mjs";

const COMMON = new Set(
  "the and for with from that this which where what have has does hold holds held piece pieces panel panels painting paintings part parts rest other others belong belongs your you any".split(
    " ",
  ),
);

/** @param {string} text */
export const terms = (text) => [...new Set(words(text).filter((word) => (word.length > 2 || /\d/.test(word)) && !COMMON.has(word)))];

/**
 * @param {any} record
 * @returns {{text: string, weight: number}[]}
 */
const fields = (record) => [
  { text: [record.title, ...(record.titles ?? [])].join(" "), weight: 3 },
  { text: [record.maker, record.inventory].join(" "), weight: 2 },
  { text: [record.work ?? "", ...record.texts.map((text) => text.words)].join(" "), weight: 1 },
];

/**
 * Find the records that fit some words, best first.
 *
 * @param {any[]} records
 * @param {string} asked
 * @param {number} [limit]
 */
export function search(records, asked, limit = MOST) {
  const wanted = terms(asked);
  if (!wanted.length) return [];
  const rare = new Map(
    wanted.map((word) => {
      const holding = records.filter((record) => fields(record).some(({ text }) => words(text).includes(word))).length;
      return [word, holding ? Math.log(1 + records.length / holding) : 0];
    }),
  );
  const scored = records.map((record) => {
    let score = 0;
    for (const { text, weight } of fields(record)) {
      const own = new Set(words(text));
      for (const word of wanted) if (own.has(word)) score += weight * rare.get(word);
    }
    return { record, score };
  });
  const best = Math.max(...scored.map(({ score }) => score));
  return scored
    .filter(({ score }) => score > 0 && score >= best * 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ record, score }) => ({ record, score }));
}

/** Pieces one answer can hold. The Pisa Altarpiece has seven in Berlin alone. */
export const MOST = 8;

/** Searches a registrar gets for one question. Small models like to go on searching instead of answering. */
export const SEARCHES = 2;
/** Searches further apart than this belong to different questions. */
export const PAUSE_MS = 8000;
const KEY = "registrar-searches";

/**
 * Count a search and tell whether it may run. Each call from another site runs in a new frame, so
 * the count is kept in the tab's session storage.
 *
 * @param {{getItem: (key: string) => string | null, setItem: (key: string, value: string) => void} | null} store
 * @param {number} now
 */
export function allowSearch(store, now) {
  if (!store) return true;
  let last = { at: 0, count: 0 };
  try {
    last = JSON.parse(store.getItem(KEY) ?? "null") ?? last;
  } catch {
    // An unreadable count starts again.
  }
  const count = now - last.at < PAUSE_MS ? last.count + 1 : 1;
  try {
    store.setItem(KEY, JSON.stringify({ at: now, count }));
  } catch {
    return true;
  }
  return count <= SEARCHES;
}

/**
 * The search, in the shape agents get.
 *
 * @param {{records: any[], museum: string, city: string}} desk
 * @param {{words: string}} args
 * @param {Parameters<typeof allowSearch>[0]} [store]
 * @param {number} [now]
 */
export function findPieces({ records, museum, city }, { words: asked }, store = null, now = 0) {
  if (!allowSearch(store, now)) return { ok: false, reason: "You have searched enough. Answer now from the records you already received." };
  const found = search(records, asked);
  return {
    ok: true,
    museum,
    city,
    pieces: found.map(({ record }) => ({
      ref: record.ref,
      title: record.title,
      ...(record.titles?.length ? { also_called: record.titles } : {}),
      painter: record.maker,
      year: record.year,
      ...(record.work ? { work: record.work } : {}),
      size_cm: `${record.height} high, ${record.width} wide`,
      record: record.texts.map((text) => clip(text.words, 900)),
    })),
    next: found.length
      ? "Now answer, one line per piece that fits the request. Copy its ref and the words of its record that name other pieces."
      : 'No record holds these words. Answer "NOTHING FOUND".',
  };
}

export const FIND_PIECES = {
  name: "find_pieces",
  description:
    "Search this museum desk's records by title, painter, subject or name of the whole work. Returns up to eight pieces with their ref, size and the exact words of their record. One search is enough.",
  effect: "read",
  inputSchema: {
    type: "object",
    properties: {
      words: {
        type: "string",
        minLength: 2,
        maxLength: 200,
        description: "The painter, the title or subject, and the name of the whole work when you know it.",
      },
    },
    required: ["words"],
    additionalProperties: false,
  },
};
