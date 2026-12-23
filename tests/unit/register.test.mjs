import assert from "node:assert/strict";
import test from "node:test";
import { byline, elsewhere, findEntry, mayOpen, namesAnother, opening, recognise, whereabouts } from "../../core/register.mjs";
import { loadCollection, readJson } from "../../scripts/collection.mjs";
import { publishWork } from "../../scripts/build.mjs";

const collection = await loadCollection();
const works = collection.works.map((work) => publishWork(work, collection));
const { register } = collection;
const known = (asked) => {
  const { work, entry } = recognise(asked, works, register);
  return work ? `page: ${work.id}` : entry ? `register: ${entry.title}` : "unknown";
};

test("every piece of the collection, asked for as a visitor would, is recognised as its own work", () => {
  for (const work of works)
    for (const { title, city } of work.slots) {
      const asked = `I am standing in front of "${title}" in ${city}. Where is the rest of it?`;
      assert.equal(known(asked), `page: ${work.id}`, `${title}, ${city}`);
      assert.equal(mayOpen({ asked, work, current: works[0], heard: true }, works, register), true, `${title}, ${city}`);
    }
});

test("the three paintings that were never cut are not taken for a cut one", async () => {
  for (const { title, ref } of await readJson("collection/whole.json")) {
    const { city } = collection.records.get(ref);
    assert.equal(known(`I am standing in front of "${title}" in ${city}. Where is the rest of it?`), "unknown", title);
  }
});

test("every entry of the register is found by its own title and painter, and by no other", () => {
  for (const entry of register)
    assert.equal(known(byline(entry)), entry.work ? `page: ${entry.work}` : `register: ${entry.title}`, byline(entry));
});

for (const [asked, answer] of [
  ["Santa Croce Altarpiece, London", "register: Santa Croce Altarpiece"],
  ["Where is the rest of the Orsini Polyptych?", "register: Orsini Polyptych"],
  ["The Santa Maria Maggiore altarpiece by Masaccio", "register: Santa Maria Maggiore Altarpiece"],
  ["Pisa Polyptych", "page: masaccio"],
  ["Death and the Miser", "page: bosch"],
  ["The Flagellation in the Frick Collection, New York", "page: cimabue"],
  ["The Virgin and Child by Rogier van der Weyden", "unknown"],
  ["The Crucifixion by Raphael", "unknown"],
  ["Saint Francis in the Desert by Bellini", "unknown"],
  ["Where is the rest of the Mona Lisa?", "unknown"],
  ["Where is the rest of the Ghent Altarpiece?", "unknown"],
  ["The Night Watch, Amsterdam", "unknown"],
])
  test(`"${asked}" is ${answer}`, () => assert.equal(known(asked), answer));

test("a request that names no painting is about the one in the frame", () => {
  const ladies = works.find((work) => work.id === "ladies");
  for (const asked of [
    "Find the rest of the painting in the frame.",
    "Where are the other pieces?",
    "go on",
    "Ask the museums again, please",
    "Who holds the upper half of the Carpaccio in Venice?",
    "Où est le reste du tableau ?",
  ])
    assert.equal(namesAnother(asked, ladies), false, asked);
  for (const asked of ["Mona Lisa", "the Ghent Altarpiece", "The Night Watch in Amsterdam"])
    assert.equal(namesAnother(asked, ladies), true, asked);
  assert.equal(namesAnother("Carpaccio", null), true);
});

test("the answer about a register entry gives its painter, its pieces and its countries", () => {
  const { entry } = findEntry("Santa Croce Altarpiece", register);
  assert.equal(byline(entry), "Santa Croce Altarpiece by Ugolino di Nerio");
  assert.equal(whereabouts(entry), "22 pieces in Germany, the United Kingdom and the United States");
  assert.match(elsewhere(entry), /Wikidata lists 22 pieces in Germany.*No desk here answers for them yet/);
  assert.equal(byline({ ...entry, makers: [] }), "Santa Croce Altarpiece");
});

test("opening a painting by name gives the work, or the reason why no desk is asked", () => {
  assert.equal(opening("Death and the Miser, Washington", works, register).work.id, "bosch");
  const listed = opening("Quaratesi Polyptych", works, register);
  assert.equal(listed.work, null);
  assert.match(listed.reason, /by Gentile da Fabriano is scattered too.*no desk can add to it/);
  assert.match(opening("The Night Watch, Amsterdam", works, register).reason, /does not know a cut-up painting by that name/);
});

test("only the visitor's own message can bring another painting into the frame", () => {
  const work = (id) => works.find((entry) => entry.id === id);
  const may = (asked, id, heard = true, from = "ladies") => mayOpen({ asked, work: work(id), current: work(from), heard }, works, register);
  assert.equal(may("Find the rest of the painting in the frame.", "masaccio"), false);
  assert.equal(may("Find the rest of the painting in the frame.", "masaccio", false), false);
  assert.equal(may("Death and the Miser, Washington", "masaccio", false), false);
  assert.equal(may("Santa Croce Altarpiece, London", "masaccio", false), false);
  assert.equal(may("Death and the Miser, Washington", "bosch"), true);
  assert.equal(may("Show me the Masaccio", "masaccio"), true);
  assert.equal(may("Find the rest", "ladies"), true);
  // A title in another language opens its work, unless another website has spoken in between.
  assert.equal(may("La nef des fous, au Louvre", "bosch", false), true);
  assert.equal(may("La nef des fous, au Louvre", "bosch", true), false);
});
