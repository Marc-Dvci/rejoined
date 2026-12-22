// Open a desk for a museum: a complete agentic website from one file of records and a folder of pictures.
//
//   node kit/make-desk.mjs my-museum.json --images pictures --url https://my-desk.example [--out desks]
//
// The file has the shape of kit/example.json. Each record needs a picture named after it, as WebP.

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { buildDesk } from "./site.mjs";

const NEEDED = ["ref", "title", "maker", "year", "from", "to", "medium", "height", "width", "credit", "url", "texts"];

/**
 * What stops a file from becoming a desk, in words a registrar can act on.
 *
 * @param {any} file
 * @returns {string[]}
 */
export function problemsOf(file) {
  const problems = [];
  if (!/^[a-z][a-z0-9-]*$/.test(file.id ?? "")) problems.push('"id" must be a short name in lower case, such as "ghent".');
  for (const field of ["museum", "city", "country", "site"]) if (!file[field]) problems.push(`"${field}" is missing.`);
  if (!Array.isArray(file.at) || file.at.length !== 2) problems.push('"at" must hold the latitude and the longitude of the museum.');
  if (!file.records?.length) problems.push('"records" is empty.');
  const seen = new Set();
  for (const record of file.records ?? []) {
    const name = record.ref ?? record.title ?? "A record";
    for (const field of NEEDED) if (record[field] === undefined || record[field] === "") problems.push(`${name}: "${field}" is missing.`);
    if (record.ref && !new RegExp(`^${file.id}:[a-z0-9][a-z0-9-]*$`).test(record.ref))
      problems.push(`${name}: the ref must start with "${file.id}:".`);
    if (seen.has(record.ref)) problems.push(`${name} appears twice.`);
    seen.add(record.ref);
    for (const side of ["height", "width"])
      if (record[side] !== undefined && !(record[side] > 0 && record[side] < 2000))
        problems.push(`${name}: "${side}" must be in centimetres.`);
    for (const text of record.texts ?? [])
      if (!text.words || !text.publisher || !/^https?:\/\//.test(text.url ?? ""))
        problems.push(`${name}: each text needs its words, its publisher and its web address.`);
  }
  return problems;
}

/**
 * @param {{file: any, images: string, url: string, out: URL, studio?: string, mode?: string}} options
 */
export async function makeDesk({ file, images, url, out, studio = "https://rejoined.pages.dev", mode = "production" }) {
  const problems = problemsOf(file);
  const picture = (ref) => pathToFileURL(resolve(images, `${ref.split(":")[1]}.webp`));
  for (const { ref } of file.records ?? [])
    if (ref && !existsSync(picture(ref))) problems.push(`${ref}: no picture ${basename(picture(ref).pathname)}.`);
  if (problems.length) throw new Error(`This desk cannot open yet:\n${problems.join("\n")}`);
  const { id, museum, museums = [], city, country } = file;
  const desk = { ...file, museums, network: `${id.replace(/-/g, "_")}_desk`, url: url.replace(/\/$/, "") };
  const records = file.records.map((record) => ({
    titles: [],
    inventory: "",
    image: { credit: record.credit },
    ...record,
    desk: id,
    museum,
    museums,
    city,
    country,
  }));
  await buildDesk({ desk, records, images: picture, index: { desks: [], works: [], proofs: {} }, dist: out, mode, studio });
  return { folder: new URL(`${id}/`, out), network: `${desk.url}/${desk.network}` };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const option = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 ? process.argv[at + 1] : fallback;
  };
  const [path] = process.argv.slice(2).filter((entry, i, all) => !entry.startsWith("--") && !all[i - 1]?.startsWith("--"));
  const url = option("url", "");
  if (!path || !url) {
    console.log("node kit/make-desk.mjs my-museum.json --images pictures --url https://my-desk.example [--out desks]");
    process.exitCode = 1;
  } else {
    try {
      const { folder, network } = await makeDesk({
        file: JSON.parse(await readFile(path, "utf8")),
        images: option("images", "."),
        url,
        out: pathToFileURL(`${resolve(option("out", "desks"))}/`),
      });
      console.log(
        `Your desk is in ${decodeURIComponent(folder.pathname).replace(/^\/(?=\w:)/, "")}public. Publish that folder at ${url}.\nOther agentic sites reach it at ${network}.`,
      );
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
