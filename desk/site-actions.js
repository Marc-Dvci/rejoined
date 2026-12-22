// The same search for this page's own agent, and one action that shows a piece on the page.

import { FIND } from "./records.js";

export function registerActions(actions) {
  actions.register(FIND);
  actions.register({
    name: "show_piece",
    description: "Scroll the page to one piece, so the visitor sees it. Only for a visitor of this page.",
    effect: "write",
    inputSchema: {
      type: "object",
      properties: { ref: { type: "string", minLength: 4, maxLength: 60, description: "The ref of a piece from website_find_pieces." } },
      required: ["ref"],
      additionalProperties: false,
    },
    execute: ({ ref }) => {
      const node = document.querySelector(`#pieces li[data-ref="${CSS.escape(ref)}"]`);
      if (!node) return { ok: false, reason: `This desk holds no piece with the ref ${ref}.` };
      document.querySelectorAll("#pieces li.shown").forEach((other) => other.classList.remove("shown"));
      node.classList.add("shown");
      node.scrollIntoView({ block: "center" });
      return { ok: true, showing: ref };
    },
  });
}
