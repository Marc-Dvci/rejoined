// What this desk shares with every other site: one read that searches its records. It returns only
// what the public page shows.

import { FIND } from "../records.js";

export function registerActions(actions) {
  actions.register({ ...FIND, availability: "bridge", callerOrigins: ["*"] });
}
