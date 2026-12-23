// Check the collection: every place, picture, quotation and join.
//
//   node scripts/check-collection.mjs

import { loadCollection } from "./collection.mjs";

const { works, records, desks, register, problems } = await loadCollection();
for (const problem of problems) console.log(problem);
const cut = [...records.values()].filter((record) => record.work);
const holding = desks.filter((desk) => cut.some((record) => record.desk === desk.id));
const sentences = cut.reduce((sum, record) => sum + record.texts.length, 0);
console.log(
  `${problems.length ? `${problems.length} problems.` : "No problems."} ${works.length} works, ${cut.length} pieces in ${holding.length} museums, ${sentences} quotations, ${records.size - cut.length} whole paintings, ${register.length} works in the register.`,
);
if (problems.length) process.exitCode = 1;
