// Score winner forecasts only. Refit the team scoring ridge at the start
// of each season and keep the same pregame schedule for both systems.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  features,
  matchStrength,
  scheduleMargin,
  ratingDays,
} from "../packages/model/nbaFeatures.ts";
const cache = process.env.COURT_CACHE || ".court-cache";
const source = JSON.parse(
  readFileSync(join(cache, "nba-history.json"), "utf8"),
);
const read = (
  [id, points, ast, reb, three, attempts, made, shots, ft],
  other,
) => ({
  id,
  points,
  winner: points > other[1],
  box: { ast, reb, three, attempts, made, shots, ft },
});
const games = Object.entries(source)
  .map(([id, [at, a, b]]) => ({
    id,
    state: "final",
    at,
    time: Date.parse(at) / 86400000,
    sides: [read(a, b), read(b, a)],
  }))
  .sort((a, b) => a.time - b.time);

// Sufficient statistics for the same standardized 0.25 ridge penalty as
// train-nba.mjs. The intercept and season drift cancel for score differences.
const p = 23; // site plus 11 recent box-score features per team
const gram = Array.from({ length: p }, () => Array(p).fill(0));
const xSum = Array(p).fill(0),
  xy = Array(p).fill(0);
let n = 0,
  ySum = 0;
function add(x, y) {
  n++;
  ySum += y;
  x.forEach((v, i) => {
    xSum[i] += v;
    xy[i] += v * y;
    x.forEach((u, j) => (gram[i][j] += v * u));
  });
}
function fit() {
  const w = xSum.map(() => 0);
  const c = gram.map((row, i) =>
    row.map((v, j) => v - (xSum[i] * xSum[j]) / n),
  );
  for (let epoch = 0; epoch < 80; epoch++)
    for (let i = 0; i < p; i++) {
      const target = xy[i] - (xSum[i] * ySum) / n;
      const others = c[i].reduce((s, v, j) => s + (i === j ? 0 : w[j] * v), 0);
      w[i] = c[i][i] > 0 ? (target - others) / (1.25 * c[i][i]) : 0;
    }
  return w;
}
const results = [];
let first = 0,
  year,
  w;
for (let i = 0; i < games.length; i++) {
  const g = games[i];
  const season = +g.at.slice(0, 4) - Number(g.at.slice(5, 7) < "10");
  if (season !== year) {
    year = season;
    w = n >= 300 ? fit() : undefined;
  }
  while (games[first].time < g.time - ratingDays) first++;
  const rows = [[], []],
    schedule = [];
  for (let j = i - 1; j >= first; j--) {
    const game = games[j],
      age = g.time - game.time;
    if (age <= 0) continue;
    schedule.push({ game, age });
    if (age > 100) continue;
    g.sides.forEach((s, k) => {
      if (rows[k].length >= 15) return;
      const side = game.sides.findIndex((t) => t.id === s.id);
      if (side >= 0)
        rows[k].push({
          side: game.sides[side],
          opp: game.sides[1 - side],
          game,
        });
    });
  }
  if (rows.some((r) => r.length < 4)) continue;
  const x = rows.map((r, k) => features(g, rows, k));
  if (w && rows.every((r) => g.time - r[0].game.time <= 35)) {
    const ridge = w.reduce((s, v, j) => s + v * (x[0][j] - x[1][j]), 0);
    const old = scheduleMargin(g, schedule);
    const model = matchStrength(g, schedule, ridge);
    const margin = g.sides[0].points - g.sides[1].points;
    results.push({
      year,
      margin,
      disagree: model.disagreement,
      ensemble: model.ensemble,
      previous: ridge + old.weight * (old.margin - ridge),
      schedule: old.margin,
      combined: model.margin - model.correction,
      updated: model.margin,
      scale: model.scale,
    });
  }
  x.forEach((v, k) => add(v, g.sides[k].points));
}
function report(group) {
  const n = group.length;
  if (!n) throw Error("Missing NBA seasons");
  const stats = {
    n,
    ensemble: group.filter((g) => g.ensemble).length,
    corrected: group.filter(
      (g) => g.previous * g.margin <= 0 && g.combined * g.margin > 0,
    ).length,
    regressed: group.filter(
      (g) => g.previous * g.margin > 0 && g.combined * g.margin <= 0,
    ).length,
  };
  stats.updatedCorrected = group.filter(
    (g) => g.combined * g.margin <= 0 && g.updated * g.margin > 0,
  ).length;
  stats.updatedRegressed = group.filter(
    (g) => g.combined * g.margin > 0 && g.updated * g.margin <= 0,
  ).length;
  for (const key of ["previous", "schedule", "combined", "updated"]) {
    let correct = 0,
      brier = 0,
      loss = 0,
      squared = 0,
      confident = 0,
      hits = 0;
    for (const g of group) {
      const p =
        1 /
        (1 +
          Math.exp(
            -g[key] / (key === "combined" || key === "updated" ? g.scale : 8.4),
          ));
      const hit = g[key] * g.margin > 0;
      correct += Number(hit);
      brier += (p - Number(g.margin > 0)) ** 2;
      loss -= Math.log(g.margin > 0 ? p : 1 - p);
      squared += (g.margin - g[key]) ** 2;
      if (Math.max(p, 1 - p) >= 0.95) {
        confident++;
        hits += Number(hit);
      }
    }
    stats[key] = {
      correct,
      accuracy: correct / n,
      brier: brier / n,
      logLoss: loss / n,
      rmse: Math.sqrt(squared / n),
      hits,
      confident,
    };
  }
  return stats;
}
const later = results.filter((g) => g.year >= 2023 && g.year < 2026);
console.log(
  JSON.stringify(
    {
      development: report(
        results.filter((g) => g.year >= 2016 && g.year < 2021),
      ),
      validation: report(
        results.filter((g) => g.year >= 2021 && g.year < 2023),
      ),
      later: report(later),
      disagreement: report(later.filter((g) => g.disagree)),
      agreement: report(later.filter((g) => !g.disagree)),
      close: report(later.filter((g) => Math.abs(g.margin) <= 3)),
      bySeason: Object.fromEntries(
        [2023, 2024, 2025].map((year) => [
          year,
          report(later.filter((g) => g.year === year)),
        ]),
      ),
    },
    null,
    2,
  ),
);
