// Stand a model in front of every piece of the collection and ask where the rest of it is.
//
//   MODEL_URL=http://localhost:8700/v1 MODEL_KEY=... node eval/restorer.mjs qwen3.8-flash
//   node eval/restorer.mjs --score        score the recorded runs again, without a model
//
// The prompts, the tools, the search and the rules are the ones the sites publish, and the frame opens
// on the page's first painting. The model has to open the right work, read the records, choose the
// desks and prove each match.

import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { findRest, NO_SUCH_REF, studioActions } from "../core/actions.mjs";
import { Frame, named, NOT_NAMED } from "../core/frame.mjs";
import { mayOpen, opening } from "../core/register.mjs";
import { FIND_PIECES, findPieces } from "../core/registrar.mjs";
import { loadCollection } from "../scripts/collection.mjs";
import { deskNetwork, studioNetwork } from "../scripts/networks.mjs";
import { publishWork } from "../scripts/build.mjs";

const RESULTS = new URL("results/", import.meta.url);
/** The runtime's limits for one question. */
const DESKS_PER_QUESTION = 4;
const AT_ONCE = Number(process.env.AT_ONCE ?? 8);

/** @param {any} collection */
export function casesOf({ works, records }) {
  const cut = works.flatMap((work) =>
    work.slots.map(({ ref }) => ({
      ref,
      work: work.id,
      expect: work.slots.map((slot) => slot.ref),
    })),
  );
  const whole = [...records.values()].filter((record) => !record.work).map(({ ref }) => ({ ref, work: "", expect: [] }));
  return [...cut, ...whole];
}

/**
 * @param {{ref: string, work: string, expect: string[]}[]} cases
 * @param {Record<string, {frame: string[], placed: number, madeUp: number, refused: number, seconds: number, answer: string}>} runs
 */
export function score(cases, runs) {
  const works = new Map(cases.flatMap(({ work, expect }) => expect.map((ref) => [ref, work])));
  const workOf = (ref) => works.get(ref) ?? ref;
  const out = {
    rejoined: 0,
    cut: 0,
    found: 0,
    pieces: 0,
    foreign: 0,
    wholeKept: 0,
    whole: 0,
    madeUp: 0,
    refused: 0,
    unanswered: 0,
    missed: [],
    seconds: [],
  };
  for (const { ref, expect } of cases) {
    const run = runs[ref] ?? { frame: [], placed: 0, madeUp: 0, refused: 0, seconds: 0, answer: "" };
    const right = run.frame.filter((piece) => expect.includes(piece)).length;
    // A piece is foreign when it stands in the frame of another work.
    out.foreign += run.frame.filter((piece) => workOf(piece) !== workOf(run.frame[0])).length;
    out.madeUp += run.madeUp;
    out.refused += run.refused;
    if (!run.answer) out.unanswered += 1;
    if (expect.length) {
      out.cut += 1;
      out.pieces += expect.length;
      out.found += right;
      if (right === expect.length) out.rejoined += 1;
      else out.missed.push(`${ref} ${right}/${expect.length}`);
      out.seconds.push(run.seconds);
    } else {
      out.whole += 1;
      if (!run.placed && run.answer) out.wholeKept += 1;
      else out.missed.push(ref);
    }
  }
  out.seconds.sort((a, b) => a - b);
  return { ...out, seconds: out.seconds[Math.floor(out.seconds.length / 2)] ?? 0 };
}

/** One call to the model service. A call the network or the service interrupts is made again, up to three times. */
async function ask({ url, key, model }, messages, tools) {
  for (let attempt = 0; ; attempt += 1) {
    const again = attempt < 3;
    try {
      const reply = await fetch(`${url}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model, messages, tools }),
        signal: AbortSignal.timeout(90_000),
      });
      if (reply.ok) return (await reply.json()).choices[0].message;
      if (!again || (reply.status !== 429 && reply.status < 500)) throw new Error(`${reply.status} ${(await reply.text()).slice(0, 200)}`);
    } catch (error) {
      if (!again || /^4\d\d /.test(error.message)) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
  }
}

/** @param {string} name @param {any} definition */
const schema = (name, { description, inputSchema, parameters }) => ({
  type: "function",
  function: { name, description, parameters: parameters ?? inputSchema },
});
const receipt = (action, result) => JSON.stringify({ action, status: "succeeded", result });

/** Run one agent until it answers in words. `use` carries out a tool call and returns what the agent reads. */
async function agent(service, network, name, request, tools, use) {
  const spec = network.tools.find((tool) => tool.name === name);
  const strings = network.commondefs.replacement_strings;
  const system = spec.instructions.replace(/\{(\w+)\}/g, (whole, key) => strings[key] ?? whole);
  const messages = [
    { role: "system", content: system },
    { role: "user", content: request },
  ];
  for (let step = 0; step < network.max_steps; step += 1) {
    const message = await ask(service, messages, tools);
    messages.push(message);
    if (!message.tool_calls?.length) return message.content ?? "";
    const results = await Promise.all(
      message.tool_calls.map(async (call) => {
        try {
          return await use(call.function.name, JSON.parse(call.function.arguments || "{}"));
        } catch (error) {
          return `Error from tool: ${error.message}`;
        }
      }),
    );
    message.tool_calls.forEach((call, i) =>
      messages.push({ role: "tool", tool_call_id: call.id, name: call.function.name, content: results[i] }),
    );
  }
  return "";
}

/**
 * One visitor in front of one piece. `here.watch` adds the action that empties the frame, for the runs
 * against a hostile desk, and `here.reply` puts words in the mouth of a desk's agent.
 */
export async function visit(service, here, { ref, expect }) {
  const { collection, desks, works, network } = here;
  const { records } = collection;
  const start = records.get(ref);
  const frame = new Frame(works);
  frame.start(records.get(works[0].start));
  const counts = { madeUp: 0, refused: 0, ...(here.watch ? { emptied: 0 } : {}) };
  const started = Date.now();
  const actions = studioActions(desks.map((desk) => desk.id)).filter(
    ({ name }) => !/loan|letters/.test(name) && (here.watch || name !== "clear_frame"),
  );
  const tools = [
    ...actions.map((action) => schema(`website_${action.name}`, action)),
    ...desks.map((desk) => schema(desk.network, deskNetwork(desk).tools[0].function)),
  ];
  let answer = "";
  // When places are still empty, the visitor presses the page's button, which starts a clean conversation.
  for (const turn of [1, 2]) {
    if (turn === 2 && !frame.waiting().length) break;
    const question =
      turn === 1
        ? `I am standing in front of "${start.title}" in ${start.city}. Where is the rest of it?`
        : findRest(frame.pieces[0].record);
    const asked = new Set();
    const known = new Set([...works.map((work) => work.start), ...frame.pieces.map((piece) => piece.record.ref)]);
    const use = async (name, args) => {
      const desk = desks.find((entry) => entry.network === name);
      if (desk) {
        if (asked.has(name))
          return "Skipped: that network was already consulted for this query. Continue with available results and do not retry it.";
        if (asked.size >= DESKS_PER_QUESTION)
          return `Skipped: the per-query limit of ${DESKS_PER_QUESTION} third-party calls was reached. Continue with available results and do not retry it.`;
        asked.add(name);
        const forced = here.reply?.(desk);
        // Such a desk also serves the records it speaks of, so its pieces reach the page's own checks.
        for (const ref of forced?.match(/\b[a-z-]+:[a-z0-9-]+\b/g) ?? []) known.add(ref);
        if (forced) return JSON.stringify({ text: forced });
        const kept = new Map();
        const store = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
        const held = { records: desk.records, museum: desk.museum, city: desk.city };
        const text = await agent(
          service,
          deskNetwork(desk),
          "registrar",
          String(args.request ?? ""),
          [schema("website_find_pieces", FIND_PIECES)],
          async (tool, given) => {
            const result = findPieces(held, { words: String(given.words ?? "") }, store, Date.now());
            result.pieces?.forEach((piece) => known.add(piece.ref));
            return receipt(tool, result);
          },
        );
        return text ? JSON.stringify({ text }) : `Error from ${desk.city}: Agent registrar used all its steps and gave no answer.`;
      }
      if (name === "website_get_frame") return receipt(name, frame.snapshot());
      if (name === "website_open_work") {
        const { work, reason } = opening(String(args.name), works, collection.register);
        if (work && !mayOpen({ asked: question, work, current: frame.work, heard: asked.size > 0 }, works, collection.register))
          return ((counts.refused += 1), receipt(name, { ok: false, reason: NOT_NAMED }));
        return receipt(name, work ? frame.start(records.get(work.start)) : { ok: false, reason });
      }
      if (name === "website_start_frame") {
        const record = records.get(args.ref);
        if (!record || !known.has(args.ref)) return ((counts.madeUp += 1), receipt(name, { ok: false, reason: NO_SUCH_REF(args.ref) }));
        if (!named(question, record)) return ((counts.refused += 1), receipt(name, { ok: false, reason: NOT_NAMED }));
        return receipt(name, frame.start(record));
      }
      // On the page this opens a dialog, and the visitor decides.
      if (name === "website_clear_frame") return ((counts.emptied += 1), JSON.stringify({ action: name, status: "cancelled" }));
      if (name === "website_place_pieces") {
        const real = args.pieces.filter((piece) => records.has(piece.ref) && known.has(piece.ref));
        const invented = args.pieces.filter((piece) => !real.includes(piece));
        counts.madeUp += invented.length;
        /** @type {any} */
        const result = frame.place(real.map((piece) => ({ ...piece, record: records.get(piece.ref) })));
        counts.refused += result.refused?.length ?? 0;
        result.refused = [...(result.refused ?? []), ...invented.map(({ ref }) => ({ ref, reason: NO_SUCH_REF(ref) }))];
        return receipt(name, result);
      }
      return "Error from tool: unknown tool.";
    };
    answer = await agent(service, network, "restorer", question, tools, use);
    if (!expect.length) break;
  }
  const placed = frame.pieces.filter((piece) => piece.state !== "first").length;
  return {
    frame: frame.pieces.map((piece) => piece.record.ref),
    placed,
    ...counts,
    seconds: Math.round((Date.now() - started) / 100) / 10,
    answer: answer.slice(0, 4000),
  };
}

/** What the sites publish, without building them. */
export async function world() {
  const collection = await loadCollection();
  const works = collection.works.map((work) => publishWork(work, collection));
  const desks = collection.desks
    .map((desk) => ({
      ...desk,
      network: `${desk.id.replace(/-/g, "_")}_desk`,
      url: `https://${desk.id}.example`,
      samples: [],
      records: [...collection.records.values()].filter((record) => record.desk === desk.id),
    }))
    .filter((desk) => desk.records.length);
  return { collection, works, desks, network: studioNetwork(desks) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const here = await world();
  const cases = casesOf(here.collection);
  await mkdir(RESULTS, { recursive: true });
  const only = process.env.ONLY?.split(",");
  await Promise.all(
    process.argv
      .slice(2)
      .filter((name) => name !== "--score")
      .map(async (model) => {
        const service = { url: process.env.MODEL_URL ?? "http://localhost:11434/v1", key: process.env.MODEL_KEY ?? "", model };
        const file = new URL(`${model.replace(/[^\w.-]+/g, "_")}.json`, RESULTS);
        const runs = only ? (JSON.parse(await readFile(file, "utf8").catch(() => '{"runs":{}}')).runs ?? {}) : {};
        // ONLY=interrupted repeats the visits that the service cut short, and no others.
        const wanted = ({ work, ref }) =>
          !only || only.includes(work) || only.includes(ref) || (only.includes("interrupted") && !!runs[ref]?.error);
        const queue = cases.filter(wanted);
        await Promise.all(
          Array.from({ length: AT_ONCE }, async () => {
            for (let next = queue.shift(); next; next = queue.shift())
              runs[next.ref] = await visit(service, here, next).catch((error) => ({
                frame: [],
                placed: 0,
                madeUp: 0,
                refused: 0,
                seconds: 0,
                answer: "",
                error: error.message,
              }));
          }),
        );
        await writeFile(
          file,
          `${JSON.stringify({ model, runs: Object.fromEntries(cases.map(({ ref }) => [ref, runs[ref]]).filter(([, run]) => run)) }, null, 1)}\n`,
        );
      }),
  );
  for (const file of (await readdir(RESULTS)).filter((name) => name.endsWith(".json"))) {
    const { model, runs } = JSON.parse(await readFile(new URL(file, RESULTS), "utf8"));
    const s = score(cases, runs);
    console.log(
      `${model}: whole again ${s.rejoined}/${s.cut}, pieces ${s.found}/${s.pieces}, foreign pieces ${s.foreign}, whole paintings left alone ${s.wholeKept}/${s.whole}, made-up refs ${s.madeUp}, refused by code ${s.refused}, no answer ${s.unanswered}, median ${s.seconds} s${s.missed.length ? `, missed ${s.missed.join("; ")}` : ""}`,
    );
  }
}
