// Isolate schedule strength from the ridge, roster and simulation. This reads
// the historical archive only. No holdout stats enter pregame ratings.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ratingDays, scheduleMargin } from "../packages/model/nbaFeatures.ts";

const cache = process.env.COURT_CACHE || ".court-cache";
const archive = JSON.parse(
  readFileSync(join(cache, "nba-history.json"), "utf8"),
);
const games = Object.values(archive)
  .map(([at, a, b]) => ({
    at,
    time: Date.parse(at) / 86400000,
    sides: [a, b].map(([id, points, , , three, attempts]) => ({
      id,
      points,
      box: { three, attempts },
    })),
  }))
  .sort((a, b) => a.time - b.time);
const results = [];
let first = 0;
for (let i = 0; i < games.length; i++) {
  const g = games[i];
  if (g.at < "2023-10-01" || g.at >= "2026-10-01") continue;
  while (first < i && games[first].time < g.time - ratingDays) first++;
  const prior = [];
  const count = [0, 0];
  for (let j = i - 1; j >= first; j--) {
    const game = games[j];
    const age = g.time - game.time;
    if (age <= 0) continue;
    prior.push({ game, age });
    if (age < 100)
      for (const side of [0, 1]) {
        if (game.sides.some((x) => x.id === g.sides[side].id)) count[side]++;
      }
  }
  if (Math.min(...count) < 4) continue;
  const adjusted = scheduleMargin(g, prior).margin;
  const plain = scheduleMargin(
    g,
    prior.map(({ game, age }) => ({
      game: { sides: game.sides.map(({ id, points }) => ({ id, points })) },
      age,
    })),
  ).margin;
  const [a, b] = g.sides;
  const actual = a.points - b.points;
  const extra = ({ box }) => 3 * (box.three - 0.36 * box.attempts);
  const standard = actual - extra(a) + extra(b);
  results.push({ plain, adjusted, actual, flip: actual * standard < 0 });
}
if (!results.length) throw Error("No 2023–26 regular-season examples");
for (const key of ["plain", "adjusted"]) {
  const n = results.length;
  const p = (x) => 1 / (1 + Math.exp(-x[key] / 8.4));
  const misses = results.filter((x) => x[key] * x.actual <= 0);
  const mean = (f) => results.reduce((s, x) => s + f(x), 0) / n;
  console.log(key, {
    n,
    accuracy: 1 - misses.length / n,
    brier: mean((x) => (p(x) - Number(x.actual > 0)) ** 2),
    rmse: Math.sqrt(mean((x) => (x.actual - x[key]) ** 2)),
    misses: misses.length,
    closeForecasts: misses.filter((x) => Math.abs(p(x) - 0.5) < 0.1).length,
    onePossession: misses.filter((x) => Math.abs(x.actual) <= 3).length,
    threePointFlips: misses.filter((x) => x.flip).length,
    highConfidence: results.filter((x) => Math.abs(p(x) - 0.5) >= 0.45).length,
    highConfidenceMisses: misses.filter((x) => Math.abs(p(x) - 0.5) >= 0.45)
      .length,
  });
}
