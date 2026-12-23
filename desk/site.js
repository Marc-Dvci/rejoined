// Shows this desk's records and connects its registrar.

import { Assistant } from "./assistant.js";
import { $, el, size } from "./dom.js";
import { desk } from "./records.js";

const { museum, city, home, studio, url, network, records } = await desk();
document.title = `The ${city} desk`;
$("#title").textContent = `The ${city} desk`;
$("#about").replaceChildren(
  `It answers for ${records.length === 1 ? "one piece" : `${records.length} pieces`} of cut-up paintings held at `,
  el("a", { href: home }, museum),
  ". This is an independent desk, built from published sources.",
);
$("#studio-link").href = `${studio}/`;
$("#network-url").textContent = `${url}/${network}`;
$("#pieces").replaceChildren(
  ...records.map((record) =>
    el(
      "li",
      { "data-ref": record.ref },
      el("img", { class: record.shape ? "shaped" : "", src: record.image.src, alt: `${record.title}, ${record.maker}`, loading: "lazy" }),
      el(
        "div",
        {},
        el("h3", {}, record.title),
        el(
          "p",
          {},
          `${record.maker}, ${record.year}. ${record.medium.replace(/^./, (first) => first.toUpperCase())}, ${size(record)}.${record.inventory ? ` Inventory ${record.inventory}.` : ""}`,
        ),
        ...record.texts.map((text) => el("blockquote", {}, text.words, " ", el("cite", {}, el("a", { href: text.url }, text.publisher)))),
      ),
    ),
  ),
);
await new Assistant({
  keyless: "Works without a key by matching words. Add your own AI key below to ask in your own words.",
  greeting: `Ask which pieces are here, or where the rest of one of them is. I search the records of ${museum}.`,
}).start();
document.documentElement.dataset.ready = "true";
