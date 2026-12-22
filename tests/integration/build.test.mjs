// Build the sites for the web, then read them the way another site and the official checker do.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { build } from "../../scripts/build.mjs";
import { parseHeaders, serveSite } from "../../scripts/serve.mjs";

const OUT = `.test-build-${process.pid}`;
const dist = new URL(`../../${OUT}/`, import.meta.url);
let built;
let sites;
before(async () => {
  built = await build({ mode: "production", out: OUT });
  sites = JSON.parse(await readFile(new URL("sites.json", dist), "utf8"));
});
after(() => rm(dist, { recursive: true, force: true }));

const read = async (site, path) => readFile(new URL(`${site}/public/${path}`, dist), "utf8");
const readJson = async (site, path) => JSON.parse(await read(site, path));

test("one frame and one desk for each museum that holds a piece", () => {
  assert.equal(sites.length, built.desks.length + 1);
  assert.equal(sites[0].url, "https://rejoined.pages.dev");
  assert.ok(sites.slice(1).every((site) => /^https:\/\/rejoined-[a-z-]+\.pages\.dev$/.test(site.url)));
});

test("every site publishes a manifest, its network and a runtime", async () => {
  for (const { name, network } of sites) {
    const manifest = await readJson(name, "agent-manifest.json");
    assert.equal(manifest.networks[0].name, network);
    assert.ok((await readJson(name, manifest.networks[0].hocon.slice(2))).tools.length);
    assert.ok(existsSync(new URL(`${name}/public/runtime/index.js`, dist)));
  }
});

test("the frame may call the desks and nobody else, and a desk calls nobody", async () => {
  const frame = await readJson("studio", "agent-manifest.json");
  assert.deepEqual([...frame.allowed_peers].sort(), built.desks.map((desk) => desk.url).sort());
  assert.equal(frame.peer_policy.mode, "closed");
  for (const { name } of sites.slice(1)) assert.deepEqual((await readJson(name, "agent-manifest.json")).allowed_peers, []);
});

test("the frame publishes only the first piece of each painting: the others stay with their desks", async () => {
  const { starts, works } = await readJson("studio", "data/studio.json");
  assert.equal(starts.length, works.length);
  const pictures = await readdir(new URL("studio/public/img/", dist));
  assert.deepEqual(pictures.sort(), works.map((work) => `${work.start.replace(":", "-")}.webp`).sort());
  assert.ok(works.every((work) => !("pieces" in work)));
});

test("other sites can read a desk's records and pictures, and a published site loads nothing from the visitor's computer", async () => {
  const rules = parseHeaders(await read("berlin", "_headers"));
  const headers = (path) => Object.fromEntries(rules.filter((rule) => rule.pattern.test(path)).flatMap((rule) => rule.headers));
  for (const path of ["/agent-manifest.json", "/berlin_desk.network.json", "/pieces/magi.json", "/img/magi.webp"])
    assert.equal(headers(path)["Access-Control-Allow-Origin"], "*", path);
  const policy = headers("/")["Content-Security-Policy"];
  const directive = (name) => policy.split(";").find((part) => part.trim().startsWith(name));
  assert.doesNotMatch(directive("script-src"), /https?:/);
  assert.doesNotMatch(directive("img-src"), /localhost/);
});

test("no published file holds a path of this computer or a key", async () => {
  for (const { name } of sites) {
    const files = (await readdir(new URL(`${name}/public/`, dist), { recursive: true })).filter(
      (file) => /\.(json|js|html|css|hocon)$/.test(file) && !file.startsWith("runtime"),
    );
    for (const file of files)
      assert.doesNotMatch(await read(name, file.replaceAll("\\", "/")), /[A-Z]:\\|\/Users\/|sk-[A-Za-z0-9]{16}/, `${name}/${file}`);
  }
});

test("the guide answers over HTTP at the address the manifest gives", async () => {
  const url = "http://127.0.0.1:8599";
  const server = await serveSite(new URL("studio/", dist), url);
  try {
    const ask = (init) => fetch(`${url}/guide/v1/chat/completions`, init);
    const body = JSON.stringify({
      messages: [{ role: "user", content: "Find the rest." }],
      tools: [{ function: { name: "website_get_frame" } }, { function: { name: "website_place_pieces" } }],
    });
    const reply = await (await ask({ method: "POST", body })).json();
    assert.equal(reply.choices[0].message.tool_calls[0].function.name, "website_get_frame");
    assert.equal((await ask({ method: "OPTIONS" })).headers.get("access-control-allow-origin"), "*");
    assert.equal((await fetch(`${url}/_headers`)).status, 404);
    assert.equal((await fetch(`${url}/nothing-here`)).status, 404);
  } finally {
    await new Promise((resolve) => (server.closeAllConnections(), server.close(resolve)));
  }
});

test("an unknown build mode is refused", async () => {
  await assert.rejects(build({ mode: "moon", out: join(tmpdir(), "never") }), /Unknown mode/);
  assert.ok(await mkdtemp(join(tmpdir(), "rejoined-")));
});
