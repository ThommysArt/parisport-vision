// Feed a JSON array of 2016+ national results in Row format via stdin.
// This replay uses no prices, scouting observations or production trees.
import { readFileSync } from "node:fs";
import { adjusted } from "../packages/model/context.ts";
import { attach } from "../packages/model/specialists.ts";
import { fit, DAY, epoch } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";
import {
  nationalForecast,
  nationalMargin,
  nationalFormat,
} from "../packages/model/national.ts";

import { confidenceReport } from "../packages/model/confidence.ts";

function deviation(team) {
  const values = team.recent.map(([, x, y]) => x - y);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(
    values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length,
  );
}
function pick(m) {
  return m.result.indexOf(Math.max(...m.result));
}
// An optional tournament label follows the ten standard national fields.
// Strip that extra field before invoking the shared fitting code.
const tournaments = new Map();
const rows = JSON.parse(readFileSync(0, "utf8"))
  .map((r) => {
    if (typeof r[10] !== "string") return r;
    const row = r.slice(0, 10);
    tournaments.set(row, r[10]);
    return row;
  })
  .sort((a, b) => a[0] - b[0]);
const dev = process.argv.includes("--development");
const end = epoch(dev ? "2024-01-01" : "2026-12-01");
const comparisons = [];
const skipped = [];
for (let start = epoch(dev ? "2020-01-01" : "2024-01-01"); start < end;) {
  const date = new Date(start * DAY),
    stop = date.setUTCMonth(date.getUTCMonth() + 1) / DAY;
  const history = rows.filter((r) => r[0] < start);
  const model = fit(history, start, "INT");
  attach(model, history, start);
  for (const row of rows.filter((r) => r[0] >= start && r[0] < stop)) {
    const [d, home, away, x, y, , , , , neutral] = row;
    const tournament = tournaments.get(row);
    if (!model.teams[home] || !model.teams[away]) {
      skipped.push({
        day: d,
        ...(process.argv.includes("--events") ? { code:"INT", home, away, score: [x,y] } : {}),
        p: null,
        y: 1 - Math.sign(x - y),
        group: "No prior rating",
      });
      continue;
    }
    const f = adjusted(
      model,
      {
        home,
        away,
        neutral,
        league: "INT",
        tournament,
        at: new Date(d * DAY).toISOString(),
      },
      {
        games: [],
        squads: {},
        profiles: {},
        newsDate: new Date(start * DAY).toISOString(),
      },
      {},
      [],
      start * DAY,
    );
    const delta = f.sides.map((s, i) => s.attack + f.sides[1 - i].defence);
    const u = f.base.home,
      v = f.base.away;
    const previous = markets(u * Math.exp(delta[0]), v * Math.exp(delta[1]));
    const calibrated = nationalForecast(u, v, delta);
    const next = f.m;
    const margin = nationalMargin(
      { home, away, neutral },
      f.expert?.league.national,
    );
    if (margin === undefined) throw Error("No national opponent rating");
    const teams = f.expert.teams;
    const volatile = teams.every((t) => t.recent.length >= 5)
      ? teams.some((t) => deviation(t) >= 2)
      : null;
    comparisons.push({
      home,
      away,
      format: nationalFormat(tournament),
      previous,
      calibrated,
      // Rejected challenger, kept for reproducible comparison.
      drawBoost: markets(
        next.home,
        next.away,
        0.12 +
          0.23 * Math.exp(-0.5 * (Math.log(next.home / next.away) / 0.08) ** 2),
      ),
      next,
      day: d,
      year: new Date(d * DAY).getUTCFullYear(),
      neutral: !!neutral,
      volatile,
      split: (u - v) * margin < 0,
      balanced: Math.abs(0.25 * Math.log(u / v) + 0.25 * margin) < 0.05,
      outcome: x > y ? 0 : x === y ? 1 : 2,
      x,
      y,
    });
  }
  start = stop;
}
if (process.argv.includes("--predictions")) {
  const labels = {
    friendly: "Friendly",
    qualifier: "Qualifier",
    other: "Other international",
  };
  console.log(
    JSON.stringify(
      comparisons
        .map((r) => ({
          day: r.day,
          home: r.home,
          away: r.away,
          neutral: r.neutral,
          p: r.next.result,
          ...(process.argv.includes("--events") ? { code:"INT", score: [r.x, r.y], totals: { home: r.next.home, away: r.next.away, goals: r.next.goals, both: r.next.both } } : {}),
          y: r.outcome,
          group: labels[r.format],
        }))
        .concat(process.argv.includes("--all") ? skipped : []),
    ),
  );
} else {
  console.log("Missing prior rating", skipped.length);
  for (const key of ["previous", "calibrated", "drawBoost", "next"]) {
    const avg = (fn) =>
      comparisons.reduce((s, row) => s + fn(row[key], row), 0) /
      comparisons.length;
    console.dir(
      {
        key,
        correct: comparisons.filter((r) => pick(r[key]) === r.outcome).length,
        drawPicks: comparisons.filter((r) => pick(r[key]) === 1).length,
        fixed: comparisons.filter(
          (r) => pick(r.calibrated) !== r.outcome && pick(r[key]) === r.outcome,
        ).length,
        lost: comparisons.filter(
          (r) => pick(r.calibrated) === r.outcome && pick(r[key]) !== r.outcome,
        ).length,
        drawsCorrect: comparisons.filter(
          (r) => pick(r[key]) === 1 && r.outcome === 1,
        ).length,
        logLoss: avg((m, r) => -Math.log(Math.max(1e-12, m.result[r.outcome]))),
        brier: avg((m, r) =>
          m.result.reduce(
            (s, p, i) => s + (p - Number(i === r.outcome)) ** 2,
            0,
          ),
        ),
        over25: avg((m, r) => (m.goals[2] - Number(r.x + r.y > 2)) ** 2),
        both: avg((m, r) => (m.both - Number(r.x * r.y > 0)) ** 2),
        confidence: confidenceReport(
          comparisons.map((r) => ({
            probabilities: r[key].result,
            outcome: r.outcome,
          })),
        ),
      },
      { depth: null },
    );
  }

  // Compare identical matches. Stratify by pre-match information. Group
  // prediction changes by month so shared team form doesn't count as fully
  // independent evidence within a tournament window.
  function summarize(label, include) {
    const sample = comparisons.filter(include);
    const count = (fn) => sample.filter(fn).length;
    return {
      label,
      n: sample.length,
      previous: count((r) => pick(r.previous) === r.outcome),
      calibrated: count((r) => pick(r.calibrated) === r.outcome),
      next: count((r) => pick(r.next) === r.outcome),
      draws: count((r) => r.outcome === 1),
      expectedDraws: +sample
        .reduce((s, r) => s + r.next.result[1], 0)
        .toFixed(1),
      withDrawBoost: +sample
        .reduce((s, r) => s + r.drawBoost.result[1], 0)
        .toFixed(1),
      expectedCorrect: +sample
        .reduce((s, r) => s + Math.max(...r.next.result), 0)
        .toFixed(1),
    };
  }
  console.table([
    summarize("All", () => true),
    ...[...new Set(comparisons.map((r) => r.year))].map((y) =>
      summarize(y, (r) => r.year === y),
    ),
    summarize("Friendly", (r) => r.format === "friendly"),
    summarize("Qualifier", (r) => r.format === "qualifier"),
    summarize("Neutral", (r) => r.neutral),
    summarize("Home venue", (r) => !r.neutral),
    summarize("Opposing ratings", (r) => r.split),
    summarize("Near level", (r) => r.balanced),
    summarize("High recent spread", (r) => r.volatile === true),
    summarize("Low recent spread", (r) => r.volatile === false),
    summarize("Limited history", (r) => r.volatile === null),
    summarize("Below 50%", (r) => Math.max(...r.next.result) < 0.5),
    summarize(
      "50% to below 70%",
      (r) =>
        Math.max(...r.next.result) >= 0.5 && Math.max(...r.next.result) < 0.7,
    ),
    summarize("70% or higher", (r) => Math.max(...r.next.result) >= 0.7),
  ]);
  const surprises = comparisons.filter(
    (r) => r.next.result[r.outcome] < 0.1,
  ).length;
  const expected = comparisons.reduce(
    (s, r) =>
      s + r.next.result.filter((p) => p < 0.1).reduce((a, b) => a + b, 0),
    0,
  );
  console.log({ surprises, expected });
  const misses = comparisons.filter((r) => pick(r.next) !== r.outcome);
  console.log({
    misses: misses.length,
    draws: misses.filter((r) => r.outcome === 1).length,
    calledDraw: misses.filter((r) => pick(r.next) === 1).length,
    oppositeWinner: misses.filter((r) => r.outcome !== 1 && pick(r.next) !== 1)
      .length,
    byOneGoal: misses.filter((r) => Math.abs(r.x - r.y) === 1).length,
  });
  for (const key of ["previous", "calibrated"]) {
    for (const [metric, fn] of Object.entries({
      accuracy: (m, r) => Number(pick(m) === r.outcome),
      logLoss: (m, r) => -Math.log(Math.max(1e-12, m.result[r.outcome])),
    })) {
      const diff = (r) => fn(r.next, r) - fn(r[key], r);
      const avg =
        comparisons.reduce((s, r) => s + diff(r), 0) / comparisons.length;
      const sums = new Map();
      for (const r of comparisons) {
        const month = new Date(r.day * DAY).toISOString().slice(0, 7);
        sums.set(month, (sums.get(month) ?? 0) + diff(r) - avg);
      }
      const se =
        Math.sqrt(
          ([...sums.values()].reduce((s, v) => s + v * v, 0) * sums.size) /
            (sums.size - 1),
        ) / comparisons.length;
      console.log({
        key,
        metric,
        avg,
        months: sums.size,
        interval95: [avg - 1.96 * se, avg + 1.96 * se],
      });
    }
  }
}
