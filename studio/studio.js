// The page: the frame on the wall, the list of paintings, the loan file and the missing panels.

import { findRest, NO_SUCH_REF } from "./core/actions.mjs";
import { Frame, named, NOT_NAMED, STATES } from "./core/frame.mjs";
import { compareWithGaps } from "./core/gaps.mjs";
import { checkLetter, dateIn, objectText, plainLetter, requests } from "./core/loan.mjs";
import { checkQuote } from "./core/quote.mjs";
import { sentences } from "./core/proof.mjs";
import { byline, mayOpen, opening, whereabouts } from "./core/register.mjs";
import { fullSentences, plain } from "./core/text.mjs";
import { $, el, size } from "./dom.js";
import { Wall } from "./wall.js";

const refuse = (reason) => ({ ok: false, reason });
/** How many works of the register the page shows before the visitor asks for all of them. */
const REGISTER_FIRST = 9;
const thousands = (number) => number.toLocaleString("en");
const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

class Studio {
  constructor() {
    this.ready = this.#load();
    this.assistant = null;
    this.busy = false;
    /** What the visitor said last, in their own words. */
    this.asked = "";
    /** Whether another website has answered since the visitor spoke. */
    this.heard = false;
    this.letters = new Map();
    this.settingsWanted = false;
  }

  async #load() {
    const [data, register] = await Promise.all(["studio", "register"].map(async (name) => (await fetch(`data/${name}.json`)).json()));
    this.register = register;
    this.desks = new Map(data.desks.map((desk) => [desk.id, desk]));
    this.works = data.works;
    this.starts = new Map(data.starts.map((record) => [record.ref, record]));
    this.frame = new Frame(data.works, () => this.changed());
    this.wall = new Wall({ onPiece: (ref) => this.openRecord(ref), source: (record) => record.image.src });
    this.#wire();
    this.#listWorks();
    this.#listRegister();
    this.#posters();
    this.#credits();
    const wanted = this.works.find((work) => work.id === location.hash.slice(1)) ?? this.works[0];
    this.show(wanted.id, false);
    return this;
  }

  #wire() {
    $("#find").addEventListener("click", () => this.findRest());
    $("#next").addEventListener("click", () => {
      const at = this.works.indexOf(this.frame.work);
      this.show(this.works[(at + 1) % this.works.length].id);
    });
    $("#ask").addEventListener("submit", (event) => {
      event.preventDefault();
      const text = $("#ask-input").value.trim();
      if (text) this.send(text);
    });
    $("#open-assistant").addEventListener("click", () => this.openDrawer(true));
    $("#close-drawer").addEventListener("click", () => this.closeDrawer());
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !$("#drawer").hidden && !document.querySelector("dialog[open]")) this.closeDrawer();
    });
    $("#show").addEventListener("input", () => {
      this.letters.clear();
      this.#loanFile();
    });
    $("#show").addEventListener("submit", (event) => event.preventDefault());
    $("#measure").addEventListener("submit", (event) => {
      event.preventDefault();
      this.compare();
    });
    window.addEventListener("hashchange", () => {
      const work = this.works.find(({ id }) => id === location.hash.slice(1));
      if (work && work !== this.frame.work) this.show(work.id, false);
    });
  }

  /** Put the first piece of a known work in the frame. */
  show(id, scroll = true) {
    const work = this.works.find((entry) => entry.id === id);
    this.wall.stand(!this.busy);
    this.answer = "";
    const result = this.frame.start(this.starts.get(work.start));
    if (scroll) {
      history.replaceState(null, "", `#${id}`);
      window.scrollTo({ top: 0 });
    }
    return result;
  }

  findRest() {
    this.send(findRest(this.frame.pieces[0].record));
  }

  /** @param {string} text */
  send(text) {
    if (this.busy) return;
    this.answer = "";
    if (!this.assistant?.ask(text)) {
      $("#status").textContent = "The restorer is still on the way. Try again in a moment.";
      return;
    }
    $("#ask-input").value = "";
  }

  // What the agents may do. The page's own buttons go through the same methods.

  /**
   * Find a painting by its title, painter or museum, and put that piece in the frame.
   *
   * @param {{name: string}} args
   */
  openWork({ name }) {
    const { work, also, reason } = opening(name, this.works, this.register);
    if (!work) return refuse(reason);
    const turn = { asked: this.asked, work, current: this.frame.work, heard: this.heard };
    if (!mayOpen(turn, this.works, this.register)) return refuse(NOT_NAMED);
    return { ...this.show(work.id, false), ...(also ? { also_possible: also.title } : {}) };
  }

  /**
   * Fetch a record from the desk that holds it, once the visitor agreed to contact that desk.
   *
   * @param {string} ref
   */
  async #record(ref) {
    const [id, slug] = String(ref).split(":");
    const desk = this.desks.get(id);
    if (!desk || !/^[a-z0-9-]+$/.test(slug ?? "")) throw new Error(NO_SUCH_REF(ref));
    const own = this.starts.get(ref);
    if (!this.assistant?.allowed.has(new URL(desk.url).host)) {
      if (own) return own;
      throw new Error(`The visitor has not agreed to contact ${desk.city} yet. Ask that desk first.`);
    }
    const reply = await fetch(`${desk.url}/pieces/${slug}.json`, { credentials: "omit" });
    if (!reply.ok) throw new Error(`The desk in ${desk.city} has no record ${ref}.`);
    const record = await reply.json();
    return {
      ...record,
      desk: id,
      museum: desk.museum,
      city: desk.city,
      country: desk.country,
      image: { ...record.image, src: new URL(record.image.src, `${desk.url}/`).href },
    };
  }

  /** @param {{ref: string}} args */
  async startFrame({ ref }) {
    try {
      const record = await this.#record(ref);
      if (!named(this.asked, record)) return refuse(NOT_NAMED);
      this.wall.stand(false);
      return this.frame.start(record);
    } catch (error) {
      return refuse(error.message);
    }
  }

  /** @param {{pieces: {ref: string, next_to: string, side: string, words: string}[]}} args */
  async placePieces({ pieces }) {
    const lost = [];
    const proposals = [];
    await Promise.all(
      pieces.map(async (piece, i) => {
        try {
          proposals[i] = { ...piece, record: await this.#record(piece.ref) };
        } catch (error) {
          lost.push({ ref: piece.ref, reason: error.message });
        }
      }),
    );
    const result = this.frame.place(proposals.filter(Boolean));
    for (const piece of this.frame.pieces)
      if (piece.beside && result.placed?.some(({ ref }) => ref === piece.record.ref))
        setTimeout(() => this.wall.measure(piece, this.frame.piece(piece.beside)), 900);
    return { ...result, refused: [...(result.refused ?? []), ...lost] };
  }

  loanFile() {
    if (!this.frame.pieces.length) return refuse("The frame is empty, so there is nothing to borrow.");
    const show = this.exhibition();
    return {
      ok: true,
      work: this.frame.work?.title ?? this.frame.pieces[0].record.title,
      painter: this.frame.pieces[0].record.maker,
      exhibition: show,
      requests: requests(this.frame.pieces).map(({ desk, museum, city, records }) => {
        const language = this.desks.get(desk)?.language ?? "English";
        const [from, to] = [show.from, show.to].map((date) => dateIn(date, LANGS[language] ?? "en"));
        return { desk, museum, city, language, from, to, objects: records.map((record) => record.title) };
      }),
    };
  }

  exhibition() {
    const form = new FormData($("#show"));
    return Object.fromEntries(["host", "from", "to"].map((name) => [name, String(form.get(name) ?? "").trim()]));
  }

  /** @param {{letters: {desk: string, language: string, subject: string, body: string}[]}} args */
  writeLetters({ letters }) {
    const open = new Map(requests(this.frame.pieces).map((request) => [request.desk, request]));
    const written = [];
    const refused = [];
    for (const letter of letters) {
      const request = open.get(letter.desk);
      const verdict = request ? checkLetter(letter, request, this.exhibition()) : refuse("No piece from this desk is in the frame.");
      if (verdict.ok) {
        this.letters.set(letter.desk, letter);
        written.push({ desk: letter.desk, language: letter.language });
      } else refused.push({ desk: letter.desk, reason: verdict.reason });
    }
    if (written.length) {
      this.#loanFile();
      $("#loan").scrollIntoView({ block: "start" });
    }
    return { ok: written.length > 0, written, refused, ...(written.length ? {} : { reason: "No letter was accepted." }) };
  }

  // What the page shows.

  changed() {
    const { work, pieces } = this.frame;
    this.letters.clear();
    const box = this.frame.bounds();
    $("#wall").style.setProperty("--wall", work?.wall ?? "#2f3b42");
    this.long = box.w > box.h * 4;
    $("#wall").classList.toggle("long", this.long && !this.wall.close);
    this.wall.show(this.frame);
    this.#text(work, pieces);
    this.#loanFile();
  }

  #text(work, pieces) {
    const complete = work && !this.frame.waiting().length;
    const first = pieces[0]?.record;
    $("#title").textContent = !first ? "The frame is empty" : complete ? (work.found ?? work.title) : (work?.ask ?? first.title);
    $("#work-title").textContent = !first
      ? ""
      : complete
        ? `${work.maker}, ${work.title}, ${work.year}`
        : `${first.maker}, ${first.title}, ${first.year}`;
    $("#story").textContent = !first
      ? "Name a painting below, or pick one from the next room."
      : complete
        ? work.after
        : (work?.before ?? `${first.maker}, ${first.year}. ${first.museum}, ${first.city}.`);
    $("#find").hidden = !first || !!complete;
    $("#find").disabled = this.busy;
    $("#next").hidden = this.busy;
    $("#next").className = complete ? "solid" : "plain";
    $("#next").textContent = complete ? "Next painting" : "Show me another one";
    const rows = requests(pieces).map(({ desk, museum, city, records }) => {
      const point = (on) => records.forEach(({ ref }) => this.wall.shown.get(ref)?.classList.toggle("pointed", on));
      const { state } = pieces.find(({ record }) => record.desk === desk);
      const says = [records.length > 1 ? `${records.length} pieces` : "", state === "first" ? "" : STATES[state]]
        .filter(Boolean)
        .join(", ");
      return el(
        "li",
        {},
        el(
          "button",
          {
            type: "button",
            onclick: () => this.openRecord(records[0].ref),
            onmouseenter: () => point(true),
            onmouseleave: () => point(false),
            onfocus: () => point(true),
            onblur: () => point(false),
          },
          museum.includes(city) ? museum : `${museum}, ${city}`,
        ),
        says ? el("span", { class: "says" }, says) : null,
      );
    });
    if (complete && work.apart)
      rows.push(el("li", { class: "apart" }, `They hang ${work.museums > 2 ? "up to " : ""}${thousands(work.apart)} km apart.`));
    $("#holders").replaceChildren(...(pieces.length > 1 ? rows : []));
  }

  /** @param {string} desk @param {string} state */
  markDesk(desk, state) {
    if (state === "asking" || state === "answered") this.heard = true;
    this.wall.mark(desk, state);
    const cities = (wanted) => list([...this.wall.states].filter(([, value]) => value === wanted).map(([id]) => this.desks.get(id).city));
    const [asking, silent, declined] = ["asking", "silent", "declined"].map(cities);
    $("#status").textContent = [
      asking && `Asking ${asking}.`,
      silent && `Nothing found in ${silent}.`,
      declined && `Not asked: ${declined}.`,
    ]
      .filter(Boolean)
      .join(" ");
  }

  /** @param {boolean} running @param {string} asked the visitor's own words @param {string} answer */
  turn(running, asked, answer) {
    this.busy = running;
    this.asked = asked;
    if (running) this.heard = false;
    document.body.classList.toggle("busy", running);
    $("#find").disabled = running;
    $("#next").hidden = running;
    if (running) {
      $("#status").textContent = "The restorer is reading the record.";
      this.wall.stepBack();
      $("#wall").classList.toggle("long", this.long);
      this.wall.draw();
    } else {
      const complete = this.frame.work && !this.frame.waiting().length;
      this.answer = fullSentences(plain(answer));
      $("#status").textContent = complete && !this.assistant?.custom ? "" : this.answer;
    }
  }

  openRecord(ref) {
    const piece = this.frame.piece(ref);
    const { record } = piece;
    const mark = (text) =>
      sentences(text).flatMap((sentence, i) => {
        const cited = this.frame.pieces.some((entry) => entry.words && checkQuote(entry.words, sentence).ok);
        return [i ? " " : "", cited ? el("mark", {}, sentence) : sentence];
      });
    // The sentence that let the piece in may stand in the record of its neighbour.
    const other = piece.from && piece.from !== ref ? this.frame.piece(piece.from)?.record : null;
    const row = (name, value) => (value ? [el("dt", {}, name), el("dd", {}, value)] : []);
    $("#record").replaceChildren(
      el(
        "div",
        { class: "in" },
        el("figure", {}, el("img", { src: record.image.src, alt: `${record.title}, ${record.maker}`, crossorigin: "anonymous" })),
        el(
          "div",
          { class: "words" },
          el("button", { type: "button", class: "plain close", onclick: () => $("#record").close() }, "Close"),
          el("h2", { id: "record-title" }, record.title),
          el(
            "dl",
            {},
            ...row("Painter", record.maker),
            ...row("Date", record.year),
            ...row("Museum", `${record.museum}, ${record.city}`),
            ...row("Inventory", record.inventory),
            ...row("Size", `${size(record)}, ${record.medium}`),
            ...row("Picture", record.image.credit),
          ),
          ...(other
            ? [
                el("h3", {}, `What the record in ${other.city} says`),
                el("blockquote", {}, el("mark", {}, piece.words), el("cite", {}, `${other.title}, ${other.museum}`)),
              ]
            : []),
          el("h3", {}, other ? `What the record in ${record.city} says` : "What the record says"),
          ...record.texts.map((text) =>
            el(
              "blockquote",
              {},
              ...mark(text.words),
              el("cite", {}, el("a", { href: text.url, target: "_blank", rel: "noopener" }, text.publisher)),
            ),
          ),
          piece.state === "first"
            ? null
            : el(
                "p",
                { style: { "margin-top": "22px" } },
                `In the frame: ${STATES[piece.state]}.${piece.edge?.edge ? ` The ${piece.edge.edge}s that meet are ${piece.edge.piece} and ${piece.edge.neighbour} cm.` : ""}`,
              ),
        ),
      ),
    );
    $("#record").showModal();
  }

  #listWorks() {
    const missing = this.works.reduce((sum, work) => sum + work.gaps.filter((gap) => gap.what).length, 0);
    $("#works-lead").textContent =
      `${COUNT[this.works.length] ?? this.works.length} pictures that were cut up, each in its true proportions. Pick one, and only its first piece hangs in the frame. ${missing ? "The hatched places are in other museums, or lost." : ""}`;
    const widest = Math.max(...this.works.map((work) => Math.sqrt(work.width * work.height)));
    $("#works").replaceChildren(
      ...this.works.map((work) => {
        const scale = (210 / widest) * (widest / Math.sqrt(work.width * work.height)) ** 0.55;
        const part = (value, whole) => `${(100 * value) / whole}%`;
        const box = ({ x, y, w, h }) => ({
          left: part(x, work.width),
          top: part(y, work.height),
          width: part(w, work.width),
          height: part(h, work.height),
        });
        const record = this.starts.get(work.start);
        return el(
          "li",
          {},
          el(
            "button",
            { type: "button", onclick: () => this.show(work.id) },
            el(
              "span",
              {
                class: "mini",
                "aria-hidden": "true",
                style: { width: `${work.width * scale}px`, "aspect-ratio": `${work.width} / ${work.height}` },
              },
              ...work.gaps.filter((gap) => !gap.under).map((gap) => el("i", { style: box(gap) })),
              ...work.slots.map((slot) =>
                slot.ref === work.start
                  ? el("img", { src: record.image.src, alt: "", loading: "lazy", style: box(slot) })
                  : el("i", { style: box(slot) }),
              ),
            ),
            el("b", {}, work.maker),
            el(
              "small",
              {},
              `${work.short ?? work.title}. ${work.slots.length} pieces in ${work.museums} museums, up to ${thousands(work.apart)} km apart.`,
            ),
          ),
        );
      }),
    );
  }

  /** The works that no desk answers for yet, the most scattered first. */
  #listRegister() {
    const open = this.register.filter((entry) => !entry.work);
    const more = $("#register-more");
    $("#register-count").textContent = String(open.length);
    more.textContent = `Show all ${open.length}`;
    $("#register").replaceChildren(
      ...open.map((entry, i) =>
        el(
          "li",
          { hidden: i >= REGISTER_FIRST },
          el("a", { href: `https://www.wikidata.org/wiki/${entry.id}`, target: "_blank", rel: "noopener" }, byline(entry)),
          el("small", {}, whereabouts(entry)),
        ),
      ),
    );
    more.addEventListener("click", () => {
      const rows = [...$("#register").children];
      for (const row of rows) row.hidden = false;
      more.hidden = true;
      rows[REGISTER_FIRST]?.querySelector("a").focus({ preventScroll: true });
    });
  }

  #loanFile() {
    const { pieces, work } = this.frame;
    const show = this.exhibition();
    const groups = requests(pieces);
    const context = (group) => ({
      work: work?.title ?? pieces[0]?.record.title ?? "",
      maker: pieces[0]?.record.maker ?? "",
      others: groups.filter((other) => other !== group).map(({ museum, city }) => `${museum}, ${city}`),
      waiting: this.frame.waiting().length,
      show,
    });
    if (!pieces.length) {
      $("#file").replaceChildren(el("p", {}, "The frame is empty."));
      return;
    }
    const box = this.frame.bounds();
    const waiting = this.frame.waiting().length;
    const sheet = el(
      "article",
      { class: "sheet" },
      el("h3", {}, work?.title ?? pieces[0].record.title),
      el(
        "p",
        { class: "sum" },
        `${pieces.length === 1 ? "One piece" : `${pieces.length} pieces`} from ${groups.length === 1 ? "one museum" : `${groups.length} museums`}. Together they need ${(box.w / 100).toFixed(2)} m of wall, ${(box.h / 100).toFixed(2)} m high.${waiting ? ` ${waiting === 1 ? "One more piece is" : `${waiting} more pieces are`} not in the frame yet.` : ""}`,
      ),
      this.#hangingPlan(box),
      el(
        "table",
        {},
        el("thead", {}, el("tr", {}, ...["Piece", "Museum", "Inventory", "Size"].map((name) => el("th", { scope: "col" }, name)))),
        el(
          "tbody",
          {},
          ...pieces.map(({ record }) =>
            el(
              "tr",
              {},
              el("td", {}, record.title),
              el("td", {}, `${record.museum}, ${record.city}`),
              el("td", {}, record.inventory || "on request"),
              el("td", {}, size(record)),
            ),
          ),
        ),
      ),
      el(
        "div",
        { class: "letters" },
        ...groups.map((group) => {
          const letter = this.letters.get(group.desk) ?? plainLetter(group, context(group));
          return el(
            "section",
            { class: "letter", lang: LANGS[letter.language] },
            el("h4", {}, `${group.museum}, ${group.city}`),
            el("p", {}, letter.subject),
            el("p", {}, letter.body),
            el("ul", { class: "objects", lang: "en" }, ...group.records.map((record) => el("li", {}, objectText(record)))),
          );
        }),
      ),
    );
    const tools = el(
      "div",
      { class: "sheet-tools" },
      el("button", { type: "button", class: "solid", onclick: () => window.print() }, "Print the file"),
      el("button", { type: "button", class: "plain", onclick: () => this.askLetters() }, "Write each letter in the museum’s own language"),
      el("span", { id: "letters-status", role: "status" }),
    );
    $("#file").replaceChildren(tools, sheet);
    document.querySelector(".print-copy")?.remove();
    document.body.append(el("div", { class: "print-copy", "aria-hidden": "true" }, sheet.cloneNode(true)));
  }

  /** How the pieces would hang, in proportion. */
  #hangingPlan(box) {
    const part = (value, whole) => `${(100 * value) / whole}%`;
    const place = ({ x, y, w, h }) => ({
      left: part(x - box.x, box.w),
      top: part(y - box.y, box.h),
      width: part(w, box.w),
      height: part(h, box.h),
    });
    const empty = [...(this.frame.work?.gaps ?? []).filter((gap) => !gap.under), ...this.frame.waiting()];
    return el(
      "div",
      {
        class: "plan",
        role: "img",
        "aria-label": "How the pieces would hang",
        style: { "aspect-ratio": `${box.w} / ${box.h}`, "--shape": Math.min(1, box.w / box.h / 2.2) },
      },
      ...empty.map((gap) => el("i", { style: place(gap) })),
      ...this.frame.pieces.map(({ record, x, y }) =>
        el("img", { src: record.image.src, alt: "", crossorigin: "anonymous", style: place({ x, y, w: record.width, h: record.height }) }),
      ),
    );
  }

  askLetters() {
    if (this.assistant?.keyless) {
      $("#letters-status").textContent = "This takes your own AI key.";
      this.openDrawer(true);
      return;
    }
    $("#letters-status").textContent = "Writing the letters.";
    this.send("Write the loan letters, one to each museum, each in that museum's own language.");
  }

  #posters() {
    const works = this.works.filter((work) => work.gaps.some((gap) => gap.sized));
    $("#posters").replaceChildren(
      ...works.flatMap((work) =>
        work.gaps
          .filter((gap) => gap.sized)
          .map((gap) =>
            el(
              "li",
              { "data-gap": `${work.id}/${gap.id}` },
              el("i", { "aria-hidden": "true", style: { width: `${gap.w * 1.15}px`, height: `${gap.h * 1.15}px` } }),
              el("b", {}, `${work.maker}, ${work.year}`),
              el("p", {}, `${gap.wanted}. About ${Math.round(gap.h)} × ${Math.round(gap.w)} cm.`),
            ),
          ),
      ),
    );
  }

  compare() {
    const form = new FormData($("#measure"));
    const [height, width] = ["height", "width"].map((name) => Number(String(form.get(name)).replace(",", ".")));
    const verdict = $("#verdict");
    document.querySelectorAll("#posters li").forEach((node) => node.classList.remove("near"));
    if (!(height > 0 && width > 0 && height < 1000 && width < 1000)) {
      verdict.textContent = "Give both sides in centimetres.";
      return;
    }
    const all = compareWithGaps({ height, width }, this.works);
    const fits = all.filter((entry) => entry.fits);
    const [best] = all;
    for (const entry of fits) $(`#posters li[data-gap="${entry.work}/${entry.gap.id}"]`)?.classList.add("near");
    const off = (cm, more, less) => (Math.abs(cm) < 0.05 ? "" : `${Math.abs(cm)} cm too ${cm > 0 ? more : less}`);
    verdict.textContent = fits.length
      ? `That is the size of a missing piece by ${fits[0].maker}. Before you hang it over the stove, show it to a museum.`
      : `Not one of these. The closest is the missing panel by ${best.maker}, and yours is ${list([off(best.taller, "tall", "short"), off(best.wider, "wide", "narrow")].filter(Boolean))}.`;
  }

  #credits() {
    const sources = [...new Set([...this.starts.values()].map((record) => record.image.credit))];
    $("#credits").textContent = `Pictures: ${sources.join("; ")}. Each record names its own sources.`;
  }

  openDrawer(settings = false) {
    $("#drawer").hidden = false;
    $("#open-assistant").setAttribute("aria-expanded", "true");
    const panel = document.querySelector("#agent-app .ns-settings");
    if (panel) panel.open = settings;
    else this.settingsWanted = settings;
    (settings ? document.querySelector("#ns-key") : document.querySelector("#ns-input"))?.focus();
  }

  closeDrawer() {
    $("#drawer").hidden = true;
    $("#open-assistant").setAttribute("aria-expanded", "false");
    $("#open-assistant").focus();
  }
}

const COUNT = { 5: "Five", 6: "Six", 7: "Seven", 8: "Eight", 9: "Nine" };
const LANGS = { English: "en", French: "fr", Italian: "it", German: "de", Spanish: "es", Portuguese: "pt", Dutch: "nl", Danish: "da" };

export const studio = new Studio();
