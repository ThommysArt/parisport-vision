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

const weekly = process.argv.includes("--weekly");
const calibrate = process.argv.includes("--calibrate");
const dev = calibrate || process.argv.includes("--development");
const from = epoch(
  calibrate ? "2018-08-01" : dev ? "2020-08-01" : "2024-08-01",
);
const end = epoch(calibrate ? "2023-08-01" : dev ? "2024-08-01" : "2026-12-22");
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
    const stop = Math.min(
      end,
      weekly ? start + 7 : date.setUTCMonth(date.getUTCMonth() + 1) / DAY,
    );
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
      for (const [d, home, away, x, y, ph, pa, ht, at] of test) {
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
        if (calibrate) {
          const dynamic = f.expert?.league.dynamic;
          const h = dynamic?.teams.get(home),
            a = dynamic?.teams.get(away);
          if (!known || !h || !a) continue;
          // The final pace is independent of the balance head. Preserve
          // context offsets but exclude its current coefficient estimates.
          const [i, j] = f.sides.map(
            (s, i) => s.attack + f.sides[1 - i].defence,
          );
          records.push([
            x,
            y,
            Math.log(f.m.home * f.m.away) / 2,
            (i - j) / 2,
            dynamic.dependence,
            1,
            Math.log(f.base.home / f.base.away) / 2,
            ...h.signals.map((v, k) => v - a.signals[k]),
          ]);
          continue;
        }
        // Freeze the previous 72/28 geometric blend with the same context.
        const [u, v] = [f.base.home, f.base.away].map((rate, i) => {
          const mean = f.expert
            ? Math.exp(
                0.72 * Math.log(rate) + 0.28 * Math.log(f.expert.rates[i]),
              )
            : rate;
          return mean * Math.exp(f.sides[i].attack + f.sides[1 - i].defence);
        });
        // These diagnostics use the eventual score and match stats only
        // after prediction. None of those inputs are passed to adjusted().
        const probabilities = f.m.result;
        const pick = probabilities.indexOf(Math.max(...probabilities));
        const direction = 1 - pick;
        const prior = markets(u, v);
        records.push({
          d,
          home,
          away,
          x,
          y,
          pick,
          changed: pick !== prior.result.indexOf(Math.max(...prior.result)),
          eventualGap: Math.abs(x - y),
          aheadAtHalf: ht >= 0 && at >= 0 && direction * (ht - at) > 0,
          morePressure: ph >= 0 && pa >= 0 && direction * (ph - pa) > 0,
          variance: (x - y - (f.m.home - f.m.away)) ** 2,
          expectedVariance: f.m.home + f.m.away,
          code,
          known,
          probabilities,
          outcome: x > y ? 0 : x === y ? 1 : 2,
          week: Math.floor((d + 3) / 7),
          previous: score(prior, x, y),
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
function errors(sample) {
  if (!sample.length) return { games: 0 };
  const misses = sample.filter((r) => r.pick !== r.outcome);
  const mean = (key) => sample.reduce((n, r) => n + r[key], 0) / sample.length;
  return {
    games: sample.length,
    misses: misses.length,
    drawsMissed: misses.filter((r) => r.outcome === 1).length,
    drawRate: sample.filter((r) => r.outcome === 1).length / sample.length,
    drawsPicked: sample.filter((r) => r.pick === 1).length,
    oneGoalMisses: misses.filter((r) => r.eventualGap === 1).length,
    aheadAtHalfButMissed: misses.filter((r) => r.aheadAtHalf).length,
    morePressureButMissed: misses.filter((r) => r.morePressure).length,
    meanSquaredMarginError: mean("variance"),
    independentPoissonVariance: mean("expectedVariance"),
    accuracy: meanAccuracy(sample, "updated"),
    baselineAccuracy: meanAccuracy(sample, "previous"),
  };
}
function meanAccuracy(sample, key) {
  return sample.reduce((n, r) => n + r[key].accuracy, 0) / sample.length;
}
if (calibrate || process.argv.includes("--predictions")) {
  console.log(JSON.stringify(records));
} else
  console.log(
    JSON.stringify(
      {
        from: iso(from),
        cadence: weekly ? "seven days" : "monthly",
        errors: {
          all: errors(records),
          drawAtLeast28: errors(
            records.filter((r) => r.probabilities[1] >= 0.28),
          ),
          drawAtLeast30: errors(
            records.filter((r) => r.probabilities[1] >= 0.3),
          ),
          below40: errors(
            records.filter((r) => Math.max(...r.probabilities) < 0.4),
          ),
          atLeast60: errors(
            records.filter((r) => Math.max(...r.probabilities) >= 0.6),
          ),
          changed: errors(records.filter((r) => r.changed)),
        },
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
