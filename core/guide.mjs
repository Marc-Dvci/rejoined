// The guide behind the manifest's default model address. It is a set of fixed rules that speaks the
// chat-completions format, so a visitor without a key runs the same agents over the same sites: it
// reads the agents' tools, calls them, and answers from what they return.

import { tidy, words } from "./text.mjs";
import { elsewhere, namesAnother, recognise } from "./register.mjs";
import { terms } from "./registrar.mjs";

export const GUIDE_MODEL = "rejoined-guide";
const REF = /\b[a-z][a-z-]*:[a-z0-9][a-z0-9-]*\b/g;

/**
 * @typedef {{role: string, content?: any, tool_calls?: any[], name?: string, tool_call_id?: string}} Message
 * @typedef {{content: string, calls: {name: string, args: object}[]}} Reply
 */

/** @param {any} content */
const plain = (content) =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part?.text ?? "").join(" ") : "";

const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));
const call = (name, args = {}) => ({ content: "", calls: [{ name, args }] });
const say = (content) => ({ content, calls: [] });

/** @param {Message} message */
function readResult(message) {
  try {
    const receipt = JSON.parse(plain(message.content));
    return receipt.status === "succeeded" ? receipt.result : null;
  } catch {
    return null;
  }
}

/** What another agent answered. The runtime may wrap the words in a small JSON envelope. */
function said(message) {
  const text = plain(message.content);
  try {
    return String(JSON.parse(text).text ?? text);
  } catch {
    return text;
  }
}

/**
 * Decide the next step of the conversation.
 *
 * @param {{messages: Message[], tools?: any[]}} request
 * @param {any} index
 * @returns {Reply}
 */
export function guide({ messages, tools = [] }, index) {
  const names = new Set(tools.map((tool) => tool?.function?.name).filter(Boolean));
  const last = messages.findLastIndex((message) => message.role === "user");
  const asked = tidy(plain(messages[last]?.content)).slice(0, 600);
  const since = messages.slice(last + 1);
  const results = since.filter((message) => message.role === "tool");
  const called = since.flatMap((message) => message.tool_calls ?? []).map((entry) => entry.function?.name);
  if (names.has("website_find_pieces")) return registrar(asked, results);
  if (names.has("website_place_pieces")) return restorer({ asked, results, called, names, index });
  return say("I can put cut-up paintings back together. Ask for the rest of the painting in the frame.");
}

/**
 * The registrar of one desk: search, then hand back the pieces of the best work found.
 *
 * @param {string} asked
 * @param {Message[]} results
 * @returns {Reply}
 */
function registrar(asked, results) {
  if (!results.length)
    return call("website_find_pieces", { words: terms(asked).slice(0, 14).join(" ") || asked.slice(0, 80) || "painting" });
  const found = readResult(results.at(-1))?.pieces ?? [];
  if (!found.length) return say("NOTHING FOUND: no record at this desk holds these words.");
  const same = found.filter((piece) => piece.work && piece.work === found[0].work);
  return say(
    (same.length ? same : found.slice(0, 1))
      .map((piece) => `${piece.ref} | ${piece.title} | "${piece.record[0] ?? "its record names no other piece"}"`)
      .join("\n"),
  );
}

/** The runtime lets one question reach four other sites. */
const DESKS_PER_TURN = 4;

const SMALL_TALK = /^(hello|hi|hey|thanks?|thank you|bonjour|hallo|reply|please reply)\b/i;

/**
 * The restorer: read the frame, ask the desks that hold the other pieces, place what they give.
 *
 * @param {{asked: string, results: Message[], called: string[], names: Set<string>, index: any}} turn
 * @returns {Reply}
 */
function restorer({ asked, results, called, names, index }) {
  if (/\b(letters?|loan|lettres?|prêt|brief|briefe|lettere?|prestito)\b/i.test(asked))
    return say(
      "The loan file is under the frame, with a letter in English to every museum. Letters in each museum's own language take your own AI key: add one in AI model settings.",
    );
  if (SMALL_TALK.test(asked) && words(asked).length < 9 && !called.length)
    return say(
      "Hello. Ask me to find the rest of the painting in the frame, or name a painting that was cut up, such as Bosch's Ship of Fools.",
    );
  const { work: hit, entry } = recognise(asked, index.works, index.register);
  if (entry) return say(`${elsewhere(entry)} A museum that holds one can open a desk with the kit.`);
  if (!called.length) return call("website_get_frame");
  const states = results.filter((result) => ["website_get_frame", "website_open_work"].includes(result.name)).map(readResult);
  let frame = states.findLast((state) => state?.pieces?.length || state?.frame?.pieces?.length);
  frame = frame?.frame ?? frame;
  if (hit && frame?.work !== hit.title && !called.includes("website_open_work"))
    return call("website_open_work", { name: asked.slice(0, 200) });
  const work = index.works.find((entry) => entry.title === frame?.work);
  if (!work || (!hit && namesAnother(asked, work))) {
    return say(
      "I do not know this painting as one that was cut up, so the frame stays as it is. Without an AI key I know the works listed on this page, by title or by painter.",
    );
  }
  const inFrame = new Set(frame.pieces.map((piece) => piece.ref));
  const waiting = work.slots.filter((slot) => slot.ref && !inFrame.has(slot.ref));
  const desks = [...new Set(waiting.map((slot) => slot.desk))]
    .map((id) => index.desks.find((desk) => desk.id === id))
    .filter((desk) => desk && names.has(desk.network));
  const asked4 = desks.slice(0, DESKS_PER_TURN);
  const toAsk = asked4.filter((desk) => !called.includes(desk.network));
  if (toAsk.length && !called.includes("website_place_pieces")) {
    return {
      content: "",
      calls: toAsk.map((desk) => ({
        name: desk.network,
        args: { request: `${work.maker}, ${work.title}: which pieces of it do you hold?` },
      })),
    };
  }
  const answers = results.filter((result) => index.desks.some((desk) => desk.network === result.name));
  const refs = [...new Set(answers.flatMap((result) => said(result).match(REF) ?? []))].filter((ref) =>
    waiting.some((slot) => slot.ref === ref),
  );
  if (refs.length && !called.includes("website_place_pieces")) {
    const first = frame.pieces[0].ref;
    const pieces = refs
      .map((ref) => ({ ref, next_to: first, ...(index.proofs[`${ref}|${first}`] ?? null) }))
      .filter((piece) => piece.words)
      .map(({ ref, next_to, side, words: quoted }) => ({ ref, next_to, side, words: quoted }));
    if (pieces.length) return { content: "", calls: [{ name: "website_place_pieces", args: { pieces } }] };
  }
  const left = results
    .filter((result) => result.name === "website_place_pieces")
    .map((result) => readResult(result)?.places_still_empty)
    .at(-1);
  const silent = asked4.filter((desk) => !refs.some((ref) => ref.startsWith(`${desk.id}:`)));
  const placed = results.filter((result) => result.name === "website_place_pieces").flatMap((result) => readResult(result)?.placed ?? []);
  const undesked = work.slots.filter((slot) => !slot.ref);
  const parts = [
    placed.length
      ? `${list([...new Set(placed.map((piece) => piece.city))])} ${placed.length === 1 ? "has answered. The piece is" : `answered. ${placed.length} pieces are`} in the frame.`
      : waiting.length
        ? "Nothing new is in the frame."
        : "Every piece that a museum holds is in the frame.",
    silent.length
      ? `I had no answer from ${list(silent.map((desk) => desk.city))}, so ${silent.length === 1 ? "that place stays" : "those places stay"} empty.`
      : "",
    desks.length > DESKS_PER_TURN
      ? `Ask once more, and I will go on to ${list(desks.slice(DESKS_PER_TURN).map((desk) => desk.city))}.`
      : "",
    left === 0 ? (work.after ?? "") : "",
    undesked.length
      ? `${list([...new Set(undesked.map((slot) => slot.city || slot.museum))].slice(0, 5))} ${undesked.length === 1 ? "holds a piece" : "hold pieces"} too, and no desk there answers yet.`
      : "",
    work.gaps.length ? `Still missing: ${list(work.gaps.map((gap) => gap.what))}.` : "",
  ];
  return say(parts.filter(Boolean).join(" "));
}

/**
 * The reply as a chat-completions stream.
 *
 * @param {Reply} reply
 * @param {string} [id]
 * @returns {string}
 */
export function toStream({ content, calls }, id = "guide") {
  const head = { id, object: "chat.completion.chunk", created: 0, model: GUIDE_MODEL };
  const chunk = (delta, finish_reason = null) => `data: ${JSON.stringify({ ...head, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
  let out = chunk({ role: "assistant", content: "" });
  if (content) out += chunk({ content });
  calls.forEach((call, i) => {
    out += chunk({
      tool_calls: [
        { index: i, id: `call_${id}_${i}`, type: "function", function: { name: call.name, arguments: JSON.stringify(call.args) } },
      ],
    });
  });
  return `${out}${chunk({}, calls.length ? "tool_calls" : "stop")}data: [DONE]\n\n`;
}

/**
 * The reply as one chat-completions object, for callers that do not stream.
 *
 * @param {Reply} reply
 * @param {string} [id]
 */
export function toCompletion({ content, calls }, id = "guide") {
  return {
    id,
    object: "chat.completion",
    created: 0,
    model: GUIDE_MODEL,
    choices: [
      {
        index: 0,
        finish_reason: calls.length ? "tool_calls" : "stop",
        message: {
          role: "assistant",
          content: content || null,
          ...(calls.length
            ? {
                tool_calls: calls.map((call, i) => ({
                  id: `call_${id}_${i}`,
                  type: "function",
                  function: { name: call.name, arguments: JSON.stringify(call.args) },
                })),
              }
            : {}),
        },
      },
    ],
  };
}

const LIMIT = 200_000;

/**
 * Answer one HTTP request. Shared by the hosted function and the local server.
 *
 * @param {Request} request
 * @param {any} index
 * @returns {Promise<Response>}
 */
export async function answer(request, index) {
  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST")
    return new Response("Send a chat-completions request with POST.", { status: 405, headers: { ...cors, "Content-Type": "text/plain" } });
  const text = await request.text();
  if (text.length > LIMIT)
    return new Response("This request is too long for the guide. Start a new chat.", {
      status: 413,
      headers: { ...cors, "Content-Type": "text/plain" },
    });
  let body;
  try {
    body = JSON.parse(text);
    if (!Array.isArray(body.messages) || !body.messages.length) throw new Error("no messages");
  } catch {
    return new Response("This is not a chat-completions request.", { status: 400, headers: { ...cors, "Content-Type": "text/plain" } });
  }
  const reply = guide(body, index);
  const id = `g${body.messages.length}`;
  if (body.stream)
    return new Response(toStream(reply, id), {
      headers: { ...cors, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" },
    });
  return Response.json(toCompletion(reply, id), { headers: { ...cors, "Cache-Control": "no-store" } });
}
