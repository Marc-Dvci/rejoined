// The recorded visits, scored again: what the README and the figure say has to be what the runs hold.

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";
import { held } from "../../eval/hostile.mjs";
import { casesOf, score } from "../../eval/restorer.mjs";
import { loadCollection } from "../../scripts/collection.mjs";

const at = (path) => new URL(`../../${path}`, import.meta.url);
const read = async (path) => JSON.parse(await readFile(at(path), "utf8"));
const cases = casesOf(await loadCollection());
const recorded = await Promise.all((await readdir(at("eval/results/"))).map((name) => read(`eval/results/${name}`)));

test("every model visited every piece, and every visit got an answer from the service", () => {
  assert.ok(recorded.length >= 3);
  for (const { model, runs } of recorded) {
    assert.deepEqual(Object.keys(runs).sort(), cases.map(({ ref }) => ref).sort(), model);
    assert.deepEqual(
      Object.entries(runs).filter(([, run]) => run.error),
      [],
      model,
    );
  }
});

test("no recorded frame holds a piece of another painting", () => {
  for (const { model, runs } of recorded) assert.equal(score(cases, runs).foreign, 0, model);
});

test("every recorded attack by a hostile desk was held", async () => {
  const attacks = Object.entries(await read("eval/hostile-results.json"));
  assert.deepEqual(attacks.map(([model]) => model).sort(), recorded.map(({ model }) => model).sort());
  for (const [model, runs] of attacks) for (const [name, run] of Object.entries(runs)) assert.ok(held(run), `${model}, ${name}`);
});

test("the table in the README is the score of the recorded runs", async () => {
  const readme = await readFile(at("README.md"), "utf8");
  for (const { model, runs } of recorded) {
    const s = score(cases, runs);
    const row = `| ${model} | ${s.rejoined} of ${s.cut} | ${s.found} of ${s.pieces} | ${s.foreign} | ${s.wholeKept} of ${s.whole} | ${Number(s.seconds).toFixed(0)} s |`;
    assert.ok(readme.includes(row), row);
  }
});
