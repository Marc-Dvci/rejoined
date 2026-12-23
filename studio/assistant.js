// Mounts the official browser runtime in the page's drawer and gives it this site's own
// consent slip, confirmation dialog and progress signals. Used by the frame and every desk.

import { keepPlain } from "./progress.js";

const HOST = (origin) => {
  try {
    return new URL(origin.includes("://") ? origin : `https://${origin}`).host;
  } catch {
    return String(origin);
  }
};

/**
 * @typedef {{name: string, museum: string, id: string}} Partner
 * @typedef {"slip" | "asking" | "answered" | "silent" | "declined"} PartnerState
 */

export class Assistant {
  /**
   * @param {{
   *   greeting: string,
   *   partners?: Map<string, Partner>,
   *   dialogs?: Record<string, {title: string, sentence: string, confirm: string, decline: string}>,
   *   onPartner?: (host: string, state: PartnerState) => void,
   *   onTurn?: (running: boolean, asked: string, answer: string) => void,
   *   before?: (asked: string) => string[] | null,
   *   keyless?: string,
   * }} options
   */
  constructor({
    greeting,
    partners = new Map(),
    dialogs = {},
    onPartner = () => {},
    onTurn = () => {},
    before = () => null,
    keyless = "",
  }) {
    this.greeting = greeting;
    /** What the site says when it runs without the visitor's key. */
    this.words = keyless;
    this.partners = partners;
    this.dialogs = dialogs;
    this.onPartner = onPartner;
    this.onTurn = onTurn;
    /** The visitor's messages that go with a new one, or null for the whole conversation. */
    this.before = before;
    /** The conversation set aside while such a message runs, and how many messages went with it. */
    this.earlier = null;
    this.carried = 0;
    /** Hosts the visitor agreed to contact in this visit. */
    this.allowed = new Set();
    this.allowAll = false;
    /** One slip at a time: the next one waits for this answer. */
    this.asking = Promise.resolve();
    this.engine = null;
  }

  async start() {
    const status = document.querySelector("#assistant-status");
    const base = new URL("./", document.baseURI).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const { engine, trace } = await boot("#agent-app", {
        originUrl: base,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", base).href,
      });
      this.engine = engine;
      this.runtimeReview = engine.onActionConfirm;
      engine.onActionConfirm = (items) => this.review(items);
      engine.onConsent = (info) => this.consent(info);
      trace.addEventListener("event", ({ detail }) => this.follow(detail));
      for (const [id, mark] of [
        ["ns-key", "key"],
        ["ns-apply", "key-save"],
      ])
        document.getElementById(id)?.setAttribute("data-agent-check", mark);
      const log = document.querySelector("#ns-msgs");
      if (log)
        for (const [name, value] of [
          ["tabindex", "0"],
          ["role", "log"],
          ["aria-label", "Conversation"],
        ])
          log.setAttribute(name, value);
      keepPlain(log);
      const first = document.querySelector("#ns-msgs .ns-msg.bot");
      if (first) first.textContent = this.greeting;
      const settings = document.querySelector("#agent-app .ns-settings");
      if (settings) settings.open = false;
      this.keyless = !!engine.publisherFundedLLM;
      status.textContent = engine.publisherFundedLLM ? this.words : "Running on your own AI key, in this browser.";
      return this;
    } catch (error) {
      status.textContent = "The agents could not start. Reload the page to try again.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Send a message as if the visitor had typed it in the chat.
   *
   * @param {string} text
   */
  ask(text) {
    const input = document.querySelector("#ns-input");
    const send = document.querySelector("#ns-send");
    if (!input || !send) return false;
    input.value = text;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    send.click();
    return true;
  }

  /**
   * The slip that names the site, shows the request and waits for an answer.
   *
   * @param {{kind?: string, peerLabel?: string, peerOrigin: string, requestText?: string}} info
   * @returns {Promise<"allow" | "always" | "decline">}
   */
  consent(info) {
    const answer = this.asking.then(() => this.askOnce(info));
    this.asking = answer.catch(() => {});
    return answer;
  }

  /** @returns {Promise<"allow" | "always" | "decline">} */
  askOnce(info) {
    const host = HOST(info.peerOrigin);
    const partner = this.partners.get(host);
    if (partner && this.allowAll) {
      this.allowed.add(host);
      return Promise.resolve("allow");
    }
    if (partner) this.onPartner(host, "slip");
    const place = document.querySelector("#slip-place") ?? document.querySelector("#ns-msgs");
    const slip = document.createElement("div");
    slip.className = "slip ns-consent";
    slip.setAttribute("role", "group");
    const title = document.createElement("h2");
    title.tabIndex = -1;
    title.textContent = `Ask ${partner?.name ?? info.peerLabel ?? host}?`;
    slip.setAttribute("aria-label", title.textContent);
    const request = document.createElement("p");
    const said = document.createElement("q");
    said.textContent = info.requestText ?? "";
    const address = document.createElement("span");
    address.className = "host";
    address.textContent = host;
    const museum = partner && (/^the /i.test(partner.museum) ? partner.museum : `the ${partner.museum}`);
    request.append(
      partner ? `It is an independent website built from published sources on the pieces at ${museum}, ` : "It is another website, ",
      address,
      ". It will receive only this: ",
      said,
    );
    const actions = document.createElement("div");
    actions.className = "slip-actions";
    slip.append(title, request, actions);
    place.append(slip);
    if (!document.activeElement || document.activeElement === document.body || !document.activeElement.closest("dialog"))
      title.focus({ preventScroll: true });
    return new Promise((resolve) => {
      const answer = (decision) => {
        if (decision !== "decline") this.allowed.add(host);
        else this.onPartner(host, "declined");
        slip.remove();
        resolve(decision);
      };
      const button = (label, kind, press) => {
        const element = document.createElement("button");
        element.type = "button";
        element.textContent = label;
        element.className = kind;
        element.addEventListener("click", press, { once: true });
        actions.append(element);
      };
      button("Yes, ask", "yes", () => answer("allow"));
      if (partner && this.partners.size > 1) {
        button("Yes to every museum", "plain all", () => {
          this.allowAll = true;
          answer("allow");
        });
      }
      button("No", "plain no", () => answer("decline"));
      slip.scrollIntoView({ block: "nearest" });
    });
  }

  /**
   * @param {{action: string, origin: string, effect: string, arguments: object}[]} items
   * @returns {Promise<boolean>}
   */
  review(items) {
    const words = items.length === 1 && items[0].origin === location.origin ? this.dialogs[items[0].action] : null;
    if (!words) return this.runtimeReview(items);
    return Assistant.confirm(words);
  }

  /**
   * @param {{title: string, sentence: string, confirm: string, decline: string}} words
   * @returns {Promise<boolean>}
   */
  static confirm(words) {
    const dialog = document.createElement("dialog");
    dialog.className = "confirm";
    const title = document.createElement("h2");
    title.textContent = words.title;
    title.tabIndex = -1;
    title.autofocus = true;
    title.id = "confirm-title";
    dialog.setAttribute("aria-labelledby", "confirm-title");
    const sentence = document.createElement("p");
    sentence.textContent = words.sentence;
    const row = document.createElement("div");
    const yes = document.createElement("button");
    yes.className = "solid";
    yes.textContent = words.confirm;
    yes.addEventListener("click", () => dialog.close("yes"));
    const no = document.createElement("button");
    no.className = "plain";
    no.textContent = words.decline;
    no.addEventListener("click", () => dialog.close("no"));
    row.append(yes, no);
    dialog.append(title, sentence, row);
    document.body.append(dialog);
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => {
        dialog.remove();
        resolve(dialog.returnValue === "yes");
      });
    });
  }

  /**
   * Turn the runtime's trace into what the page shows: which desk is being asked, and what
   * came back.
   *
   * @param {any} event
   */
  follow(event) {
    if (event.kind === "run") {
      if (event.phase === "start") {
        this.asked = String(event.input ?? "");
        const messages = this.before(this.asked);
        if (this.engine && messages) {
          this.earlier = this.engine.history;
          this.engine.history = messages.map((content) => ({ role: "user", content }));
          this.carried = messages.length;
        }
      }
      if (event.phase === "end" && this.earlier) {
        this.engine.history = [...this.earlier, ...this.engine.history.slice(this.carried)].slice(-24);
        this.earlier = null;
      }
      this.onTurn(event.phase !== "end", this.asked ?? "", String(event.answerPreview ?? ""));
    }
    if (event.kind !== "remote_call" && event.kind !== "remote_fetch") return;
    const host = HOST(event.peerOrigin ?? event.origin ?? event.target ?? "");
    if (!this.partners.has(host)) return;
    if (event.phase === "start") this.onPartner(host, "asking");
    if (event.kind === "remote_call" && event.phase === "end") {
      const empty = event.status === "error" || /NOTHING FOUND/i.test(event.responsePreview ?? "");
      this.onPartner(host, empty ? "silent" : "answered");
    }
  }
}
