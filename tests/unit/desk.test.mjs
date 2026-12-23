import assert from "node:assert/strict";
import test from "node:test";
import { allowSearch, findPieces, PAUSE_MS, search, terms } from "../../core/registrar.mjs";
import { compareWithGaps } from "../../core/gaps.mjs";
import { apart, kilometres } from "../../core/geo.mjs";
import { checkLetter, dateIn, objectLines, objectText, plainLetter, requests } from "../../core/loan.mjs";
import { prove, sentences } from "../../core/proof.mjs";
import { clip, fold, fullSentences, plain, tidy } from "../../core/text.mjs";
import { HUNTING, LADIES, LIBERTY, WORK } from "./pieces.mjs";

const RECORDS = [HUNTING, LIBERTY, { ...LADIES, work: WORK.title }];
const memory = () => {
  const kept = new Map();
  return { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
};

test("the desk finds a piece by title, painter, inventory number or a word of its record", () => {
  for (const [asked, ref] of [
    ["Hunting on the Lagoon", HUNTING.ref],
    ["Delacroix", LIBERTY.ref],
    ["79.PB.72", HUNTING.ref],
    ["wood grain", HUNTING.ref],
  ])
    assert.equal(search(RECORDS, asked)[0].record.ref, ref);
});

test("common words alone find nothing", () => {
  assert.deepEqual(search(RECORDS, "which pieces of the painting do you hold"), []);
  assert.deepEqual(terms("Which pieces of it do you hold?"), []);
});

test("the desk answers with refs, sizes and the exact words of its records", () => {
  const { pieces } = findPieces({ records: RECORDS, museum: "Test", city: "Test" }, { words: "Carpaccio lagoon" });
  assert.equal(pieces[0].ref, HUNTING.ref);
  assert.equal(pieces[0].size_cm, "75.6 high, 63.8 wide");
  assert.deepEqual(pieces[0].record, [HUNTING.texts[0].words]);
});

test("a desk that holds nothing says so", () => {
  const answer = findPieces({ records: RECORDS, museum: "Test", city: "Test" }, { words: "Vermeer pearl" });
  assert.deepEqual(answer.pieces, []);
  assert.match(answer.next, /NOTHING FOUND/);
});

test("a third search for the same question is refused, and a new question starts again", () => {
  const store = memory();
  const desk = { records: RECORDS, museum: "Test", city: "Test" };
  const at = (now) => findPieces(desk, { words: "Carpaccio" }, store, now).ok;
  assert.deepEqual([at(1000), at(2000), at(3000), at(3000 + PAUSE_MS)], [true, true, false, true]);
});

test("a browser that refuses storage does not stop the search", () => {
  const refuses = {
    getItem: () => null,
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.equal(allowSearch(refuses, 1), true);
  assert.equal(allowSearch({ getItem: () => "{broken", setItem: () => {} }, 1), true);
  assert.equal(allowSearch(null, 1), true);
});

test("a panel of the right size matches the missing door, and one 6 cm wider does not", () => {
  assert.equal(compareWithGaps({ height: 168, width: 63 }, [WORK])[0].fits, true);
  const [wide] = compareWithGaps({ height: 168, width: 69.8 }, [WORK]);
  assert.deepEqual([wide.fits, wide.wider], [false, 6]);
});

test("the closest missing panel comes first, and gaps without a known size are left out", () => {
  const works = [
    {
      id: "a",
      title: "A",
      maker: "A",
      gaps: [
        { id: "x", w: 20, h: 25, sized: true },
        { id: "y", w: 50, h: 50 },
      ],
    },
    WORK,
  ];
  const all = compareWithGaps({ height: 26, width: 21 }, works);
  assert.deepEqual(
    all.map((entry) => entry.gap.id),
    ["x", "door"],
  );
});

test("Venice and Los Angeles are 9,900 km apart, and near museums are not rounded to zero", () => {
  assert.equal(
    apart([
      [45.4337, 12.3372],
      [34.078, -118.4741],
    ]),
    9900,
  );
  assert.equal(
    apart([
      [40.7712, -73.9673],
      [40.7794, -73.9632],
    ]),
    1,
  );
  assert.ok(Math.abs(kilometres([0, 0], [0, 180]) - 20015) < 1);
});

test("one request per museum, with every object it holds", () => {
  const list = requests([{ record: LADIES }, { record: HUNTING }, { record: { ...LADIES, ref: "venice:other" } }]);
  assert.deepEqual(
    list.map((entry) => [entry.desk, entry.records.length]),
    [
      ["venice", 2],
      ["los-angeles", 1],
    ],
  );
});

test("the plain letter names the object, the other museums and the dates", () => {
  const { subject, body } = plainLetter(
    { museum: "Museo Correr", records: [LADIES] },
    {
      work: WORK.title,
      maker: "Vittore Carpaccio",
      others: ["J. Paul Getty Museum, Los Angeles"],
      show: { host: "Our Museum", from: "1 March 2029", to: "30 June 2029" },
    },
  );
  assert.match(subject, /Two Venetian Ladies/);
  for (const words of ["Our Museum", "1 March 2029", "J. Paul Getty Museum"]) assert.ok(body.includes(words));
});

test("a letter says that the whole work is in one museum only when it is", () => {
  const letter = (waiting) =>
    plainLetter(
      { museum: "Museo Correr", records: [LADIES] },
      { work: WORK.title, maker: "Vittore Carpaccio", others: [], waiting, show: {} },
    ).body;
  assert.match(letter(0), /Every surviving piece of this work is in your collection/);
  assert.doesNotMatch(letter(1), /in your collection/);
  assert.match(letter(1), /More pieces of the same work survive/);
});

test("the data under a letter comes from the record, and a size nobody published is left out", () => {
  assert.deepEqual(objectLines(HUNTING).slice(2, 4), ["75.6 × 63.8 cm", "Inventory number 79.PB.72"]);
  assert.ok(
    !objectLines({ ...HUNTING, unsized: true })
      .join(" ")
      .includes("cm"),
  );
});

test("the exhibition's dates are written in the letter's language", () => {
  assert.equal(dateIn("1 March 2029", "it"), "1 marzo 2029");
  assert.equal(dateIn("30 June 2029", "de"), "30. Juni 2029");
  assert.equal(dateIn("1 March 2029", "en"), "1 March 2029");
  assert.equal(dateIn("spring 2029", "fr"), "spring 2029");
  assert.equal(dateIn("", "fr"), "");
});

test("under a letter, the object reads as one sentence and its references", () => {
  assert.equal(
    objectText(HUNTING),
    "Vittore Carpaccio, Hunting on the Lagoon, about 1490 to 1495, oil on panel, 75.6 × 63.8 cm. Inventory number 79.PB.72. The J. Paul Getty Museum, Los Angeles.",
  );
  assert.equal(
    objectText({ ...LADIES, unsized: true }),
    "Vittore Carpaccio, Two Venetian Ladies, about 1490 to 1495, oil on panel. Museo Correr, Venice.",
  );
});

test("a letter may use the exhibition's dates and may not bring in another number", () => {
  const show = { from: "1 March 2029", to: "30 June 2029" };
  const body =
    "Gentile registrar, stiamo preparando una mostra dal 1 March 2029 al 30 June 2029 che riunisce i pezzi di questa pala. Saremmo lieti di chiedere in prestito il vostro dipinto.";
  assert.equal(checkLetter({ subject: "Richiesta di prestito", body }, { records: [LADIES] }, show).ok, true);
  const verdict = checkLetter(
    { subject: "Richiesta di prestito", body: `${body} Assicurazione: 5000000 euro.` },
    { records: [LADIES] },
    show,
  );
  assert.equal(verdict.ok, false);
  assert.match(verdict.reason, /5000000/);
});

test("a decimal comma is the same number as a decimal point", () => {
  const body =
    "Sehr geehrte Damen und Herren, wir bitten um die Leihgabe Ihrer Tafel, die 63,5 cm breit ist, für unsere Ausstellung, in der alle Teile zum ersten Mal wieder zusammenkommen.";
  assert.equal(checkLetter({ subject: "Leihanfrage", body }, { records: [LADIES] }, { from: "", to: "" }).ok, true);
});

test("a letter of one line is refused", () => {
  assert.match(checkLetter({ subject: "Loan", body: "Please lend it." }, { records: [LADIES] }, { from: "", to: "" }).reason, /too short/);
});

test("the proof finder returns a sentence that passes the rules, and nothing for strangers", () => {
  const proof = prove(HUNTING, LADIES, { side: "above" });
  assert.match(proof.words, /Correr Museum in Venice/);
  assert.equal(prove(LIBERTY, LADIES), null);
});

test("an initial or an abbreviation does not end a sentence", () => {
  assert.deepEqual(sentences("It went to J. Paul Getty in 1979. The other half stayed."), [
    "It went to J. Paul Getty in 1979.",
    "The other half stayed.",
  ]);
});

test("text is compared without case, accents or punctuation, and cut at a word", () => {
  assert.equal(fold("Frédéric Chopin’s « portrait »"), "frederic chopin s portrait");
  assert.equal(tidy("  a\u00ad  b "), "a b");
  assert.equal(clip("one two three four", 17), "one two three\u2026");
  assert.equal(clip("short", 12), "short");
});

test("a model's Markdown reaches the page as plain prose, its list items joined", () => {
  assert.equal(
    plain(
      "The frame now holds six pieces of Duccio's back predella of the Maestà: - **National Gallery, London** \u2013 The Healing of the Man born Blind - **Museo dell'Opera del Duomo, Siena** \u2013 The Temptation on the Temple",
    ),
    "The frame now holds six pieces of Duccio's back predella of the Maestà: National Gallery, London \u2013 The Healing of the Man born Blind; Museo dell'Opera del Duomo, Siena \u2013 The Temptation on the Temple",
  );
  assert.equal(
    plain("## Found\n\n- *Saint Paul*, Pisa\n- *Saint Andrew*, Los Angeles"),
    "Found: Saint Paul, Pisa; Saint Andrew, Los Angeles",
  );
  assert.equal(plain("Painted 1490 - 1495, about 63.5 cm wide."), "Painted 1490 - 1495, about 63.5 cm wide.");
  assert.equal(plain("It dates from 1426. The Virgin is in London."), "It dates from 1426. The Virgin is in London.");
  assert.equal(plain("Two pieces:\n1. Saint Paul\n2. Saint Andrew"), "Two pieces: Saint Paul; Saint Andrew");
  assert.equal(plain(""), "");
});

test("a preview that was cut short ends with its last full sentence", () => {
  assert.equal(
    fullSentences("Siena holds two. St. Paul is in Pisa. Still missing: the Transfigurati"),
    "Siena holds two. St. Paul is in Pisa.",
  );
  assert.equal(fullSentences("The other half is at the **J. Paul Getty Museum**."), "The other half is at the **J. Paul Getty Museum**.");
  assert.equal(fullSentences("The upper half hangs in Los Ange"), "The upper half hangs in Los\u2026");
  assert.equal(fullSentences("Madrid holds one (Thyssen-Bornemisza)...."), "Madrid holds one (Thyssen-Bornemisza).");
  assert.equal(fullSentences("Siena holds two. Still missing: the Transfigurati\u2026"), "Siena holds two.");
  assert.equal(fullSentences(""), "");
});
