import assert from "node:assert/strict";
import test from "node:test";
import { Frame, named } from "../../core/frame.mjs";
import { HUNTING, LADIES, LIBERTY, PROOF, WORK } from "./pieces.mjs";

const started = (works = [WORK], record = LADIES) => {
  let changes = 0;
  const frame = new Frame(works, () => (changes += 1));
  frame.start(record);
  return { frame, changes: () => changes };
};
const hunting = { record: HUNTING, next_to: "venice:ladies", side: "above", words: PROOF };

test("the first piece hangs in its place in the known work, and the other place waits", () => {
  const { frame } = started();
  assert.deepEqual([frame.pieces[0].x, frame.pieces[0].y], [67.9, 74.4]);
  assert.deepEqual(
    frame.waiting().map((slot) => slot.ref),
    ["los-angeles:hunting"],
  );
});

test("a proven piece takes its place, and nothing waits any more", () => {
  const { frame, changes } = started();
  const result = frame.place([hunting]);
  assert.equal(result.ok, true);
  assert.equal(result.places_still_empty, 0);
  assert.deepEqual([frame.piece("los-angeles:hunting").x, frame.piece("los-angeles:hunting").y], [67.8, 0]);
  assert.equal(changes(), 2);
});

test("the agent is told how many places are empty, and never which museum fills them", () => {
  const { frame } = started();
  const seen = JSON.stringify({ ...frame.snapshot(), pieces: [] });
  assert.match(seen, /"places_still_empty":1/);
  assert.doesNotMatch(seen, /Los Angeles|Getty/);
});

test("a placed piece comes back with its record, so its clues can be followed", () => {
  const { frame } = started();
  const [piece] = frame.place([hunting]).placed;
  assert.match(piece.record[0], /Correr Museum in Venice/);
  assert.equal(piece.evidence, "both records agree");
});

test("a refused piece stays out and the reason goes back", () => {
  const { frame, changes } = started();
  const result = frame.place([{ ...hunting, words: "it obviously belongs here" }]);
  assert.equal(result.ok, false);
  assert.equal(frame.pieces.length, 1);
  assert.match(result.refused[0].reason, /not in the record/);
  assert.equal(changes(), 1);
});

test("one refusal does not stop the other pieces", () => {
  const { frame } = started();
  const result = frame.place([{ record: LIBERTY, next_to: "venice:ladies", side: "same_work", words: "in the studio he rented" }, hunting]);
  assert.deepEqual(
    result.placed.map((piece) => piece.ref),
    ["los-angeles:hunting"],
  );
  assert.equal(result.refused.length, 1);
});

test("the same piece is not placed twice, and a piece needs a neighbour that is there", () => {
  const { frame } = started();
  frame.place([hunting]);
  assert.match(frame.place([hunting]).refused[0].reason, /already in the frame/);
  const fresh = started().frame;
  assert.match(fresh.place([{ ...hunting, next_to: "rome:nobody" }]).refused[0].reason, /not in the frame/);
});

test("pieces that were one panel are measured along the cut, whatever side the agent gave", () => {
  const { frame } = started();
  frame.place([{ ...hunting, side: "same_work" }]);
  const piece = frame.piece("los-angeles:hunting");
  assert.equal(piece.beside, "venice:ladies");
  assert.deepEqual([piece.edge.edge, piece.edge.piece, piece.edge.neighbour], ["width", 63.8, 63.5]);
});

test("the cut is measured the right way round when the lower piece arrives last", () => {
  const { frame } = started([WORK], HUNTING);
  frame.place([{ record: LADIES, next_to: "los-angeles:hunting", side: "below", words: PROOF }]);
  const piece = frame.piece("venice:ladies");
  assert.deepEqual([piece.edge.piece, piece.edge.neighbour, piece.beside], [63.5, 63.8, "los-angeles:hunting"]);
});

for (const [side, x, y] of [
  ["above", -0.15, -75.6],
  ["below", -0.15, 94],
])
  test(`outside a known work, a piece placed ${side} touches its neighbour and is centred on it`, () => {
    const { frame } = started([]);
    frame.place([{ ...hunting, side }]);
    const piece = frame.piece("los-angeles:hunting");
    assert.ok(Math.abs(piece.x - x) < 0.001 && Math.abs(piece.y - y) < 0.001);
  });

test("outside a known work, pieces of one work hang side by side with a small space", () => {
  const { frame } = started([]);
  frame.place([{ ...hunting, side: "same_work" }]);
  assert.equal(frame.piece("los-angeles:hunting").x, 67.5);
  assert.deepEqual(frame.bounds(), { x: 0, y: 0, w: 131.3, h: 94 });
});

test("left and right neighbours line up on their middle", () => {
  const { frame } = started([]);
  const tall = { ...HUNTING, height: 95 };
  frame.place([{ ...hunting, record: tall, side: "right_of" }]);
  assert.deepEqual([frame.piece(tall.ref).x, frame.piece(tall.ref).y], [63.5, -0.5]);
  const other = started([]).frame;
  other.place([{ ...hunting, record: tall, side: "left_of" }]);
  assert.equal(other.piece(tall.ref).x, -63.8);
});

test("the frame of a known work keeps room for what is lost", () => {
  const { frame } = started();
  assert.equal(frame.bounds().w, 131.6);
  assert.ok(frame.bounds().h >= 168);
});

for (const [message, record, ok] of [
  ["I am standing in front of Two Venetian Ladies in Venice. Where is the rest of it?", LADIES, true],
  ["Where is the rest of the Carpaccio in Venice?", LADIES, true],
  ["Liberty leading the people, Paris", LIBERTY, true],
  ["I am standing in front of Two Venetian Ladies in Venice. Where is the rest of it?", LIBERTY, false],
  ["Find the rest of the painting in the frame", LIBERTY, false],
  ["", LADIES, false],
])
  test(`"${message}" ${ok ? "lets" : "does not let"} an agent put ${record.title} in the frame`, () => {
    assert.equal(named(message, record), ok);
  });

test("emptying the frame leaves nothing, and an empty frame cannot be emptied or added to", () => {
  const { frame } = started();
  assert.deepEqual(frame.clear(), { ok: true, pieces: 0 });
  assert.equal(frame.clear().ok, false);
  assert.equal(frame.place([hunting]).ok, false);
  assert.deepEqual(frame.bounds(), { x: 0, y: 0, w: 0, h: 0 });
  assert.match(frame.snapshot().note, /empty/);
});

for (const [asked, ref] of [
  ["Hunting on the Lagoon, Los Angeles", "los-angeles:hunting"],
  ["I am in front of the Two Venetian Ladies in Venice", "venice:ladies"],
  ["the hunting lagoon picture by Carpaccio", "los-angeles:hunting"],
  ["carpaccio, two venetian ladies and hunting on the lagoon", "venice:ladies"],
])
  test(`"${asked}" finds ${ref}`, () => {
    assert.equal(new Frame([WORK]).find(asked)[0]?.ref, ref);
  });

for (const asked of ["the Mona Lisa in Paris", "something in Los Angeles", "Venice", ""])
  test(`"${asked}" finds nothing`, () => {
    assert.deepEqual(new Frame([WORK]).find(asked), []);
  });
