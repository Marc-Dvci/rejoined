// The frame site in a real browser: the visitor's path without a key, on the built sites.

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
const refs = (page) => page.$$eval(".piece", (nodes) => nodes.map((node) => node.dataset.ref).sort());
const settled = (page) => page.waitForFunction(() => !document.body.classList.contains("busy"));
const rejoin = async (page) => {
  await page.click("#find");
  await page.click(".slip .all");
  await settled(page);
};
const clean = () => assert.deepEqual(run.problems.splice(0), []);

test("the page opens on one piece and a question, and has contacted no museum desk", async () => {
  const page = await run.page();
  const contacted = [];
  page.on("request", (request) => contacted.push(new URL(request.url()).origin));
  await page.goto(`${HOME()}/`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === "true");
  assert.deepEqual(await refs(page), ["venice:ladies"]);
  assert.match(await page.textContent("#title"), /Who are they waiting for\?/);
  assert.deepEqual([...new Set(contacted)], [HOME()]);
  clean();
});

test("the slip names the museum, its site and the exact request before anything is sent", async () => {
  const page = await open();
  await page.click("#find");
  const slip = await page.textContent(".slip");
  assert.match(slip, /Ask the Los Angeles desk\?/);
  assert.match(slip, /an independent website built from published sources on the pieces at the J\. Paul Getty Museum, /);
  assert.match(slip, /which pieces of it do you hold\?/);
  assert.deepEqual(await refs(page), ["venice:ladies"]);
  clean();
});

test("after a yes, the piece comes from its own desk, and the picture answers its question", async () => {
  const page = await open();
  await page.click("#find");
  await page.click(".slip .yes");
  await settled(page);
  assert.deepEqual(await refs(page), ["los-angeles:hunting", "venice:ladies"]);
  const source = await page.getAttribute('.piece[data-ref="los-angeles:hunting"] img', "src");
  assert.notEqual(new URL(source, HOME()).origin, HOME());
  assert.match(await page.textContent("#title"), /waiting for the hunters/);
  assert.match(await page.textContent("#holders"), /9,900 km apart/);
  clean();
});

test("after a no, the place stays empty and the page says who was not asked", async () => {
  const page = await open();
  await page.click("#find");
  await page.click(".slip .no");
  await settled(page);
  assert.deepEqual(await refs(page), ["venice:ladies"]);
  assert.match(await page.textContent("#status"), /Los Angeles/);
  assert.equal(await page.isVisible("#find"), true);
  clean();
});

test("the two halves of Carpaccio's panel touch, at the same scale", async () => {
  const page = await open();
  await rejoin(page);
  await page.waitForTimeout(1700);
  const box = (ref) => page.locator(`.piece[data-ref="${ref}"]`).boundingBox();
  const [top, bottom] = [await box("los-angeles:hunting"), await box("venice:ladies")];
  assert.ok(Math.abs(top.y + top.height - bottom.y) < 8, "the edges meet");
  assert.ok(Math.abs(top.height / bottom.height - 75.6 / 94) < 0.02, "true scale");
});

for (const [id, pieces] of [
  ["bosch", 4],
  ["cimabue", 3],
  ["chopin", 2],
  ["ghissi", 8],
  ["piero", 8],
  ["masaccio", 11],
])
  test(`${id}: ${pieces} pieces come together in one question`, async () => {
    const page = await open(`#${id}`);
    await rejoin(page);
    assert.equal((await refs(page)).length, pieces);
    assert.equal(await page.textContent("#next"), "Next painting");
    clean();
  });

test("duccio: a row spread over six museums takes two questions", async () => {
  const page = await open("#duccio");
  await rejoin(page);
  assert.match(await page.textContent("#status"), /Ask once more/);
  await page.click("#find");
  await settled(page);
  assert.equal((await refs(page)).length, 8);
  clean();
});

test("a painting named in the question box opens, and its museums are asked", async () => {
  const page = await open();
  await page.fill("#ask-input", "I am standing in front of the Ship of Fools in Paris. Where is the rest?");
  await page.keyboard.press("Enter");
  await page.click(".slip .all");
  await settled(page);
  assert.equal((await refs(page)).length, 4);
  assert.match(await page.textContent("#work-title"), /Bosch/);
  clean();
});

test("a painting that was never cut brings nothing into the frame", async () => {
  const page = await open();
  await page.fill("#ask-input", "Where is the rest of the Mona Lisa?");
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () =>
      /do not know this painting|Nothing new|no answer/i.test(document.querySelector("#status").textContent) ||
      document.querySelector(".slip"),
  );
  assert.deepEqual(await refs(page), ["venice:ladies"]);
});

test("a piece opens its record: size, inventory number, and the sentence that proved it", async () => {
  const page = await open();
  await rejoin(page);
  await page.click('.piece[data-ref="los-angeles:hunting"]');
  const record = await page.textContent("#record");
  for (const words of ["79.PB.72", "75.6 × 63.8 cm", "both records agree", "63.8 and 63.5 cm"]) assert.ok(record.includes(words), words);
  assert.match(await page.textContent("#record mark"), /Correr Museum/);
  await page.keyboard.press("Escape");
  assert.equal(await page.isVisible("#record"), false);
  clean();
});

test("when another museum's record let a piece in, that sentence comes first, with the museum it is from", async () => {
  const page = await open();
  const placed = await page.evaluate(async () => {
    const { studio } = await import("/studio.js");
    const { url } = studio.desks.get("los-angeles");
    const record = await (await fetch(`${url}/pieces/hunting.json`)).json();
    const image = { ...record.image, src: new URL(record.image.src, `${url}/`).href };
    const words = "The upper half Hunting on the Lagoon, is at the J. Paul Getty Museum in Los Angeles, California.";
    return studio.frame.place([{ record: { ...record, desk: "los-angeles", image }, next_to: "venice:ladies", side: "above", words }]);
  });
  assert.equal(placed.ok, true, JSON.stringify(placed.refused));
  await page.click('.piece[data-ref="los-angeles:hunting"]');
  assert.match(await page.textContent("#record h3"), /record in Venice says/);
  assert.match(await page.textContent("#record mark"), /upper half Hunting on the Lagoon/);
  assert.match(await page.textContent("#record cite"), /Two Venetian Ladies, Museo Correr/);
  clean();
});

test("the loan file has a letter for each museum, with the exhibition's dates and the object's data", async () => {
  const page = await open("#bosch");
  await rejoin(page);
  await page.fill('#show [name="host"]', "City Gallery");
  await page.fill('#show [name="from"]', "1 March 2029");
  await page.fill('#show [name="to"]', "30 June 2029");
  const file = await page.textContent("#file .sheet");
  assert.equal(await page.locator("#file .letter").count(), 4);
  assert.equal(await page.locator("#file .plan img").count(), 4);
  assert.equal(await page.locator("#file tbody tr").count(), 4);
  assert.match(file, /at City Gallery from 1 March 2029 to 30 June 2029/);
  assert.match(file, /Inventory number 1952\.5\.33/);
  clean();
});

test("without a key, letters in other languages lead to the key settings", async () => {
  const page = await open();
  await page.click("#file .plain");
  assert.equal(await page.isVisible("#drawer"), true);
  assert.match(await page.textContent("#letters-status"), /your own AI key/);
  clean();
});

test("an old panel at home is compared with the missing ones", async () => {
  const page = await open();
  const compare = async (height, width) => {
    await page.fill('#measure [name="height"]', height);
    await page.fill('#measure [name="width"]', width);
    await page.click("#measure button");
    return page.textContent("#verdict");
  };
  assert.match(await compare("25,4", "20.1"), /size of a missing piece by Cimabue/);
  assert.ok((await page.locator("#posters li.near").count()) >= 1);
  assert.match(await compare("300", "300"), /Not one of these/);
  assert.match(await compare("abc", "20"), /centimetres/);
  clean();
});

test("the frame can be emptied only after a confirmation", async () => {
  const page = await open();
  const answer = page.evaluate(async () => {
    const { studio } = await import("./studio.js");
    return studio.assistant.review([{ action: "clear_frame", origin: location.origin, effect: "irreversible", arguments: {} }]);
  });
  await page.click(".confirm .plain");
  assert.equal(await answer, false);
  assert.deepEqual(await refs(page), ["venice:ladies"]);
});

test("a piece cannot be fetched from a desk the visitor has not agreed to contact", async () => {
  const page = await open();
  const result = await page.evaluate(async () => {
    const { studio } = await import("./studio.js");
    return studio.placePieces({
      pieces: [{ ref: "los-angeles:hunting", next_to: "venice:ladies", side: "above", words: "The upper half Hunting on the Lagoon" }],
    });
  });
  assert.equal(result.ok, false);
  assert.match(result.refused[0].reason, /has not agreed to contact Los Angeles/);
  assert.deepEqual(await refs(page), ["venice:ladies"]);
});

test("no website can swap the painting in the frame: only the visitor's own words do", async () => {
  const page = await open();
  const swap = (asked) =>
    page.evaluate(async (said) => {
      const { studio } = await import("./studio.js");
      studio.asked = said;
      return studio.startFrame({ ref: "washington:miser" });
    }, asked);
  assert.match((await swap("Find the rest of the painting in the frame.")).reason, /did not name this painting/);
  assert.deepEqual(await refs(page), ["venice:ladies"]);
  assert.equal((await swap("Show me the Bosch in Washington.")).ok, true);
  assert.deepEqual(await refs(page), ["washington:miser"]);
});

test("the list of paintings opens each one", async () => {
  const page = await open();
  assert.equal(await page.locator("#works button").count(), 8);
  await page.click("#works li:nth-child(4) button");
  assert.deepEqual(await refs(page), ["copenhagen:sand"]);
  clean();
});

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
