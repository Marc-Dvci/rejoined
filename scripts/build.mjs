// Build the frame and the museum desks into dist/<site>/public, each with its own agent network.
//
//   node scripts/build.mjs [--mode local|production] [--out dist]

import { cp, mkdir, readdir, rm } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { apart } from "../core/geo.mjs";
import { buildDesk, common, json, network } from "../kit/site.mjs";
import { loadCollection, printed, proofOf, readJson } from "./collection.mjs";
import { studioNetwork } from "./networks.mjs";

const ROOT = new URL("../", import.meta.url);
const imageOf = (ref) => new URL(`collection/img/${ref.replace(":", "/")}.webp`, ROOT);

/** @param {{mode?: string, out?: string}} [options] */
export async function build({ mode = "local", out = "dist" } = {}) {
  const collection = await loadCollection();
  if (collection.problems.length) throw new Error(`The collection has problems:\n${collection.problems.join("\n")}`);
  const sites = (await readJson("sites.json"))[mode];
  if (!sites) throw new Error(`Unknown mode "${mode}".`);
  const dist = new URL(`${out}/`, ROOT);
  await rm(dist, { recursive: true, force: true });

  const held = (desk) => [...collection.records.values()].filter((record) => record.desk === desk.id);
  const desks = collection.desks
    .filter((desk) => held(desk).length)
    .map((desk, i) => ({
      ...desk,
      network: `${desk.id.replace(/-/g, "_")}_desk`,
      url: sites.desk.replace("{site}", desk.id).replace("{port}", String((sites.firstPort ?? 0) + i)),
    }));
  const works = collection.works.map((work) => publishWork(work, collection));
  const index = {
    desks: desks.map(({ id, network: name, museum, city }) => ({ id, network: name, museum, city })),
    works: works.map(({ id, title, names, maker, slots, gaps, start, after }) => ({
      id,
      title,
      names,
      maker,
      slots,
      gaps: gaps.filter((gap) => gap.what).map(({ what }) => ({ what })),
      start,
      after,
    })),
    register: collection.register,
    proofs: Object.fromEntries(
      collection.works.flatMap((work) =>
        work.slots.flatMap(({ ref: piece }) =>
          work.slots
            .filter(({ ref }) => ref !== piece)
            .map(({ ref: other }) => {
              const { side, words } = proofOf(work, collection.records.get(piece), collection.records.get(other));
              return [`${piece}|${other}`, { side, words }];
            }),
        ),
      ),
    ),
  };
  await Promise.all([
    buildStudio({ works, desks, collection, index, sites, dist, mode }),
    ...desks.map((desk) =>
      buildDesk({
        desk,
        records: held(desk),
        images: imageOf,
        index: { desks: [], works: [], proofs: {} },
        dist,
        mode,
        studio: sites.studio,
      }),
    ),
  ]);
  await json(
    new URL("sites.json", dist),
    [
      { name: "studio", url: sites.studio, network: "restoration_studio" },
      ...desks.map(({ id, url, network: name }) => ({ name: id, url, network: name })),
    ],
    true,
  );
  return { mode, studio: sites.studio, desks, works };
}

/** A work as the frame site knows it: places and sizes, and nothing of what the other desks hold. */
export function publishWork(work, { records, desks }) {
  const { pieces, ...rest } = work;
  const slots = work.slots.map(({ ref, x, y }) => {
    const { title, titles, width, height, desk, museum, city, shape } = records.get(ref);
    return { ref, x, y, w: width, h: height, title, titles, desk, museum, city, ...(shape ? { shape } : {}) };
  });
  const places = [...new Set(slots.map((slot) => slot.desk))].map((id) => desks.find((desk) => desk.id === id).at);
  return {
    ...rest,
    before: printed(work.before ?? ""),
    after: printed(work.after ?? ""),
    slots,
    apart: apart(places),
    museums: places.length,
  };
}

async function buildStudio({ works, desks, collection, index, sites, dist, mode }) {
  const publicDir = await common(new URL("studio/", dist), "restoration_studio", index, mode);
  await mkdir(new URL("data/", publicDir), { recursive: true });
  await mkdir(new URL("img/", publicDir), { recursive: true });
  const own = (await readdir(new URL("studio/", ROOT))).filter((file) => file !== "fonts");
  const first = (ref) => `img/${ref.replace(":", "-")}.webp`;
  const starts = works.map(({ start }) => ({
    ...collection.records.get(start),
    image: { ...collection.records.get(start).image, src: first(start) },
  }));
  await Promise.all([
    ...own.map((file) => cp(new URL(`studio/${file}`, ROOT), new URL(file, publicDir), { recursive: true })),
    ...works.map(({ start }) => cp(imageOf(start), new URL(first(start), publicDir))),
    json(new URL("data/register.json", publicDir), collection.register),
    json(new URL("data/studio.json", publicDir), {
      desks: desks.map(({ id, network: name, museum, city, country, language, at, url }) => ({
        id,
        network: name,
        museum,
        city,
        country,
        language,
        at,
        url,
      })),
      works,
      starts,
    }),
  ]);
  await network(publicDir, "restoration_studio", studioNetwork(desks), {
    frontMan: "restorer",
    brand: "Rejoined",
    description: "Ask where the rest of a painting is, and see its pieces together again.",
    url: sites.studio,
    colour: "#1f4547",
    actions: ["get_frame", "open_work", "start_frame", "place_pieces", "clear_frame", "get_loan_file", "write_letters"],
    peers: desks.map((desk) => new URL(desk.url).origin),
    note: "The frame asks the museum desks, each after the visitor agrees.",
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const option = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`);
    return at > 0 ? process.argv[at + 1] : fallback;
  };
  const started = Date.now();
  const { mode, studio, desks, works } = await build({ mode: option("mode", "local"), out: option("out", "dist") });
  console.log(
    `Built the frame and ${desks.length} desks for ${mode}, ${works.length} works, in ${((Date.now() - started) / 1000).toFixed(1)} s. Open ${studio}`,
  );
}
