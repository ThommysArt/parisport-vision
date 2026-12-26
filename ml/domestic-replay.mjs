// Run from the repository root with Football-Data CSVs in data/raw/<season>.
// No snapshot results or prices enter these forecasts. The client modules
// import pack files, but no generated tree, venue or timing data is used.
import { readFileSync } from "node:fs";
import {
  csvRows,
  fit,
  epoch,
  DAY,
  windowStart,
} from "../packages/model/fit.ts";
import { attach } from "../packages/model/specialists.ts";
import { adjusted } from "../packages/model/context.ts";
import { confidenceReport } from "../packages/model/confidence.ts";
import { markets } from "../packages/model/index.ts";

const dev = process.argv.includes("--development");
const from = epoch(dev ? "2020-08-01" : "2024-08-01");
const end = epoch(dev ? "2024-08-01" : "2026-12-22");
const codes = [
  "E0",
  "SP1",
  "D1",
  "I1",
  "F1",
  "P1",
  "N1",
  "B1",
  "T1",
  "SC0",
  "E1",
];
const iso = (day) => new Date(day * DAY).toISOString();
const records = [];

function score(m, x, y) {
  const truth = x > y ? 0 : x === y ? 1 : 2;
  return {
    accuracy: Number(m.result.indexOf(Math.max(...m.result)) === truth),
    logLoss: -Math.log(Math.max(1e-12, m.result[truth])),
    resultBrier: m.result.reduce(
      (s, p, i) => s + (p - Number(i === truth)) ** 2,
      0,
    ),
    over25Brier: (m.goals[2] - Number(x + y > 2)) ** 2,
    bothBrier: (m.both - Number(x > 0 && y > 0)) ** 2,
    drawBrier: (m.result[1] - Number(x === y)) ** 2,
  };
}

for (const code of codes) {
  const rows = [];
  for (let season = 1516; season <= (dev ? 2324 : 2627); season += 101) {
    const text = readFileSync(
      "data/raw/" + season + "/" + code + ".csv",
      "utf8",
    );
    rows.push(
      ...csvRows(text, code).filter(
        (r) => r[0] >= windowStart(from) && r[0] < end,
      ),
    );
  }
  rows.sort((a, b) => a[0] - b[0]);
  const seen = new Set(rows.map((r) => JSON.stringify(r.slice(0, 3))));
  if (seen.size !== rows.length) throw Error("Duplicate results for " + code);
  for (let start = from; start < end;) {
    const date = new Date(start * DAY);
    const stop = Math.min(end, date.setUTCMonth(date.getUTCMonth() + 1) / DAY);
    const test = rows.filter((r) => r[0] >= start && r[0] < stop);
    if (test.length) {
      const history = rows.filter((r) => r[0] < start);
      const model = fit(history, start, code);
      attach(model, history, start);
      const covered = new Set(Object.keys(model.teams));
      const context = {
        games: [],
        squads: {},
        profiles: {},
        newsDate: iso(start),
      };
      for (const [d, home, away, x, y] of test) {
        // Use the same league-average cold start as ml/evaluate.mjs.
        const known = covered.has(home) && covered.has(away);
        model.teams[home] ??= [0, 0];
        model.teams[away] ??= [0, 0];
        const f = adjusted(
          model,
          { home, away, league: code, at: iso(d) },
          context,
          {},
          [],
          start * DAY,
          { cutoff: Infinity },
        );
        // Freeze the previous 72/28 geometric blend with the same context.
        const [u, v] = [f.base.home, f.base.away].map((rate, i) => {
          const mean = f.expert
            ? Math.exp(
                0.72 * Math.log(rate) + 0.28 * Math.log(f.expert.rates[i]),
              )
            : rate;
          return mean * Math.exp(f.sides[i].attack + f.sides[1 - i].defence);
        });
        records.push({
          code,
          known,
          probabilities: f.m.result,
          outcome: x > y ? 0 : x === y ? 1 : 2,
          week: Math.floor((d + 3) / 7),
          previous: score(markets(u, v), x, y),
          updated: score(f.m, x, y),
        });
      }
    }
    start = stop;
  }
  console.error(code, records.length);
}

// Cluster paired metric differences by whole Monday–Sunday weeks. The
// interval is descriptive and assumes independence between calendar weeks.
function report(sample) {
  const n = sample.length;
  const metrics = {};
  for (const key of Object.keys(sample[0].previous)) {
    const average = (which) =>
      sample.reduce((s, r) => s + r[which][key], 0) / n;
    const previous = average("previous"),
      updated = average("updated");
    const delta = updated - previous;
    const weeks = new Map();
    for (const r of sample) {
      weeks.set(
        r.week,
        (weeks.get(r.week) ?? 0) + r.updated[key] - r.previous[key] - delta,
      );
    }
    const ss = Array.from(weeks.values()).reduce((s, x) => s + x * x, 0);
    const width = (1.96 * Math.sqrt((weeks.size / (weeks.size - 1)) * ss)) / n;
    metrics[key] = {
      previous,
      updated,
      delta,
      interval95: [delta - width, delta + width],
    };
  }
  return { n, metrics };
}
console.log(
  JSON.stringify(
    {
      from: iso(from),
      endExclusive: iso(end),
      confidence: confidenceReport(records),
      all: report(records),
      known: report(records.filter((r) => r.known)),
      leagues: Object.fromEntries(
        codes.map((code) => [
          code,
          report(records.filter((r) => r.code === code)),
        ]),
      ),
    },
    null,
    2,
  ),
);
