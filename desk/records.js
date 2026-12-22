// The records of this desk. The page, the page's agent and the bridge that serves other sites all
// read them through this module.

import { FIND_PIECES, findPieces } from "./core/registrar.mjs";

const BASE = new URL("./", import.meta.url);
let ready;

export const desk = () => {
  ready ??= fetch(new URL("desk.json", BASE), { credentials: "omit" }).then((reply) => {
    if (!reply.ok) throw new Error(`Could not read the records (${reply.status}).`);
    return reply.json();
  });
  return ready;
};

/** Session storage, or null where the browser refuses it to an embedded frame. */
function sessionStore() {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

export const FIND = { ...FIND_PIECES, execute: async (args) => findPieces(await desk(), args, sessionStore(), Date.now()) };
