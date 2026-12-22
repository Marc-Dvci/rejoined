// Draws the frame on the wall at true scale: the pieces, the hatched places, the measured edges.

import { $, el } from "./dom.js";
import { hatch, palette } from "./hatch.js";

/** A pencil is 19 cm long and about 0.7 cm thick. */
const PENCIL = { w: 19, h: 0.75 };
const LOST = "still missing";

export class Wall {
  /**
   * @param {{onPiece: (ref: string) => void, source: (record: any) => string}} options
   */
  constructor({ onPiece, source }) {
    this.onPiece = onPiece;
    this.source = source;
    this.root = $("#frame");
    this.canvas = el("canvas", { "aria-hidden": "true" });
    this.shown = new Map();
    this.colours = new Map();
    this.states = new Map();
    /** Close to the first piece, as a visitor meets it in its museum, until the others are asked. */
    this.close = false;
    this.root.append(this.canvas);
    new ResizeObserver(() => this.draw()).observe($("#hang"));
  }

  /** @param {any} frame */
  show(frame) {
    this.frame = frame;
    const refs = new Set(frame.pieces.map(({ record }) => record.ref));
    for (const [ref, node] of this.shown)
      if (!refs.has(ref)) {
        node.remove();
        this.shown.delete(ref);
      }
    let late = 0;
    for (const piece of frame.pieces) {
      if (this.shown.has(piece.record.ref)) continue;
      const node = this.#hang(piece, late);
      if (piece.order > 0) late += 1;
      this.shown.set(piece.record.ref, node);
      this.root.append(node);
    }
    this.draw();
  }

  /** Mark what a desk is doing: being asked, or silent. */
  mark(desk, state) {
    this.states.set(desk, state);
    this.draw();
  }

  /** Stand close to the first piece again, or step back to see the whole frame. */
  stand(close) {
    this.close = close;
    if (close) this.states.clear();
  }

  stepBack() {
    if (!this.close) return;
    this.close = false;
    this.draw();
  }

  #hang({ record, order }, late) {
    const image = el("img", { src: this.source(record), alt: "", crossorigin: "anonymous", decoding: "async" });
    const node = el(
      "button",
      {
        type: "button",
        class: `piece${order > 0 ? " arriving" : ""}`,
        "aria-label": `${record.title}, ${record.museum}, ${record.city}. Open its record.`,
        "data-ref": record.ref,
        style: { "--late": `${late * 0.28}s` },
        onclick: () => this.onPiece(record.ref),
      },
      image,
    );
    if (record.shape) node.classList.add(record.shape);
    const ready = () => {
      node.classList.add("ready");
      this.colours.set(record.ref, palette(image));
      this.draw();
    };
    if (image.complete && image.naturalWidth) ready();
    else image.addEventListener("load", ready, { once: true });
    return node;
  }

  /** The space the wall has for the frame, in pixels. */
  #room() {
    const hang = $("#hang");
    const style = getComputedStyle(hang);
    return {
      w: hang.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      h: parseFloat(style.getPropertyValue("--room")) * window.innerHeight * 0.01,
    };
  }

  draw() {
    if (!this.frame?.pieces.length) {
      this.root.style.width = this.root.style.height = "0px";
      return;
    }
    const box = this.frame.bounds();
    const room = this.#room();
    const scale = Math.min(room.w / box.w, room.h / (box.h + 6), 14);
    const px = (cm) => Math.round(cm * scale * 10) / 10;
    const put = ({ x, y, w, h }) => ({ x: px(x - box.x), y: px(y - box.y), w: px(w), h: px(h) });
    const size = { w: px(box.w), h: px(box.h) };
    this.root.style.width = `${size.w}px`;
    this.root.style.height = `${size.h}px`;

    const pictures = [];
    for (const { x, y, record } of this.frame.pieces) {
      const node = this.shown.get(record.ref);
      const place = put({ x, y, w: record.width, h: record.height });
      const image = node.querySelector("img");
      // Museums measure to the millimetre and photographs are cropped by hand: keep the picture's own shape.
      if (image.naturalWidth) {
        const own = place.h * (image.naturalWidth / image.naturalHeight);
        if (Math.abs(own - place.w) / place.w < 0.08) {
          place.x += (place.w - own) / 2;
          place.w = own;
        }
      }
      Object.assign(node.style, { left: `${place.x}px`, top: `${place.y}px`, width: `${place.w}px`, height: `${place.h}px` });
      pictures.push({ ...place, colours: this.colours.get(record.ref) ?? null });
    }
    const roomy = ({ w, h }) => w > 74 && h > 40;
    const hole = (text, small) => ({ w: text.length * (small ? 8.2 : 10.5) + 26, h: small ? 34 : 58 });
    const waiting = this.frame.waiting().map((slot) => {
      const place = put(slot);
      const state = this.states.get(slot.desk);
      const words = slot.desk && state && state !== "answered" && roomy(place) ? slot.city : "";
      return { ...place, slot, words, ...(words ? { hole: hole(words) } : {}) };
    });
    const complete = !waiting.length;
    const lost = (this.frame.work?.gaps ?? []).some((gap) => gap.what);
    const gaps = (this.frame.work?.gaps ?? []).map((gap) => {
      const place = put(gap);
      const words = complete && lost && !gap.under && roomy(place) ? LOST : "";
      return { ...place, gap, words, ...(words ? { hole: hole(words, true) } : {}) };
    });
    hatch(
      this.canvas,
      size,
      [...gaps.map((entry) => ({ ...entry, lost: complete })), ...waiting.map((entry) => ({ ...entry, lost: false }))],
      pictures,
    );
    this.#label(waiting, gaps);
    this.#pencil(scale * this.#stand(pictures[0], size, room), size);
  }

  /** Move the wall so that the first piece fills the view, or show the whole frame. Returns the enlargement. */
  #stand(first, size, room) {
    const near = this.close && this.frame.pieces.length === 1;
    const zoom = near ? Math.max(1, Math.min(room.w / (first.w * 1.5), (room.h * 0.94) / first.h, 3.6)) : 1;
    $("#hang").classList.toggle("near", near);
    // The enlarged piece takes no room in the layout, so the words above and the pencil below make way for it.
    const beyond = near ? Math.max(0, Math.round((first.h * zoom - size.h) / 2)) : 0;
    this.root.style.marginTop = beyond ? `${beyond}px` : "";
    $("#pencil").style.marginTop = near ? `${beyond + 18}px` : "";
    $("#hang").style.minHeight = near ? `${Math.round(room.h * 0.94 + 74)}px` : "";
    const shift = (start, length, whole) => (near ? whole / 2 - (start + length / 2) : 0) * zoom;
    this.root.style.transform = near
      ? `translate(${shift(first.x, first.w, size.w)}px, ${shift(first.y, first.h, size.h)}px) scale(${zoom})`
      : "";
    return zoom;
  }

  /** Lettering straight on the wall, in a gap of the hatching. */
  #label(waiting, gaps) {
    this.root.querySelectorAll(".place").forEach((node) => node.remove());
    const doing = { slip: "", asking: "is looking", silent: "found nothing", declined: "was not asked" };
    for (const { x, y, w, h, words, slot } of [...waiting, ...gaps]) {
      if (!words) continue;
      const state = slot ? this.states.get(slot.desk) : "lost";
      const box = { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` };
      this.root.append(
        el("p", { class: `place is-${state}`, style: box }, el("span", {}, words, doing[state] ? el("small", {}, doing[state]) : null)),
      );
    }
  }

  #pencil(scale, size) {
    const pencil = $("#pencil");
    pencil.hidden = false;
    pencil.style.setProperty("--w", `${PENCIL.w * scale}px`);
    pencil.style.setProperty("--h", `${Math.max(3, PENCIL.h * scale)}px`);
    pencil.style.maxWidth = `${Math.max(size.w, 220)}px`;
  }

  /**
   * Show two measured edges where pieces meet, for a few seconds.
   *
   * @param {{record: any, edge: any, x: number, y: number}} piece
   * @param {{x: number, y: number, record: any}} neighbour
   */
  measure(piece, neighbour) {
    if (!neighbour || !this.shown.has(piece.record.ref)) return;
    const [upper, lower] = piece.y < neighbour.y ? [piece, neighbour] : [neighbour, piece];
    if (piece.edge.edge !== "width") return;
    const [a, b] = [upper, lower].map(({ record }) => this.shown.get(record.ref));
    const line = (node, top, cm, side) =>
      el(
        "p",
        { class: `measure ${side}`, "aria-hidden": "true", style: { left: node.style.left, width: node.style.width, top: `${top}px` } },
        el("span", {}, `${cm} cm`),
      );
    const seam = parseFloat(b.style.top);
    const lines = [line(a, seam - 1, upper.record.width, "up"), line(b, seam - 1, lower.record.width, "down")];
    this.root.append(...lines);
    setTimeout(() => lines.forEach((node) => node.remove()), 7000);
  }
}
