// A museum desk in a real browser, and the page about opening one.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import AxeBuilder from "@axe-core/playwright";
import { start } from "./browser.mjs";

let run;
before(async () => (run = await start()));
after(() => run.stop());

const site = (name) => run.sites.find((entry) => entry.name === name).url;
const open = async (url) => {
  const page = await run.page({ reducedMotion: "reduce" });
  await page.goto(url);
  return page;
};
const violations = async (page) =>
  (await new AxeBuilder({ page }).analyze()).violations.map(
    ({ id, nodes }) => `${id}: ${nodes[0].target} ${nodes[0].failureSummary?.slice(0, 160)}`,
  );

test("the Berlin desk shows its seven pieces and says whose site it is", async () => {
  const page = await open(`${site("berlin")}/`);
  await page.waitForSelector("#pieces li:nth-child(7)");
  assert.match(await page.textContent("#about"), /independent desk/);
  assert.match(await page.textContent("#network-url"), /berlin_desk$/);
});

test("its registrar answers a visitor without a key, from the records", async () => {
  const page = await open(`${site("berlin")}/`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
  await page.fill("#ns-input", "What do you hold of the Pisa Altarpiece?");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => /berlin:magi/.test(document.querySelector("#ns-msgs").textContent));
});

test("accessibility: no violation on a desk or on the page about opening one", async () => {
  const desk = await open(`${site("washington")}/`);
  await desk.waitForFunction(() => document.documentElement.dataset.ready === "true");
  assert.deepEqual(await violations(desk), []);
  assert.deepEqual(await violations(await open(`${site("studio")}/kit.html`)), []);
  assert.deepEqual(run.problems, []);
});
