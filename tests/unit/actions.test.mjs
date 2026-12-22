// What the agents may do on the page.

import assert from "node:assert/strict";
import { test } from "node:test";
import { studioActions } from "../../core/actions.mjs";

const actions = studioActions(["venice", "paris"]);
const effect = (kind) => actions.filter((action) => action.effect === kind).map(({ name }) => name);

test("two actions only read, and emptying the frame is the one that cannot be undone", () => {
  assert.deepEqual(effect("read"), ["get_frame", "get_loan_file"]);
  assert.deepEqual(effect("irreversible"), ["clear_frame"]);
  assert.deepEqual(effect("write"), ["open_work", "start_frame", "place_pieces", "write_letters"]);
});

test("every action says what it does, and accepts no field it does not name", () => {
  for (const { name, description, inputSchema } of actions) {
    assert.ok(description.length > 40, name);
    const objects = [inputSchema, ...Object.values(inputSchema.properties ?? {}).map(({ items }) => items)].filter(Boolean);
    for (const schema of objects) assert.equal(schema.additionalProperties, false, name);
  }
});

test("a piece needs its neighbour and the words that prove it, and a letter goes to a known desk", () => {
  const find = (wanted) => /** @type {any} */ (actions.find(({ name }) => name === wanted)).inputSchema.properties;
  assert.deepEqual(find("place_pieces").pieces.items.required, ["ref", "next_to", "side", "words"]);
  assert.deepEqual(find("write_letters").letters.items.properties.desk.enum, ["venice", "paris"]);
});
