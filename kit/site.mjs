// Build one museum desk: a complete agentic website around a set of records. The desks of this
// project and every desk made with the kit go through these functions.

import { cp, mkdir, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { deskNetwork, manifest } from "../scripts/networks.mjs";

const exec = promisify(execFile);
/** The official builder starts one process per network. A few at a time keep a shared computer usable. */
const AT_ONCE = 4;
let running = 0;
const queue = [];
/** @param {string} command @param {string[]} args */
async function run(command, args) {
  if (running >= AT_ONCE) await new Promise((resolve) => queue.push(resolve));
  running += 1;
  try {
    return await exec(command, args);
  } finally {
    running -= 1;
    queue.shift()?.();
  }
}
const ROOT = new URL("../", import.meta.url);
// Only a server-side runner uses these two, so the published sites leave them out.
const UNUSED = ["agent-runner.bundle.js", "langchain-runner.mjs"];

const HEADERS = (name) => `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: http://localhost:* http://127.0.0.1:*; font-src 'self'; connect-src 'self' https: http://localhost:* http://127.0.0.1:*; frame-src https: http://localhost:* http://127.0.0.1:*; object-src 'none'; base-uri 'self'
${[
  "/agent-manifest.json",
  `/${name}.network.json`,
  "/links.json",
  "/agent-mcp.json",
  "/.well-known/*",
  "/desk.json",
  "/pieces/*",
  "/img/*",
  "/data/*",
]
  .map((path) => `${path}\n  Access-Control-Allow-Origin: *`)
  .join("\n")}
/runtime/sandbox-worker.js
  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'
`;

const FUNCTION = `import { answer } from "../../../../core/guide.mjs";
import index from "../../../../guide-index.json" with { type: "json" };

export const onRequest = ({ request }) => answer(request, index);
`;

export const json = (path, value, pretty = false) => writeFile(path, `${JSON.stringify(value, null, pretty ? 2 : undefined)}\n`);

/** Files every site needs: runtime, core, guide, headers. */
export async function common(site, name, index, mode) {
  const publicDir = new URL("public/", site);
  await mkdir(publicDir, { recursive: true });
  await mkdir(new URL("functions/guide/v1/chat/", site), { recursive: true });
  // A published site loads nothing from the visitor's computer, and may still talk to a model
  // server running there, for a visitor who keeps the model on their own machine.
  const LOCAL = " http://localhost:* http://127.0.0.1:*";
  const headers = HEADERS(name);
  const published = headers
    .split(";")
    .map((directive) => (directive.includes("connect-src") ? directive : directive.replaceAll(LOCAL, "")))
    .join(";");
  await Promise.all([
    cp(new URL("vendor/agentic-web/runtime/", ROOT), new URL("runtime/", publicDir), {
      recursive: true,
      filter: (path) => !UNUSED.some((file) => path.endsWith(file)),
    }),
    cp(new URL("core/", ROOT), new URL("core/", publicDir), { recursive: true }),
    cp(new URL("core/", ROOT), new URL("core/", site), { recursive: true }),
    cp(new URL("studio/fonts/", ROOT), new URL("fonts/", publicDir), { recursive: true }),
    ...["base.css", "assistant.js", "progress.js", "dom.js", "favicon.svg"].map((file) =>
      cp(new URL(`studio/${file}`, ROOT), new URL(file, publicDir)),
    ),
    writeFile(new URL("functions/guide/v1/chat/completions.js", site), FUNCTION),
    json(new URL("guide-index.json", site), index),
    writeFile(new URL("_headers", publicDir), mode === "local" ? headers : published),
  ]);
  return publicDir;
}

/** Write the network and run the official builder and its checks on it. */
export async function network(publicDir, name, definition, site) {
  await Promise.all([
    writeFile(new URL(`${name}.hocon`, publicDir), `${JSON.stringify(definition, null, 2)}\n`),
    json(new URL("agent-manifest.json", publicDir), manifest({ name, samples: definition.metadata.sample_queries, ...site }), true),
    json(new URL("links.json", publicDir), { version: 1, networks: { [name]: {} } }, true),
  ]);
  const args = [
    fileURLToPath(new URL("vendor/agentic-web/scripts/build_network.mjs", ROOT)),
    fileURLToPath(new URL(`${name}.hocon`, publicDir)),
    "--manifest",
    fileURLToPath(new URL("agent-manifest.json", publicDir)),
  ];
  try {
    const { stdout } = await run(process.execPath, args);
    if (process.env.VERBOSE) console.log(stdout);
  } catch (error) {
    throw new Error(`The network ${name} does not pass the official builder:\n${error.stdout ?? ""}${error.stderr ?? ""}`, {
      cause: error,
    });
  }
}

/** Questions a visitor can put to a desk, from what it holds. */
export function samplesFor(records) {
  const [first, second = first] = records;
  return [`What do you hold of ${first.work ?? first.title}?`, `Where is the rest of ${second.title}?`];
}

/**
 * @param {{desk: any, records: any[], images: (ref: string) => URL, index: any, dist: URL, mode: string, studio: string}} options
 *   `images` gives the file of a record's picture
 */
export async function buildDesk({ desk, records, images, index, dist, mode, studio }) {
  const site = new URL(`${desk.id}/`, dist);
  const publicDir = await common(site, desk.network, index, mode);
  await cp(new URL("desk/", ROOT), publicDir, { recursive: true });
  await Promise.all(["pieces/", "img/"].map((folder) => mkdir(new URL(folder, publicDir), { recursive: true })));
  const slug = (ref) => ref.split(":")[1];
  const published = records.map((record) => ({ ...record, image: { ...record.image, src: `img/${slug(record.ref)}.webp` } }));
  const { id, museum, museums, city, country, at, site: home, url } = desk;
  await Promise.all([
    ...published.map((record) => json(new URL(`pieces/${slug(record.ref)}.json`, publicDir), record)),
    ...records.map((record) => cp(images(record.ref), new URL(`img/${slug(record.ref)}.webp`, publicDir))),
    json(new URL("desk.json", publicDir), {
      id,
      museum,
      museums,
      city,
      country,
      at,
      home,
      url,
      network: desk.network,
      studio,
      records: published,
    }),
  ]);
  await network(publicDir, desk.network, deskNetwork({ ...desk, samples: samplesFor(records) }), {
    frontMan: "registrar",
    brand: `The ${city} desk`,
    description: `Ask which pieces of cut-up paintings are held at ${museum}, ${city}.`,
    url,
    colour: "#1f4547",
    actions: ["find_pieces", "show_piece"],
    peers: [],
    note: "This desk asks no other site. Every site may ask it.",
  });
}
