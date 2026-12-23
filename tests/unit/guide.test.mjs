import assert from "node:assert/strict";
import test from "node:test";
import { answer, guide, toCompletion, toStream } from "../../core/guide.mjs";
import { WORK } from "./pieces.mjs";

const PROOF = { side: "above", words: "now in the Correr Museum in Venice" };
const INDEX = {
  desks: [
    { id: "los-angeles", network: "los_angeles_desk", museum: "J. Paul Getty Museum", city: "Los Angeles" },
    { id: "venice", network: "venice_desk", museum: "Museo Correr", city: "Venice" },
  ],
  works: [WORK],
  proofs: { "los-angeles:hunting|venice:ladies": PROOF },
};
const tool = (name) => ({ function: { name } });
const TOOLS = ["website_get_frame", "website_open_work", "website_place_pieces", "los_angeles_desk", "venice_desk"].map(tool);
const receipt = (name, result) => ({ role: "tool", name, content: JSON.stringify({ status: "succeeded", result }) });
const FRAME = { work: WORK.title, pieces: [{ ref: "venice:ladies" }], places_still_empty: 1 };

/** Play one turn: each step's calls are answered from `replies`. */
function play(asked, replies, tools = TOOLS, index = INDEX) {
  const messages = [{ role: "user", content: asked }];
  const steps = [];
  for (let i = 0; i < 8; i += 1) {
    const reply = guide({ messages, tools }, index);
    if (!reply.calls.length) return { steps, content: reply.content };
    steps.push(...reply.calls);
    messages.push({ role: "assistant", tool_calls: reply.calls.map((call) => ({ function: { name: call.name } })) });
    for (const call of reply.calls) messages.push(replies[call.name](call.args));
  }
  throw new Error("the guide did not finish");
}

test("without a key, the guide reads the frame, asks the desk, places the piece and tells the story", () => {
  const { steps, content } = play("Find the rest of the painting in the frame.", {
    website_get_frame: () => receipt("website_get_frame", FRAME),
    los_angeles_desk: () => ({
      role: "tool",
      name: "los_angeles_desk",
      content: JSON.stringify({ cruse: 1, text: 'los-angeles:hunting | Hunting on the Lagoon | "words"' }),
    }),
    website_place_pieces: () =>
      receipt("website_place_pieces", { ok: true, placed: [{ ref: "los-angeles:hunting", city: "Los Angeles" }], places_still_empty: 0 }),
  });
  assert.deepEqual(
    steps.map((step) => step.name),
    ["website_get_frame", "los_angeles_desk", "website_place_pieces"],
  );
  assert.deepEqual(steps[2].args.pieces, [{ ref: "los-angeles:hunting", next_to: "venice:ladies", ...PROOF }]);
  assert.match(content, /The lily flowers over the water/);
  assert.match(content, /Still missing: the other leaf of the door/);
});

test("several pieces on several lines of one answer are all read", () => {
  const work = { ...WORK, slots: [...WORK.slots, { ...WORK.slots[0], ref: "los-angeles:second" }] };
  const index = { ...INDEX, works: [work], proofs: { ...INDEX.proofs, "los-angeles:second|venice:ladies": PROOF } };
  const { steps } = play(
    "Find the rest.",
    {
      website_get_frame: () => receipt("website_get_frame", FRAME),
      los_angeles_desk: () => ({
        role: "tool",
        name: "los_angeles_desk",
        content: JSON.stringify({ text: "los-angeles:hunting | One\nlos-angeles:second | Two" }),
      }),
      website_place_pieces: () => receipt("website_place_pieces", { ok: true, placed: [] }),
    },
    TOOLS,
    index,
  );
  assert.deepEqual(
    steps.at(-1).args.pieces.map((piece) => piece.ref),
    ["los-angeles:hunting", "los-angeles:second"],
  );
});

test("when the visitor says no, the place stays empty and the guide says so", () => {
  const { content } = play("Find the rest.", {
    website_get_frame: () => receipt("website_get_frame", FRAME),
    los_angeles_desk: () => ({ role: "tool", name: "los_angeles_desk", content: "The user declined to contact this site." }),
  });
  assert.match(content, /no answer from Los Angeles, so that place stays empty/);
  assert.doesNotMatch(content, /lily/);
});

test("another painting named by the visitor is opened first", () => {
  const { steps } = play("Hunting on the Lagoon in Los Angeles: where is the rest?", {
    website_get_frame: () => receipt("website_get_frame", { work: "Something else", pieces: [{ ref: "x:y" }] }),
    website_open_work: () => receipt("website_open_work", { ok: true, frame: { ...FRAME, pieces: [{ ref: "los-angeles:hunting" }] } }),
    venice_desk: () => ({ role: "tool", name: "venice_desk", content: "NOTHING FOUND" }),
  });
  assert.deepEqual(
    steps.map((step) => step.name),
    ["website_get_frame", "website_open_work", "venice_desk"],
  );
});

test("one question reaches four desks, and the answer names the museums left to ask", () => {
  const cities = ["Rome", "Paris", "Vienna", "Prague", "Madrid", "Oslo"];
  const desks = cities.map((city) => ({ id: city.toLowerCase(), network: `${city.toLowerCase()}_desk`, museum: city, city }));
  const work = {
    ...WORK,
    slots: [WORK.slots[1], ...desks.map(({ id, city }) => ({ ...WORK.slots[0], ref: `${id}:piece`, desk: id, city }))],
  };
  const silent = Object.fromEntries(
    desks.map(({ network }) => [network, () => ({ role: "tool", name: network, content: "NOTHING FOUND" })]),
  );
  const { steps, content } = play(
    "Find the rest.",
    { website_get_frame: () => receipt("website_get_frame", FRAME), ...silent },
    [...TOOLS, ...desks.map(({ network }) => tool(network))],
    { ...INDEX, desks, works: [work] },
  );
  assert.equal(steps.length, 5);
  assert.match(content, /go on to Madrid and Oslo/);
});

test("an unknown painting is not guessed at", () => {
  const { content, steps } = play("Where is the rest of the Mona Lisa?", {
    website_get_frame: () => receipt("website_get_frame", { pieces: [], note: "The frame is empty." }),
  });
  assert.equal(steps.length, 1);
  assert.match(content, /do not know this painting/);
});

test("an unknown painting does not bring together the one already in the frame", () => {
  const { content, steps } = play("Where is the rest of the Mona Lisa?", {
    website_get_frame: () => receipt("website_get_frame", FRAME),
  });
  assert.deepEqual(
    steps.map((step) => step.name),
    ["website_get_frame"],
  );
  assert.match(content, /do not know this painting.*the frame stays as it is/);
});

test("a work of the register is answered with what Wikidata lists, and no desk is asked", () => {
  const register = [
    { id: "Q1", title: "Orsini Polyptych", makers: ["Simone Martini"], pieces: 6, countries: ["Belgium", "France", "Germany"] },
  ];
  const { content, steps } = play("Where is the rest of the Orsini Polyptych?", {}, TOOLS, { ...INDEX, register });
  assert.equal(steps.length, 0);
  assert.match(content, /^Orsini Polyptych by Simone Martini is scattered too: Wikidata lists 6 pieces in Belgium, France and Germany/);
});

test("letters without a key point to the loan file, in one step", () => {
  const { content, steps } = play("Write the loan letters.", {});
  assert.equal(steps.length, 0);
  assert.match(content, /loan file is under the frame/);
});

test("a greeting is answered without contacting anyone", () => {
  assert.equal(play("Hello, please reply with one short sentence.", {}).steps.length, 0);
});

test("a desk's registrar searches once and hands back every piece of the work it found", () => {
  const found = {
    pieces: [
      { ref: "berlin:magi", title: "Magi", work: "Pisa Altarpiece", record: ["Painted for Pisa."] },
      { ref: "berlin:peter", title: "Peter", work: "Pisa Altarpiece", record: ["Painted for Pisa."] },
      { ref: "berlin:other", title: "Other", record: ["Alone."] },
    ],
  };
  const { steps, content } = play(
    "Masaccio, Pisa Altarpiece: which pieces of it do you hold?",
    { website_find_pieces: () => receipt("website_find_pieces", found) },
    [tool("website_find_pieces")],
  );
  assert.equal(steps.length, 1);
  assert.match(steps[0].args.words, /masaccio pisa altarpiece/);
  assert.deepEqual(content.match(/berlin:\w+/g), ["berlin:magi", "berlin:peter"]);
});

test("a registrar with nothing to show says NOTHING FOUND", () => {
  const { content } = play("Vermeer?", { website_find_pieces: () => receipt("website_find_pieces", { pieces: [] }) }, [
    tool("website_find_pieces"),
  ]);
  assert.match(content, /^NOTHING FOUND/);
});

test("the guide speaks the chat-completions format, streamed and whole", async () => {
  const reply = { content: "", calls: [{ name: "website_get_frame", args: {} }] };
  const chunks = toStream(reply).split("\n\n").filter(Boolean);
  assert.equal(chunks.at(-1), "data: [DONE]");
  assert.equal(JSON.parse(chunks.at(-2).slice(6)).choices[0].finish_reason, "tool_calls");
  assert.equal(toCompletion(reply).choices[0].message.tool_calls[0].function.arguments, "{}");
  const send = (body, method = "POST") =>
    answer(new Request("https://x.test/guide", { method, body: method === "POST" ? body : undefined }), INDEX);
  const ok = await send(JSON.stringify({ messages: [{ role: "user", content: "hello" }], stream: true }));
  assert.match(ok.headers.get("content-type"), /event-stream/);
  assert.equal((await send(JSON.stringify({ messages: [{ role: "user", content: "hello" }] }))).status, 200);
  assert.equal((await send("not json")).status, 400);
  assert.equal((await send(JSON.stringify({ messages: [] }))).status, 400);
  assert.equal((await send("x".repeat(200_001))).status, 413);
  assert.equal((await send("", "GET")).status, 405);
  assert.equal((await send("", "OPTIONS")).status, 204);
});
