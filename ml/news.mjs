import { news, newsSlugs } from "../packages/model/news.ts";
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const reports = new Map(),
  hashes = {};
mkdirSync("data/raw/press", { recursive: true });
for (const slug of Object.values(newsSlugs)) {
  const url =
    "https://site.api.espn.com/apis/site/v2/sports/soccer/" +
    slug +
    "/news?limit=50";
  try {
    const body = execFileSync("curl", [
      "-fsSL",
      "--compressed",
      "--max-time",
      "20",
      url,
    ]);
    for (const entry of news(JSON.parse(body), Date.now()))
      reports.set(entry.id, entry);
    writeFileSync("data/raw/press/" + slug + ".json", body);
    hashes[url] = createHash("sha256").update(body).digest("hex");
  } catch {
    console.warn("News unavailable", slug);
  }
}
if (!Object.keys(hashes).length) throw Error("No news sources available");
console.log(reports.size, "team-tagged reports");
writeFileSync(
  "packages/model/press.json",
  JSON.stringify([...reports.values()], null, 2) + "\n",
);
writeFileSync("ml/news-sources.json", JSON.stringify(hashes, null, 2) + "\n");
