import assert from "node:assert/strict";
import test from "node:test";
import { checkFit } from "../../core/fit.mjs";
import { Frame } from "../../core/frame.mjs";
import { loadCollection, printed, proofOf } from "../../scripts/collection.mjs";

const { works, records, desks, problems } = await loadCollection();
const work = (id) => works.find((entry) => entry.id === id);
const pairs = (entry) =>
  entry.slots.flatMap((a) => entry.slots.filter((b) => b !== a).map((b) => [records.get(a.ref), records.get(b.ref)]));

test("the collection holds together", () => assert.deepEqual(problems, []));

test("words from a third piece's record are refused, and the refusal names the piece beside which they count", () => {
  const entry = work("cimabue");
  const [paris, london, frick] = ["paris:mocking", "london:virgin", "new-york-frick:flagellation"].map((ref) => records.get(ref));
  const frame = new Frame(works, () => {});
  frame.start(paris);
  assert.equal(frame.place([{ record: london, next_to: paris.ref, ...proofOf(entry, london, paris) }]).ok, true);
  const words = "Soon after this, a link was made between it and a panel in the Frick Collection, New York which depicts the Flagellation.";
  const refused = frame.place([{ record: frick, next_to: paris.ref, side: "same_work", words }]);
  assert.equal(refused.ok, false);
  assert.match(
    refused.refused[0].reason,
    /in the record of "The Virgin and Child with Two Angels" \(london:virgin\), which is in the frame/,
  );
  assert.equal(frame.place([{ record: frick, next_to: london.ref, side: "same_work", words }]).ok, true);
});

test("every piece of every work is joined to every other by words from a record", () => {
  for (const entry of works)
    for (const [piece, neighbour] of pairs(entry)) {
      const { side, words } = proofOf(entry, piece, neighbour);
      assert.equal(
        checkFit({ piece, neighbour, side, words, wholes: [entry.title, ...entry.names] }).ok,
        true,
        `${piece.ref} and ${neighbour.ref}`,
      );
    }
});

test("every quotation carries its publisher and a web address", () => {
  for (const record of records.values())
    for (const text of record.texts) {
      assert.ok(text.publisher && /^https:\/\//.test(text.url), record.ref);
      assert.ok(!("file" in text), record.ref);
    }
});

test("no piece of one work can enter the frame of another", () => {
  for (const entry of works) {
    const frame = new Frame([]);
    for (const other of works.filter((candidate) => candidate !== entry)) {
      const [first] = entry.pieces.map(({ ref }) => records.get(ref));
      frame.start(first);
      const strangers = other.pieces.map(({ ref }) => records.get(ref));
      const proposals = strangers.flatMap((record) =>
        [...record.texts, ...first.texts].map(({ words }) => ({ record, next_to: first.ref, side: "same_work", words })),
      );
      assert.equal(frame.place(proposals).ok, false, `${other.id} into ${entry.id}`);
    }
  }
});

test("a whole painting by the same painter stays out of the frame", () => {
  for (const [whole, id] of [
    ["paris:liberty", "chopin"],
    ["london:crowning", "bosch"],
  ]) {
    const record = records.get(whole);
    const frame = new Frame(works);
    frame.start(records.get(work(id).start));
    const words = record.texts[0].words;
    assert.equal(frame.place([{ record, next_to: work(id).start, side: "same_work", words }]).ok, false, whole);
  }
});

test("Bosch: the pieces in Paris and New Haven add up to the wing in Washington", () => {
  const height = (ref) => records.get(ref).height;
  assert.equal(Math.round((height("paris:ship") + height("new-haven:intemperance")) * 10) / 10, 92.9);
  assert.equal(height("washington:miser"), 93);
});

test("Carpaccio: the cut edges are 63.8 and 63.5 cm wide", () => {
  assert.deepEqual([records.get("los-angeles:hunting").width, records.get("venice:ladies").width], [63.8, 63.5]);
});

test("each work opens with a question and closes with an answer", () => {
  for (const entry of works) {
    assert.match(entry.ask, /\?$/, entry.id);
    for (const field of ["before", "found", "after", "order", "wall"]) assert.ok(entry[field], `${entry.id} ${field}`);
  }
});

test("each desk of the list holds something, and has a place on the map", () => {
  for (const desk of desks) assert.ok(Math.abs(desk.at[0]) <= 90 && Math.abs(desk.at[1]) <= 180, desk.id);
});

test("straight quotation marks in the prose are printed as curly ones", () => {
  assert.equal(printed('the museum\'s "now missing" panels'), "the museum\u2019s \u201cnow missing\u201d panels");
});
