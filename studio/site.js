// Connects the frame to its agents.

import { Assistant } from "./assistant.js";
import { studio } from "./studio.js";

await studio.ready;
const partners = new Map(
  [...studio.desks.values()].map((desk) => [new URL(desk.url).host, { name: `the ${desk.city} desk`, museum: desk.museum, id: desk.id }]),
);

const assistant = new Assistant({
  greeting:
    "Name a painting or a museum label. I read what its record says about other pieces, ask the museums that hold them, and put them in the frame. A second agent writes the loan letters.",
  keyless:
    "Works without a key for the paintings on this page. Add your own AI key below to ask about any painting, and to have letters written in each museum's language.",
  partners,
  dialogs: {
    clear_frame: {
      title: "Empty the frame?",
      sentence: "The pieces found so far and the letters go away. This cannot be undone.",
      confirm: "Empty the frame",
      decline: "Keep the pieces",
    },
  },
  onPartner: (host, state) => studio.markDesk(partners.get(host).id, state),
  onTurn: (running, asked, answer) => studio.turn(running, answer),
  // Letters need the frame and the exhibition, and nothing of what was said before.
  before: (asked) => (/\b(letters?|loan file)\b/i.test(asked) ? [] : null),
});
studio.assistant = assistant;
await assistant.start();
if (studio.settingsWanted) studio.openDrawer(true);
document.documentElement.dataset.ready = "true";
