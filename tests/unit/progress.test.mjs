import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { statusTextForEvent } from "../../vendor/agentic-web/runtime/turn-status.js";
import { progress } from "../../studio/progress.js";

test("no name of a tool reaches the visitor, for any tool of the site", async () => {
  const source = await readFile(new URL("../../core/actions.mjs", import.meta.url), "utf8");
  const tools = [...source.matchAll(/^ {4}name: "(\w+)"/gm)].map((match) => `website_${match[1]}`);
  assert.ok(tools.length >= 7);
  for (const name of tools)
    for (const type of ["tool.started", "tool.completed", "tool.failed"]) {
      const line = progress(statusTextForEvent({ type, tool: { name } }));
      assert.doesNotMatch(line, /Website|Running|finished|could not complete/, line);
    }
});

test("the answers, a desk that gave none, and a line already in plain words", () => {
  assert.equal(progress("The London desk finished; reviewing the result…"), "Reading the answers…");
  assert.equal(
    progress("The London desk could not complete; continuing with available results…"),
    "The London desk did not answer. Going on with the others…",
  );
  for (const line of ["Planning your request…", "Contacting The London desk…", "Checking the letters…"]) assert.equal(progress(line), line);
});
