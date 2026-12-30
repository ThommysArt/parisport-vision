// One non-overlapping replay per argument. Keep unforecast fixtures in the
// input with a missing p, so coverage is measured against every scheduled game.
import { readFileSync } from "node:fs";
import { coverageReport } from "../packages/model/coverage.ts";
const pools = process.argv.slice(2);
const percent = pools[0] === "--coverage" ? Number(pools.splice(0, 2)[1]) : 80;
if (!pools.length) throw Error("Supply one or more replay JSON files");
const results = [],
  all = [];
function score(rows) {
  const summary = coverageReport(rows, percent);
  const groups = Object.entries(Object.groupBy(rows, (r) => r.group)).map(
    ([group, matches]) => ({
      group,
      ...coverageReport(matches).all,
      total: matches.length,
    }),
  );
  const confident = coverageReport(
    rows.filter((r) => r.probabilities && Math.max(...r.probabilities) >= 0.95),
  ).all;
  return { ...summary, at95: { n: confident.n, hits: confident.hits }, groups };
}
for (const file of pools) {
  const games = JSON.parse(readFileSync(file, "utf-8"));
  const rows = games.map((g) => {
    // Domestic replays include both the old and new headline probabilities.
    if (g.combined) {
      if (!Array.isArray(g.combined)) throw Error("Invalid headline");
      const [h, d, a] = g.combined;
      const group = !g.known
        ? "Missing team rating"
        : d >= Math.max(h, a)
          ? "Draw first"
          : Math.max(h, a) < 0.45
            ? "Close contest"
            : Math.abs(g.surprises?.finishing ?? 0) > 0.5
              ? "Unusual recent finishing"
              : Math.max(h, a) >= 0.7
                ? "Strong favorite"
                : "Other favorite";
      return { probabilities: g.combined, outcome: g.outcome, group };
    }
    if (!("p" in g || "group" in g))
      throw Error("Expected an array of replay forecasts");
    return { probabilities: g.p, outcome: g.y, group: g.group ?? "Other" };
  });
  results.push({ file, ...score(rows) });
  all.push(...rows);
}
console.log(JSON.stringify({ percent, results, pooled: score(all) }, null, 2));
