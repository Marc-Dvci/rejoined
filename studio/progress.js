// The runtime names its tools in the line that shows progress. A visitor reads what happens instead.

/** @type {[RegExp, string][]} */
const LINES = [
  [/^Website Find Pieces\b/, "Searching the museum's records\u2026"],
  [/^Website (Get Frame|Open Work|Start Frame)\b/, "Reading the record of the piece\u2026"],
  [/^Website Place Pieces\b/, "Checking each piece before it goes in\u2026"],
  [/^Website Get Loan File\b/, "Reading the loan file\u2026"],
  [/^Website Write Letters\b/, "Checking the letters\u2026"],
  [/^Website\b/, "Working on the page\u2026"],
  [/^Registrar\b/, "The desk is searching its records\u2026"],
  [/^Restorer\b/, "The restorer is reading what came back\u2026"],
  [/^Letter Writer\b/, "Writing the letters\u2026"],
];

/**
 * @param {string} line what the runtime says
 * @returns {string} the same moment in plain words
 */
export function progress(line) {
  const who = line.replace(/^(Running|Asking) /, "");
  for (const [form, words] of LINES) if (form.test(who)) return words;
  return line
    .replace(/^.+ finished; .*$/, "Reading the answers\u2026")
    .replace(/^(.+) could not complete; .*$/, "$1 did not answer. Going on with the others\u2026");
}

/**
 * Keep the runtime's progress line in plain words, in the conversation given.
 *
 * @param {Element | null} log
 */
export function keepPlain(log) {
  if (!log) return;
  const read = () => {
    for (const line of log.querySelectorAll(".ns-turn-status-text")) {
      const words = progress(line.textContent ?? "");
      if (words !== line.textContent) line.textContent = words;
    }
  };
  new MutationObserver(read).observe(log, { childList: true, subtree: true, characterData: true });
}
