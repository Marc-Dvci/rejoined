// Which painting a visitor means. The page knows some works piece by piece, and by name a longer
// register of works whose pieces hang in several countries and have no desk here yet. Anything else
// is a painting it does not know, and it says so. Pure rules, no page and no network.

import { Frame, named } from "./frame.mjs";
import { fold, words } from "./text.mjs";

/**
 * @typedef {{id: string, title: string, makers: string[], pieces: number, countries: string[], work?: string}} Entry
 */

/** Words for the form of a work. Many works share them, so they single none out. */
const FORM = new Set("altar altarpiece altars diptych painting panel panels polyptych predella triptych".split(" "));
/** Subjects that were painted hundreds of times: such a title needs its painter beside it. */
const SUBJECT = new Set(
  "adoration angels annunciation assumption child christ conception cross crucifixion elevation holy immaculate judgement last madonna magi mary nativity saint saints scenes virgin".split(
    " ",
  ),
);
const SMALL = new Set("the and with from for van von der den del della dei degli master meister".split(" "));

const telling = (text) => words(text).filter((word) => word.length > 2 && !SMALL.has(word));

/**
 * The entry of the register a sentence names, if it names one clearly.
 *
 * @param {string} asked
 * @param {Entry[]} register
 * @returns {{entry: Entry, whole: boolean} | null} `whole` when the sentence holds the full title
 */
export function findEntry(asked, register) {
  const sentence = ` ${fold(asked)} `;
  const said = new Set(words(asked));
  const found = register
    .map((entry) => {
      const own = telling(entry.title).filter((word) => !FORM.has(word));
      const share = own.length ? own.filter((word) => said.has(word)).length / own.length : 0;
      const makers = entry.makers.filter((maker) =>
        /^(master|meister) /i.test(maker) ? sentence.includes(` ${fold(maker)} `) : said.has(words(maker).at(-1)),
      ).length;
      const whole = sentence.includes(` ${fold(entry.title)} `);
      const rare = own.some((word) => !SUBJECT.has(word));
      const clear = makers ? whole || share > 0.6 : whole && rare;
      return { entry, whole, score: clear ? (whole ? 2 : 0) + share + makers : 0 };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score);
  return found[0] ? { entry: found[0].entry, whole: found[0].whole } : null;
}

/**
 * The painting a sentence names: a work this page can bring together, an entry of the register, or neither.
 *
 * @param {string} asked
 * @param {import("./frame.mjs").Work[]} works
 * @param {Entry[]} [register]
 * @returns {{work: import("./frame.mjs").Work | null, also: import("./frame.mjs").Work | null, entry: Entry | null}}
 */
export function recognise(asked, works, register = []) {
  const [best, second] = new Frame(works).find(asked);
  const known = findEntry(asked, register);
  const own = known?.entry.work && works.find((work) => work.id === known.entry.work);
  if (own) return { work: own, also: null, entry: null };
  // A work of the page wins when the sentence names it or its painter better than the register's entry.
  if (known && !(best && best.score >= 3 && !known.whole)) return { work: null, also: null, entry: known.entry };
  if (!best) return { work: null, also: null, entry: null };
  return { work: best.work, also: second && second.score > best.score * 0.8 ? second.work : null, entry: null };
}

const list = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));

/** @param {Entry} entry */
export const byline = ({ title, makers }) =>
  makers.length ? `${title} by ${list(makers.map((maker) => maker.replace(/^Master /, "the Master ")))}` : title;

/** @param {Entry} entry */
export const whereabouts = ({ pieces, countries }) => `${pieces} pieces in ${list(countries)}`;

/** What to say about a work of the register. @param {Entry} entry */
export const elsewhere = (entry) =>
  `${byline(entry)} is scattered too: Wikidata lists ${whereabouts(entry)}. No desk here answers for them yet, so the frame stays as it is.`;

/**
 * What opening a painting by name comes to: the work to put in the frame, or the reason why there is none.
 *
 * @param {string} name
 * @param {import("./frame.mjs").Work[]} works
 * @param {Entry[]} [register]
 */
export function opening(name, works, register = []) {
  const { work, also, entry } = recognise(name, works, register);
  if (work) return { work, also, reason: "" };
  return {
    work: null,
    also: null,
    reason: entry
      ? `${elsewhere(entry)} Answer the visitor with this now. Call no desk and no other action: the painting in the frame is another one.`
      : "This page does not know a cut-up painting by that name. If the visitor gave its title in another language, call this once more with the English title. If the visitor named a museum that has a desk, ask that desk once. Otherwise tell the visitor that no desk here knows it, and ask none.",
  };
}

/** The words of a request that names no painting, so that "find the rest of it" is about the one in the frame. */
const PLAIN = new Set(
  `a about above again all also altarpiece am an and another any are around as ask at away back be been before beside below belong belongs both
  bring but by call can canvas carry check complete continue could cut did do does done each else every everything exist find finish for found
  fragment fragments frame from full get give go going half halves hall hang hanging hangs happened has have held help here hi hold holds how i if in into is
  it its join joined keep know last left let like locate look looking lost make me missing more museum museums my need new next no now of off
  ok okay on once one ones or original other others our out over page paint painted painting paintings panel panels part parts picture pictures piece pieces place
  places please pull put question reassemble rebuild rejoin remaining rest restore reunite right room said same sawn say scattered search section see seek show side sold some
  somewhere standing start still take tell that the their them then there these they thing this those through to together too top try up upper us
  visit want was we were what whats when where wheres which who whole whose will with without work works world would yes you your
  cherche dans des du est et il la le les manque montre musee musees ou où reste sont tableau trouve trouver un une
  bild bilder das dem den der die ein fehlt finde ist rest stucke sind teile wo zeig`
    .split(/\s+/)
    .map(fold),
);

/**
 * Whether a sentence names something that is neither plain request nor part of the work in the frame.
 *
 * @param {string} asked
 * @param {import("./frame.mjs").Work | null | undefined} work the work in the frame
 */
export function namesAnother(asked, work) {
  const own = new Set(
    work
      ? words([work.title, ...work.names, work.maker, ...work.slots.flatMap((slot) => [slot.title, slot.museum, slot.city])].join(" "))
      : [],
  );
  return words(asked).some((word) => word.length > 1 && !PLAIN.has(word) && !own.has(word));
}

/**
 * Whether an agent may put this work in the frame. The visitor's own message has to name it. A title in
 * another language counts too, as long as no other website has been heard since the visitor spoke.
 *
 * @param {{asked: string, work: import("./frame.mjs").Work, current: import("./frame.mjs").Work | null, heard: boolean}} turn
 * @param {import("./frame.mjs").Work[]} works
 * @param {Entry[]} [register]
 */
export function mayOpen({ asked, work, current, heard }, works, register = []) {
  if (work === current) return true;
  const meant = recognise(asked, works, register);
  if (meant.work) return meant.work.id === work.id || meant.also?.id === work.id;
  if (meant.entry) return false;
  if ([work, ...work.slots].some(({ title }) => named(asked, { title, maker: work.maker }))) return true;
  return !heard && namesAnother(asked, current);
}
