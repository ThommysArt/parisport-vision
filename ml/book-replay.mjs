// Run from the repository root with the earlier source checkout as argv[2].
// Score only complete opening markets accepted by both implementations.
// These prices inform estimated lines and ranking, never team forecasts.
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { bookMarkets } from "../packages/model/book.ts";
import { readFileSync, readdirSync } from "node:fs";
if (!process.argv[2]) throw Error("Provide the original checkout path");
const { bookMarkets: baseline } = await import(
  pathToFileURL(resolve(process.argv[2], "packages/model/book.ts"))
);
let sums = {};
function record(k, prob, y) {
  const v = (sums[k] ??= { n: 0, loss: 0, brier: 0, accuracy: 0 });
  v.n++;
  v.loss -= Math.log(Math.max(1e-10, prob[y]));
  v.accuracy += +(prob.indexOf(Math.max(...prob)) === y);
  prob.forEach((p, i) => (v.brier += (p - +(i === y)) ** 2));
}
for (const season of ["2425", "2526", "2627"])
  for (const file of readdirSync("data/raw/" + season)) {
    if (!file.endsWith(".csv")) continue;
    const [header, ...lines] = readFileSync(
        "data/raw/" + season + "/" + file,
        "utf8",
      )
        .trim()
        .split(/\r?\n/),
      cols = header.split(",");
    for (const l of lines) {
      const data = l.split(","),
        get = (k) => data[cols.indexOf(k)];
      if (!get("FTR")) continue;
      const x = +get("FTHG"),
        y = +get("FTAG");
      const q = ["home", "draw", "away"].map((side, i) => ({
        market: "result",
        side,
        price: +get("B365" + "HDA"[i]),
      }));
      for (const side of ["over", "under"])
        q.push({
          market: "total",
          side,
          line: 2.5,
          price: +get(side === "over" ? "B365>2.5" : "B365<2.5"),
        });
      const line = +get("AHh");
      if ([1.5, 2.5].includes(Math.abs(line)))
        for (const side of ["home", "away"])
          q.push({
            market: "handicap",
            side,
            line: side === "home" ? line : -line,
            price: +get(side === "home" ? "B365AHH" : "B365AHA"),
          });
      const previous = baseline(q),
        updated = bookMarkets(q);
      if (!previous || !updated) continue;
      for (const [name, b] of Object.entries({ previous, updated })) {
        record(name, b.result, x > y ? 0 : x === y ? 1 : 2);
        for (const [market, p, out] of [
          ["both", b.both, x * y > 0],
          ["-1.5", b.margin[1], x - y > 1.5],
          ["o1.5", b.goals[1], x + y > 1.5],
          ["o3.5", b.goals[3], x + y > 3.5],
        ])
          record(name + " " + market, [p, 1 - p], out ? 0 : 1);
      }
    }
  }
for (const [market, v] of Object.entries(sums))
  console.log(market, {
    n: v.n,
    logLoss: v.loss / v.n,
    brier: v.brier / v.n,
    accuracy: v.accuracy / v.n,
  });
