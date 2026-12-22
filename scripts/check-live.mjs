// Ask the published sites for their page, manifest, network, guide and records.
//
//   node scripts/check-live.mjs [local]

import { loadCollection, readJson } from "./collection.mjs";

const mode = process.argv[2] ?? "production";
const sites = (await readJson("sites.json"))[mode];
const { desks, records } = await loadCollection();
const holding = desks.filter((desk) => [...records.values()].some((record) => record.desk === desk.id));
const urls = [
  { url: sites.studio, records: [] },
  ...holding.map((desk, i) => ({
    url: sites.desk.replace("{site}", desk.id).replace("{port}", String((sites.firstPort ?? 0) + i)),
    records: [...records.values()].filter((record) => record.desk === desk.id).map((record) => record.ref.split(":")[1]),
  })),
];

/** @param {{url: string, records: string[]}} site */
async function check({ url, records: slugs }) {
  const page = await fetch(`${url}/`);
  if (!page.ok || !(await page.text()).includes("<title>")) throw new Error(`page ${page.status}`);
  const manifest = await (await fetch(`${url}/agent-manifest.json`)).json();
  const { name } = manifest.networks[0];
  const network = await fetch(`${url}/${name}.network.json`);
  if (!network.ok || network.headers.get("access-control-allow-origin") !== "*") throw new Error("network not readable by other sites");
  const guide = await fetch(`${url}/guide/v1/chat/completions`, {
    method: "POST",
    body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] }),
  });
  if (!guide.ok || !(await guide.json()).choices[0].message.content) throw new Error(`guide ${guide.status}`);
  for (const slug of slugs)
    for (const path of [`pieces/${slug}.json`, `img/${slug}.webp`]) {
      const reply = await fetch(`${url}/${path}`, { method: "HEAD" });
      if (!reply.ok || reply.headers.get("access-control-allow-origin") !== "*") throw new Error(`${path} ${reply.status}`);
    }
  return `${name}${slugs.length ? `, ${slugs.length} records` : ""}`;
}

const results = await Promise.allSettled(urls.map(check));
results.forEach((result, i) =>
  console.log(
    `${result.status === "fulfilled" ? "ok  " : "FAIL"} ${urls[i].url} ${result.status === "fulfilled" ? result.value : result.reason.message}`,
  ),
);
if (results.some((result) => result.status === "rejected")) process.exitCode = 1;
