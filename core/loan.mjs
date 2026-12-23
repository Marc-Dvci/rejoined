// The loan file: what to borrow, from whom, and a letter to each museum. Code writes the facts about
// every object. A model may write the sentences around them, and may not bring in a number.

import { tidy } from "./text.mjs";

const refuse = (reason) => ({ ok: false, reason });

/** @param {any} record */
export const objectLines = (record) =>
  [
    `${record.maker}, ${record.title}`,
    [record.year, record.medium].filter(Boolean).join(", "),
    record.unsized ? "" : `${record.height} × ${record.width} cm`,
    record.inventory ? `Inventory number ${record.inventory}` : "",
    record.credit ?? "",
  ].filter(Boolean);

/** The same facts as one sentence or two, for the page and the printed letter. */
export const objectText = (record) => {
  const [name, making, ...rest] = objectLines(record);
  const size = record.unsized ? [] : [rest.shift()];
  return `${[name, making, ...size].join(", ")}. ${rest.map((line) => `${line.replace(/\.$/, "")}.`).join(" ")}`.trim();
};

/**
 * One request per museum, in the order the pieces were found.
 *
 * @param {{record: any}[]} pieces
 */
export function requests(pieces) {
  const byDesk = new Map();
  for (const { record } of pieces) {
    const entry = byDesk.get(record.desk) ?? {
      desk: record.desk,
      museum: record.museum,
      city: record.city,
      country: record.country,
      records: [],
    };
    entry.records.push(record);
    byDesk.set(record.desk, entry);
  }
  return [...byDesk.values()];
}

/**
 * The letter code can write alone.
 *
 * @param {{museum: string, records: any[]}} request
 * @param {{work: string, maker: string, others: string[], waiting?: number, show: {host: string, from: string, to: string}}} context
 */
export function plainLetter({ museum, records }, { work, maker, others, waiting = 0, show }) {
  const what = records.length === 1 ? `\u201c${records[0].title}\u201d` : `the ${records.length} pieces listed below`;
  const host = show.host || "our museum";
  const when = show.from && show.to ? ` from ${show.from} to ${show.to}` : "";
  return {
    subject: `Loan request: ${records.map((record) => record.title).join(", ")}`,
    body: [
      `To the registrar, ${museum}`,
      `We are preparing an exhibition at ${host}${when} that brings together the surviving pieces of \u201c${work}\u201d by ${maker}. We would be grateful to borrow ${what}.`,
      others.length
        ? `We are writing to the other museums that hold a piece of the same work: ${others.join("; ")}.`
        : waiting
          ? "More pieces of the same work survive, and we are writing to every museum that holds one."
          : "Every surviving piece of this work is in your collection.",
      "We would be glad to send our facility report and to discuss dates, transport and insurance.",
    ].join("\n\n"),
  };
}

/**
 * A date such as "1 March 2029", as a letter in another language writes it. Any other text stays as it is.
 *
 * @param {string} date
 * @param {string} lang
 */
export function dateIn(date, lang) {
  const time = /^\d{1,2} \p{L}+ \d{4}$/u.test(tidy(date)) ? Date.parse(`${tidy(date)} UTC`) : NaN;
  return Number.isNaN(time)
    ? date
    : new Date(time).toLocaleDateString(lang === "en" ? "en-GB" : lang, {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      });
}

/** The numbers in a text, written the way records write them. */
const numbers = (text) => (tidy(text).match(/\d+(?:[.,]\d+)*/g) ?? []).map((number) => number.replace(/,(?=\d{1,2}$)/, "."));

/**
 * Check a letter an agent wrote: it names what it asks for, and every number in it comes from the
 * museum's record or from the exhibition's dates.
 *
 * @param {{subject: string, body: string}} letter
 * @param {{records: any[]}} request
 * @param {{from: string, to: string}} show
 */
export function checkLetter({ subject, body }, { records }, show) {
  if (tidy(body).length < 120) return refuse("The letter is too short to be sent. Write three or four short paragraphs.");
  const known = new Set(numbers([...records.flatMap(objectLines), show.from, show.to, String(records.length)].join(" ")));
  const strange = [...new Set(numbers(`${subject} ${body}`))].filter((number) => !known.has(number));
  if (strange.length)
    return refuse(
      `These numbers are not in the record or the exhibition's dates: ${strange.join(", ")}. Take them out. The page adds the object's data under the letter.`,
    );
  return { ok: true };
}
