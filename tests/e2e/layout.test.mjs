// How the frame site holds together: on a phone, at five window sizes, and for a screen reader.

import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import AxeBuilder from "@axe-core/playwright";
import { start } from "./browser.mjs";

let run;
before(async () => (run = await start()));
after(() => run.stop());

const HOME = () => run.sites[0].url;
const open = async (hash = "", options = {}) => {
  const page = await run.page(options);
  await page.goto(`${HOME()}/${hash}`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
  return page;
};
const settled = (page) => page.waitForFunction(() => !document.body.classList.contains("busy"));
const rejoin = async (page) => {
  await page.click("#find");
  await page.click(".slip .all");
  await settled(page);
};
const clean = () => assert.deepEqual(run.problems.splice(0), []);

test("nothing is wider than a phone, and the slip stays in reach", async () => {
  const page = await open("#duccio", { viewport: { width: 390, height: 844 } });
  assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  await page.click("#find");
  const slip = await page.locator(".slip").boundingBox();
  assert.ok(slip.y >= 0 && slip.y + slip.height <= 844);
  clean();
});

for (const [name, act] of [
  ["as it opens", async () => {}],
  ["with a slip to sign", async (page) => page.click("#find")],
  ["with a finished painting", rejoin],
  ["with a record open", async (page) => page.click(".piece")],
  ["with the settings open", async (page) => page.click("#open-assistant")],
])
  test(`accessibility: no violation ${name}`, async () => {
    const page = await open("", { reducedMotion: "reduce" });
    await act(page);
    const { violations } = await new AxeBuilder({ page }).analyze();
    assert.deepEqual(
      violations.map(({ id, nodes }) => `${id}: ${nodes[0].target} ${nodes[0].failureSummary?.slice(0, 160)}`),
      [],
    );
  });

test("at five window sizes, every painting opens with its question and its button in view, and nothing overlaps", async () => {
  const works = ["ladies", "bosch", "cimabue", "chopin", "ghissi", "duccio", "piero", "masaccio"];
  const sizes = [
    [1366, 650],
    [1280, 720],
    [1440, 900],
    [1920, 1080],
    [390, 844],
  ];
  const wrong = await Promise.all(
    sizes.map(async ([width, height]) => {
      const page = await open("", { viewport: { width, height } });
      const seen = [];
      for (const id of works) {
        const found = await page.evaluate(async (work) => {
          const { studio } = await import("/studio.js");
          studio.show(work);
          const box = (selector) => document.querySelector(selector).getBoundingClientRect();
          // The first piece of this painting is painted in, and has come to rest.
          const { ref } = studio.frame.pieces[0].record;
          const place = () => (document.querySelector(`.piece.ready[data-ref="${ref}"]`) ? JSON.stringify(box(".piece")) : "");
          for (let last = "", still = 0; still < 3;) {
            await new Promise((done) => setTimeout(() => requestAnimationFrame(done), 40));
            const now = place();
            still = now && now === last ? still + 1 : 0;
            last = now;
          }
          const [title, button, story, piece] = ["#title", "#find", "#story", ".piece"].map(box);
          const over = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
          return [
            title.top < 0 && "question above the window",
            button.bottom > innerHeight && "button below the window",
            document.documentElement.scrollWidth > innerWidth && "wider than the window",
            [title, story, button].some((words) => over(words, piece)) && "words over the painting",
          ].filter(Boolean);
        }, id);
        seen.push(...found.map((what) => `${width} x ${height}, ${id}: ${what}`));
      }
      return seen;
    }),
  );
  assert.deepEqual(wrong.flat(), []);
  clean();
});
