// Reads the collection: the desks, the works and their pieces, and checks that they hold together.

import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { checkFit } from "../core/fit.mjs";
import { prove } from "../core/proof.mjs";

const ROOT = new URL("../", import.meta.url);

/** @param {string} path */
export const readJson = async (path) => JSON.parse(await readFile(new URL(path, ROOT), "utf8"));

/** Straight quotation marks and hyphens in prose become printed ones. */
export const printed = (text) =>
  text
    .replace(/(^|[\s([])"/g, "$1\u201c")
    .replace(/"/g, "\u201d")
    .replace(/(?<=\p{L})'(?=\p{L})/gu, "\u2019")
    .replace(/(?<=s)'(?=\s)/g, "\u2019");

/**
 * The proof that joins two pieces, on the side the collection gives them.
 *
 * @param {any} work
 * @param {any} piece
 * @param {any} neighbour
 */
export function proofOf(work, piece, neighbour) {
  const wholes = [work.title, ...work.names];
  const join = work.joins.find((entry) => entry.piece === piece.ref && entry.next_to === neighbour.ref);
  return (join && prove(piece, neighbour, { wholes, side: join.side })) ?? prove(piece, neighbour, { wholes });
}

export async function loadCollection() {
  const desks = await readJson("collection/desks.json");
  const files = (await readdir(new URL("collection/works/", ROOT))).filter((name) => name.endsWith(".json")).sort();
  const deskOf = new Map(desks.map((desk) => [desk.id, desk]));
  const problems = [];
  const works = await Promise.all(files.map((file) => readJson(`collection/works/${file}`)));
  works.sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99) || a.id.localeCompare(b.id));
  const records = new Map();
  const add = (piece, work) => {
    const desk = deskOf.get(piece.ref.split(":")[0]);
    if (!desk) return problems.push(`${piece.ref}: no such desk`);
    if (records.has(piece.ref)) problems.push(`${piece.ref} appears twice`);
    if (!existsSync(new URL(`collection/img/${piece.ref.replace(":", "/")}.webp`, ROOT))) problems.push(`${piece.ref}: no image`);
    if (!piece.texts.length) problems.push(`${piece.ref}: no words from a record`);
    const { id, museum, museums, city, country } = desk;
    return records.set(piece.ref, { ...piece, desk: id, museum, museums, city, country, ...(work ? { work } : {}) });
  };
  // Paintings by the same painters that were never cut, so that a desk can also say "this one is whole".
  for (const piece of await readJson("collection/whole.json")) add(piece, "");
  for (const work of works) {
    for (const piece of work.pieces) add(piece, work.title);
    for (const slot of work.slots) {
      const record = records.get(slot.ref);
      if (!record) problems.push(`${work.id}: no piece ${slot.ref}`);
      else if (slot.x < -0.01 || slot.y < -0.01 || slot.x + record.width > work.width + 0.5 || slot.y + record.height > work.height + 0.5)
        problems.push(`${work.id}: ${slot.ref} stands outside the frame`);
    }
    if (work.slots.length !== work.pieces.length) problems.push(`${work.id}: ${work.pieces.length} pieces for ${work.slots.length} places`);
    if (!work.slots.some((slot) => slot.ref === work.start)) problems.push(`${work.id}: the first piece has no place`);
    for (const { piece, next_to, side } of work.joins) {
      const pair = [records.get(piece), records.get(next_to)];
      const proof = pair[0] && pair[1] && prove(pair[0], pair[1], { wholes: [work.title, ...work.names], side });
      if (!proof) problems.push(`${work.id}: nothing proves that ${piece} goes ${side} ${next_to}`);
    }
    for (const piece of work.pieces)
      for (const other of work.pieces)
        if (
          piece !== other &&
          records.has(piece.ref) &&
          records.has(other.ref) &&
          !proofOf(work, records.get(piece.ref), records.get(other.ref))
        )
          problems.push(`${work.id}: no record joins ${piece.ref} to ${other.ref}`);
  }
  const register = await readJson("collection/register.json");
  for (const { id, title, pieces, countries, work } of register) {
    if (!/^Q\d+$/.test(id) || !title || pieces < 2 || countries.length < 2) problems.push(`register: ${id} ${title} is not complete`);
    if (work && !works.some((entry) => entry.id === work)) problems.push(`register: ${id} names no work of the page`);
  }
  return { desks, works, records, register, problems };
}

export { checkFit };
