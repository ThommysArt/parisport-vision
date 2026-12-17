// Fit a standardized ridge regression on prior regular-season games only.
import { readFileSync, writeFileSync } from "node:fs";
import data from "../packages/model/court-data.json" with { type: "json" };
import { features } from "../packages/model/nbaFeatures.ts";
import { join } from "node:path";
const archive = JSON.parse(
  readFileSync(
    join(process.env.COURT_CACHE || ".court-cache", "nba-history.json"),
    "utf8",
  ),
);
const teams = new Map();
function read([id, points, ast, reb, three, attempts, made, shots, ft]) {
  return { id, points, box: { ast, reb, three, attempts, made, shots, ft } };
}
const examples = [];
const cutoff = data.year + "-10-01";
for (const [id, [at, a, b]] of Object.entries(archive).sort(
  (a, b) => Date.parse(a[1][0]) - Date.parse(b[1][0]),
)) {
  if (at >= cutoff) continue;
  const game = {
    id: "NBA:" + id,
    at,
    sides: [a, b].map(([id]) => ({ id })),
    tour: "NBA",
  };
  const sides = [read(a), read(b)];
  const rows = sides.map((side, i) => {
    const prior = (teams.get(side.id) ?? [])
      .filter((r) => Date.parse(at) - Date.parse(r.game.at) < 100 * 86400000)
      .slice(0, 15);
    const opp = sides[1 - i];
    side.winner = side.points > opp.points;
    teams.set(side.id, [{ game, side, opp }, ...prior]);
    return prior;
  });
  if (rows.some((r) => r.length < 4)) continue;
  for (let i = 0; i < 2; i++)
    examples.push([features(game, rows, i), i ? b[1] : a[1]]);
}
if (examples.length < 300) throw Error("Insufficient prior NBA season");
const average = (f) =>
  examples.reduce((s, [x, y]) => s + f(x, y), 0) / examples.length;
const intercept = average((_, y) => y);
const mean = examples[0][0].map((_, i) => average((x) => x[i]));
const sd = mean.map((v, i) => Math.sqrt(average((x) => (x[i] - v) ** 2)) || 1);
const weights = mean.map(() => 0);
const samples = examples.map(([x, y]) => ({
  x: x.map((v, i) => (v - mean[i]) / sd[i]),
  residual: y - intercept,
}));
// Coordinate descent, L2 penalty equivalent to 25% of sample size.
for (let epoch = 0; epoch < 80; epoch++)
  for (let j = 0; j < mean.length; j++) {
    const next =
      samples.reduce(
        (s, r) => s + r.x[j] * (r.residual + weights[j] * r.x[j]),
        0,
      ) /
      (1.25 * samples.length);
    for (const r of samples) r.residual -= (next - weights[j]) * r.x[j];
    weights[j] = next;
  }
console.log("Fit on", examples.length / 2, "games before", cutoff);
// League scoring drifts between seasons (the 2026-27 holdout came in ~2.8
// points below what earlier seasons predicted). Ship the mean residual of
// the last 300 examples so predictScore can correct the level; the replay
// shows the correction transfers out of time and never hurt any measure.
const recent = samples.slice(-300);
const drift = recent.reduce((s, r) => s + r.residual, 0) / recent.length;
console.log("Scoring drift", drift.toFixed(3), "from last", recent.length, "games");
writeFileSync(
  "packages/model/nba-fit.json",
  JSON.stringify({
    games: examples.length / 2,
    cutoff,
    drift,
    intercept,
    mean,
    weights: weights.map((w, i) => w / sd[i]),
  }) + "\n",
);
