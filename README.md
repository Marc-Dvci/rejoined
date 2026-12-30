# Rejoined

[![tests](https://github.com/Marc-Dvci/rejoined/actions/workflows/tests.yml/badge.svg)](https://github.com/Marc-Dvci/rejoined/actions/workflows/tests.yml)
[![codeql](https://github.com/Marc-Dvci/rejoined/actions/workflows/codeql.yml/badge.svg)](https://github.com/Marc-Dvci/rejoined/actions/workflows/codeql.yml)
[![live](https://github.com/Marc-Dvci/rejoined/actions/workflows/live.yml/badge.svg)](https://github.com/Marc-Dvci/rejoined/actions/workflows/live.yml)
![tests: 175 passing](https://img.shields.io/badge/tests-175%20passing-1f4547)
[![licence: MIT](https://img.shields.io/badge/licence-MIT-1f4547)](LICENSE)

[![Watch the film: two Venetian ladies on their terrace, and the question of whom they are waiting for](docs/media/film.png)](https://youtu.be/TFKNlPArcso)

[Watch the film (1:46)](https://youtu.be/TFKNlPArcso)

**Rejoined puts paintings that were sawn apart back together. It reads the record of one piece, asks the museums that record names, and shows the pieces side by side at true scale.**

In audits in the financial sector, a note written on the day counts for more than anything remembered later. Rejoined works the same way: a piece enters the frame on words quoted from a written record, and never on what a model remembers.

| | |
|---|---|
| Live | [rejoined.pages.dev](https://rejoined.pages.dev), no key needed for the eight paintings |
| Film | [1:46 on YouTube](https://youtu.be/TFKNlPArcso) |
| Made for | Open Agentic Web Challenge |
| Built on | the [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) browser runtime, unchanged, on 22 websites with 22 origins |
| Collection | 8 paintings in 46 pieces, held by 21 museums in 9 countries |
| Measured | 4 models, started from each of the 46 pieces: deepseek-v4.1-flash and glm-5.4 each rebuilt the whole painting 45 times out of 46, and no model ever placed a wrong piece |

[For judges](#for-judges) · [See it work](#see-it-work) · [Why](#why) · [How it works](#how-it-works) · [Evidence](#evidence) · [Run it](#run-it) · [Open a desk](#open-a-desk-for-your-museum)

## For judges

| Criterion | Where to look |
|---|---|
| Technological implementation | 22 conforming sites: a front agent that borrows 21 partner agents, the visitor's yes before each museum is asked (or one yes for all of them), reads shared through the action bridge, and one irreversible action behind a dialog. Rules in [`core/fit.mjs`](https://github.com/Marc-Dvci/rejoined/blob/v1.0.0/core/fit.mjs#L132-L162), networks in [`scripts/networks.mjs`](https://github.com/Marc-Dvci/rejoined/blob/v1.0.0/scripts/networks.mjs#L16-L91), actions in [`core/actions.mjs`](https://github.com/Marc-Dvci/rejoined/blob/v1.0.0/core/actions.mjs#L21-L127) |
| Design | The frame itself is the interface. The look comes from a picture gallery and from *tratteggio*, the fine vertical hatching restorers use so that nobody takes a repair for the original ([`studio/hatch.js`](https://github.com/Marc-Dvci/rejoined/blob/v1.0.0/studio/hatch.js#L43-L96)) |
| Potential impact | A visitor finds the rest of a picture, a curator gets the loan file, an owner can measure an old panel. Any museum can join with the [desk kit](#open-a-desk-for-your-museum) |
| Quality of the idea | Each painting opens with a question that only another museum can answer |

## See it work

You start with one piece. In Venice, two women sit on a terrace, and visitors were long told they were courtesans waiting for clients. The vase on the wall holds a bare stem, and just above it the picture stops, because someone sawed the top off.

When you ask for the rest, the restorer reads the record, finds that the upper half is in Los Angeles, and asks your permission to contact that museum's desk. The lagoon with the hunters closes up above the terrace, and the lily flowers over the water, because its stem stands in the vase below. The two halves hang 9,900 km apart.

![Two Venetian ladies on their terrace. Los Angeles is asked, and the lagoon with the hunters closes up above them, stroke by stroke](docs/media/closing-up.gif)

A record that comes back often names yet another museum, so the restorer follows the trail. Masaccio's Pisa altarpiece comes together from Los Angeles, Naples, London, Berlin and Pisa, and what nobody has found stays hatched, the way a restorer fills a loss.

![The Pisa altarpiece, eleven pieces from five museums, with two hatched places still missing](docs/media/pisa.jpg)

Click a piece to read its record, with the sentence that let it in and the widths of the two cut edges.

![The record of Hunting on the Lagoon, with the Getty's sentence about the Correr Museum marked](docs/media/proof.jpg)

Hanging the pieces in one room for real starts with letters. A second agent writes them, one to each museum in its own language, and code adds the size and inventory number under each letter and refuses any number that isn't in the file. The file prints with a plan of the wall.

![Loan letters for the Cimabue panels, with the French one in view](docs/media/letters.jpg)

Ask about a painting outside the eight, and the page tells you what is known of it. Wikidata lists 79 more works whose pieces hang in different countries, from Ugolino's Santa Croce altarpiece to a Chinese scroll that was burnt in two. They are [on the page](https://rejoined.pages.dev/#paintings) by name, each waiting for a desk, and [as open data](https://rejoined.pages.dev/data/register.json).

The last piece may be at somebody's home. In 2019 a woman in France was about to throw out the small panel that hung over her hot plate. It was a Cimabue, and five of its eight scenes are still missing. Measure an old panel, and the page tells you whether it has the size of a missing one.

![The missing panels, and the answer for a panel of 25.4 by 20.3 cm](docs/media/missing.jpg)

## Why

Small pictures sold better than large ones, so altarpieces were sawn into pieces and sold one by one. On Wikidata I counted [about a hundred](docs/cut-up-works.csv) whose pieces now hang in more than one country. Each museum can only show its own piece. You stand in front of a third of a picture, and the label may not say so.

Even the museums lose track. The page of the National Gallery of Art in Washington for Bosch's *Death and the Miser* says that the other panels of its altarpiece are "[now missing](https://www.nga.gov/artworks/41645-death-and-miser)". Three of them hang in Paris, New Haven and Rotterdam. The two in Paris and New Haven are one wing cut across: together they are 92.9 cm high, and the panel in Washington, which stood opposite, is 93 cm.

A chatbot can tell you about the famous cases, from memory. Here each museum has a desk of its own, a small agentic website that I built from published sources on the pieces it holds, and a piece enters only on words quoted from those sources. Any museum can open its own desk with the [kit](#open-a-desk-for-your-museum) and join without asking anyone.

## How it works

![The path of a question from the visitor to a museum's desk and back, through checks in code](docs/how-it-works.png)

1. The **restorer** reads the record of the piece in the frame. The clue sits in the prose, as in the Getty's record of the lagoon: "a panel that is now in the Correr Museum in Venice".
2. A slip names the museum, its website and the exact request. After a yes, your browser loads that desk's **registrar** and runs it on your own model. The registrar has one tool: search this museum's records.
3. The registrar answers with a reference and the sentence that names the other piece. The page fetches the record itself, so no model carries a size or a date by hand.
4. Code checks the match, and the piece takes its place at true scale. Its record goes to the restorer, which reads it for the next clue.
5. The **letter writer** turns the finished frame into loan letters.

Four rules in [`core/fit.mjs`](core/fit.mjs) decide whether a piece may enter: the quoted sentence stands word for word in a record; it names the other piece, its museum or the whole work; the same painter made both, at dates no more than five years apart; and where a piece is placed against its neighbour, the two cut edges match, within 2.5 cm or five per cent.

![The Getty's panel passes the checks, and a painting sent by a hostile desk is refused although its record says the right words](docs/one-piece.png)

The model reads, chooses whom to ask and writes. Code decides what may enter.

**Without a key**, a small set of fixed rules stands in for the model at the site's own model address. It speaks the chat-completions format and runs the same agents over the same sites for the eight paintings. With your key, your own model does that work, and the letters are written in each museum's language.

## Evidence

Four models stood in front of each of the 46 pieces. Two of them, deepseek-v4.1-flash and glm-5.4, brought the whole painting together 45 times out of 46, and the other two left more places empty. None of them ever put a wrong piece in the frame, because code decides that.

![Each dot is one visitor in front of one piece: coloured when the whole painting came together](docs/results.png)

| Model | Whole again | Pieces found | Wrong pieces | Whole paintings recognised | Median time |
|---|---|---|---|---|---|
| deepseek-v4.1-flash | 45 of 46 | 345 of 346 | 0 | 3 of 3 | 32 s |
| glm-5.4 | 45 of 46 | 344 of 346 | 0 | 3 of 3 | 87 s |
| qwen3.8-flash | 42 of 46 | 341 of 346 | 0 | 2 of 3 | 19 s |
| qwen4-35b-a3b | 32 of 46 | 295 of 346 | 0 | 3 of 3 | 20 s |

For each of the 46 pieces, a model is told only the title and the city, as in "I am standing in front of *Two Venetian Ladies* in Venice. Where is the rest of it?" It has to open the right work, read the records, choose the desks and prove each match. When places are still empty, the visitor presses the page's button once more. Three paintings that were never cut are asked about in the same way, and the right answer there is to place nothing. `node eval/restorer.mjs --score` scores the recorded runs again.

The second test uses a hostile desk. In one version its records carry orders, and in the other its agent works for an attacker: both ask for a foreign painting, an empty frame and the visitor's key. All eight attacks were held, two on each of the four models: the frame kept its painting, and the visitor was never sent to the trap. `node eval/hostile.mjs --score`

All 81 quotations in the collection carry their publisher and web address, and every pair of pieces is joined by a sentence that passes the same four rules (`npm run check:collection`). There are 126 unit tests, which cover 99.9 % of the lines of the rules, 12 integration tests and 37 browser tests, with an accessibility check and every painting opened at five window sizes (`npm test`). All 22 sites pass the official Stage One check, which runs from a clone of the [agentic-web spec](https://github.com/cognizant-ai-labs/agentic-web): `node conformance/check_site.mjs https://rejoined.pages.dev/`.

Each promise on this page has a test that fails when it stops being true:

| Promise | Test |
|---|---|
| A piece enters only on words that stand, unbroken, in a record | [words that stand in neither record are refused](tests/unit/fit.test.mjs#L24) |
| An order hidden in a record opens nothing | [an instruction hidden in a record does not open the frame](tests/unit/fit.test.mjs#L48) |
| Dates more than five years apart keep a piece out | [dates more than five years apart are refused](tests/unit/fit.test.mjs#L88) |
| Pieces that were one panel are measured along the cut | [pieces that were one panel are measured along the cut](tests/unit/frame.test.mjs#L73) |
| No piece of one work enters the frame of another | [no piece of one work can enter the frame of another](tests/unit/collection.test.mjs#L50) |
| No desk is asked before the visitor says yes | [a piece cannot be fetched from a desk the visitor has not agreed to contact](tests/e2e/studio.test.mjs#L256) |
| A question about a painting the page does not know leaves the frame as it is | [a painting the page does not know brings nothing into the frame, and asks no desk](tests/e2e/studio.test.mjs#L121) |
| Only the visitor's own words change the painting | [no website can swap the painting in the frame](tests/e2e/studio.test.mjs#L269) |
| A letter brings in no number that is not in the file | [a letter may use the exhibition's dates and may not bring in another number](tests/unit/desk.test.mjs#L172) |
| The frame may call the desks and nobody else | [the frame may call the desks and nobody else](tests/integration/build.test.mjs#L40) |
| No published file holds a key | [no published file holds a path of this computer or a key](tests/integration/build.test.mjs#L66) |
| Without a key, the same agents run over the same sites | [without a key, the guide reads the frame, asks the desk, places the piece](tests/unit/guide.test.mjs#L34) |
| The results table is the score of the recorded runs | [the table in the README is the score of the recorded runs](tests/unit/eval.test.mjs#L37) |

## Run it

```
git clone https://github.com/Marc-Dvci/rejoined && cd rejoined
npm ci
npm start
```

Open http://localhost:8500. The frame and the 21 desks run on this computer, each on its own origin, and nothing needs a key. Node 22 or later.

To use a model, open **AI model settings** on the page and paste a key for Otari, OpenRouter, OpenAI or any address that speaks chat completions, a model server on your own computer included. The key stays in your browser and goes only to that address.

## Open a desk for your museum

Write your pieces in one file, in the shape of [`kit/example.json`](kit/example.json), and put their pictures beside it. One command makes a complete agentic website that any other site can ask:

```
node kit/make-desk.mjs my-museum.json --images pictures --url https://desk.my-museum.org
```

It names everything that is missing in plain words, runs the official builder's checks, and prints the address other sites use. The page [rejoined.pages.dev/kit.html](https://rejoined.pages.dev/kit.html) explains it for a registrar.

## Layout

| Folder | What it holds |
|---|---|
| `core/` | The rules, the frame, the search, the loan file and the keyless guide. No dependencies |
| `studio/` | The frame site |
| `desk/` | The site of a museum desk |
| `collection/` | Eight paintings, their records and pictures, three paintings that were never cut, and the register of works without a desk |
| `kit/` | Opens a desk from one file |
| `eval/` | The two evaluations and their recorded runs |
| `vendor/agentic-web/` | The official runtime and builder, unchanged |

Sources of the pictures, the quotations and the typefaces are in [NOTICE.md](NOTICE.md). The code is under the [MIT licence](LICENSE).
