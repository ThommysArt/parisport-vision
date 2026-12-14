// Fit a standardized ridge regression on prior regular-season games only.
import { writeFileSync } from "node:fs";
import data from "../packages/model/court-data.json" with { type: "json" };
import { features } from "../packages/model/nbaFit.ts";
import { history } from "../packages/model/courtSources.ts";
const examples = [];
const cutoff = data.year + "-10-01";
for (const [id, [at, a, b]] of Object.entries(data.NBA.games)) {
  if (at >= cutoff) continue;
  const game = {
    id: "NBA:" + id,
    at,
    sides: [a, b].map(([id]) => ({ id })),
    tour: "NBA",
  };
  const rows = history(game, [], Date.parse(at));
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
writeFileSync(
  "packages/model/nba-fit.json",
  JSON.stringify({
    games: examples.length / 2,
    cutoff,
    intercept,
    mean,
    weights: weights.map((w, i) => w / sd[i]),
  }) + "\n",
);
