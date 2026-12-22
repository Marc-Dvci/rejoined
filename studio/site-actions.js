// Connects the actions the frame's agents may call to the page. Each one is a method of the page, so
// the agents and the page's own buttons follow the same rules.

import { studioActions } from "./core/actions.mjs";
import { studio } from "./studio.js";

const DOES = {
  get_frame: () => studio.frame.snapshot(),
  open_work: (args) => studio.openWork(args),
  start_frame: (args) => studio.startFrame(args),
  place_pieces: (args) => studio.placePieces(args),
  clear_frame: () => studio.frame.clear(),
  get_loan_file: () => studio.loanFile(),
  write_letters: (args) => studio.writeLetters(args),
};

export async function registerActions(actions) {
  await studio.ready;
  for (const action of studioActions([...studio.desks.keys()])) actions.register({ ...action, execute: DOES[action.name] });
}
