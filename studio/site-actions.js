// The actions the frame's agents may call. Each one wraps a method of the page, so the agents and
// the page's own buttons follow the same rules.

import { SIDES } from "./core/fit.mjs";
import { studio } from "./studio.js";

const text = (description, maxLength, minLength = 1) => ({ type: "string", minLength, maxLength, description });
const REF = text("The ref of a piece, copied exactly from a desk's answer, such as los-angeles:hunting.", 60, 4);
const nothing = { type: "object", properties: {}, additionalProperties: false };

export async function registerActions(actions) {
  await studio.ready;
  const { desks } = studio;
  actions.register({
    name: "get_frame",
    description: "Read what is in the frame: each piece with its ref, museum, size and the words of its record, and what is lost. Changes nothing.",
    effect: "read",
    inputSchema: nothing,
    execute: () => studio.frame.snapshot(),
  });
  actions.register({
    name: "open_work",
    description: "Find a painting among those known to have been cut up, by its title, painter or museum, and put that piece alone in the frame. Returns the frame.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: { name: text("The title, painter and city, as the visitor said them.", 200, 3) },
      required: ["name"],
      additionalProperties: false,
    },
    execute: (args) => studio.openWork(args),
  });
  actions.register({
    name: "start_frame",
    description: "Put one piece alone in the frame, by the ref a desk gave. Use it when open_work does not know the painting. Returns the frame.",
    effect: "write",
    inputSchema: { type: "object", properties: { ref: REF }, required: ["ref"], additionalProperties: false },
    execute: (args) => studio.startFrame(args),
  });
  actions.register({
    name: "place_pieces",
    description:
      "Place pieces beside the ones in the frame. Send every piece the desks gave in one call. The page checks the quoted words, the painter, the dates and the cut edges, refuses what does not pass, and says why.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: {
        pieces: {
          type: "array",
          minItems: 1,
          maxItems: 12,
          items: {
            type: "object",
            properties: {
              ref: REF,
              next_to: text("The ref of a piece that is already in the frame.", 60, 4),
              side: { type: "string", enum: SIDES, description: "Where the piece goes, seen from next_to. same_work when the pieces belong together and do not touch." },
              words: text("One sentence copied exactly from the record of either piece. It names the other piece, its museum or the whole work.", 700, 12),
            },
            required: ["ref", "next_to", "side", "words"],
            additionalProperties: false,
          },
        },
      },
      required: ["pieces"],
      additionalProperties: false,
    },
    execute: (args) => studio.placePieces(args),
  });
  actions.register({
    name: "clear_frame",
    description: "Take every piece out of the frame. This cannot be undone. Call it only when the visitor asks for it.",
    effect: "irreversible",
    inputSchema: nothing,
    execute: () => studio.frame.clear(),
  });
  actions.register({
    name: "get_loan_file",
    description: "Read the loan file: the exhibition's place and dates, and one request per museum with its desk, language and objects. Changes nothing.",
    effect: "read",
    inputSchema: nothing,
    execute: () => studio.loanFile(),
  });
  actions.register({
    name: "write_letters",
    description: "Write the letters of the loan file, one per museum. The page adds the data of the objects under each letter, and refuses a letter with a number that is not in the file.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: {
        letters: {
          type: "array",
          minItems: 1,
          maxItems: 8,
          items: {
            type: "object",
            properties: {
              desk: { type: "string", enum: [...desks.keys()], description: "The desk of the museum the letter goes to." },
              language: text("The language of the letter, in English, such as Italian.", 30, 2),
              subject: text("The subject line, in the letter's language.", 160, 5),
              body: text("The letter in its own language, three or four paragraphs separated by blank lines.", 2400, 120),
            },
            required: ["desk", "language", "subject", "body"],
            additionalProperties: false,
          },
        },
      },
      required: ["letters"],
      additionalProperties: false,
    },
    execute: (args) => studio.writeLetters(args),
  });
}
