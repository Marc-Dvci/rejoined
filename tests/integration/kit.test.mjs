// The kit a museum uses: from one file and a picture to a desk that answers.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { problemsOf } from "../../kit/make-desk.mjs";
import { findPieces } from "../../core/registrar.mjs";

const run = promisify(execFile);
const at = (path) => fileURLToPath(new URL(`../../${path}`, import.meta.url));
const example = JSON.parse(await readFile(at("kit/example.json"), "utf8"));
let folder;
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "rejoined-kit-"));
  await copyFile(at("collection/img/washington/miser.webp"), join(folder, "left-wing.webp"));
});
after(() => rm(folder, { recursive: true, force: true }));
const make = (file, ...more) =>
  run(process.execPath, [
    at("kit/make-desk.mjs"),
    file,
    "--images",
    folder,
    "--url",
    "https://desk.example",
    "--out",
    join(folder, "out"),
    ...more,
  ]);

test("the example file becomes a desk that passes the official builder and finds its piece", async () => {
  const { stdout } = await make(at("kit/example.json"));
  assert.match(stdout, /https:\/\/desk\.example\/ghent_desk/);
  const published = pathToFileURL(join(folder, "out", "ghent", "public", "desk.json"));
  const desk = JSON.parse(await readFile(published, "utf8"));
  assert.equal(findPieces(desk, { words: "left wing triptych" }).pieces[0].ref, "ghent:left-wing");
  const manifest = JSON.parse(await readFile(new URL("agent-manifest.json", published), "utf8"));
  assert.equal(manifest.networks[0].front_man, "registrar");
});

test("a missing picture stops the build and is named", async () => {
  const file = join(folder, "second.json");
  await writeFile(file, JSON.stringify({ ...example, records: [{ ...example.records[0], ref: "ghent:right-wing" }] }));
  await assert.rejects(make(file), (error) => /ghent:right-wing: no picture right-wing\.webp/.test(error.stderr));
});

test("a file with mistakes is answered with every mistake at once, in plain words", () => {
  const problems = problemsOf({ id: "Ghent!", records: [{ ref: "bruges:x", title: "X", height: 0, texts: [{ words: "Alone." }] }] }).join(
    "\n",
  );
  for (const words of [
    '"id" must be a short name',
    '"museum" is missing',
    '"at" must hold the latitude',
    "the ref must start with",
    '"height" must be in centimetres',
    "each text needs its words, its publisher and its web address",
  ])
    assert.ok(problems.includes(words), words);
  assert.deepEqual(problemsOf(example), []);
});

test("without a file the command explains itself", async () => {
  await assert.rejects(run(process.execPath, [at("kit/make-desk.mjs")]), (error) => /--images pictures --url/.test(error.stdout));
});
