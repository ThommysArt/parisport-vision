// Regularization audit replay for the NBA ridge. Fits the shipped team-score
// regression at alternative L2 penalties and training windows on the public
// sportsdataverse box-score archive and scores the current season out of time,
// so the penalty choice stays measurable the same way the football ratings
// are. Run from the repository root after generating the archive with
// `python3 ml/courts.py` (or on its own if .court-cache/nba-history.json
// already exists).
//
//   node ml/nba-replay.mjs
import { readFileSync } from "node:fs";
import { features } from "../packages/model/nbaFeatures.ts";

const cache = process.env.COURT_CACHE || ".court-cache";
const history = JSON.parse(
  readFileSync(`${cache}/nba-history.json`, "utf8"),
);
const data = JSON.parse(
  readFileSync("packages/model/court-data.json", "utf8"),
);
const CUTOFF = data.year + "-10-01";
// Sportsdataverse names the season for its *ending* year. A normal archive
// ends in spring, so pair the fit with the fall ESPN finals in the pack.
// Matching event IDs prevent duplicates if an extra season was downloaded.
for (const [id, game] of Object.entries(data.NBA.games))
  if (game[0] >= CUTOFF) history[id] = game;
const read = ([id, points, ast, reb, three, attempts, made, shots, ft]) => ({
  id,
  points,
  box: { ast, reb, three, attempts, made, shots, ft },
});

const games = Object.entries(history)
  .map(([id, [at, a, b]]) => ({ id: "NBA:" + id, at, a, b }))
  .sort((x, y) => Date.parse(x.at) - Date.parse(y.at));

const teams = new Map();
const train = [];
const holdout = [];
for (const g of games) {
  const game = {
    id: g.id,
    at: g.at,
    sides: [g.a, g.b].map(([id]) => ({ id })),
    tour: "NBA",
  };
  const sides = [read(g.a), read(g.b)];
  const rows = sides.map((side, i) => {
    const prior = (teams.get(side.id) ?? [])
      .filter((r) => Date.parse(g.at) - Date.parse(r.game.at) < 100 * 86400000)
      .slice(0, 15);
    const opp = sides[1 - i];
    side.winner = side.points > opp.points;
    teams.set(side.id, [{ game, side, opp }, ...prior]);
    return prior;
  });
  if (rows.some((r) => r.length < 4)) continue;
  if (g.at < CUTOFF) {
    for (let i = 0; i < 2; i++)
      train.push([
        features(game, rows, i),
        i ? g.b[1] : g.a[1],
        g.a[1] - g.b[1],
        Date.parse(g.at),
      ]);
  } else holdout.push({ game, rows, a: g.a, b: g.b });
}
if (!holdout.length) throw Error("No eligible NBA finals after " + CUTOFF);
console.log(
  "Training examples",
  train.length,
  "· Holdout games since",
  CUTOFF,
  holdout.length,
);

function fitRidge(lambda, from = 0, applyDrift = false) {
  const ex = train.filter((t) => !from || t[3] >= from);
  const average = (f) => ex.reduce((s, x) => s + f(x), 0) / ex.length;
  const intercept = average(([, y]) => y);
  const mean = ex[0][0].map((_, i) => average(([x]) => x[i]));
  const sd = mean.map(
    (v, i) => Math.sqrt(average(([x]) => (x[i] - v) ** 2)) || 1,
  );
  const weights = mean.map(() => 0);
  const samples = ex.map(([x, y]) => ({
    x: x.map((v, i) => (v - mean[i]) / sd[i]),
    residual: y - intercept,
  }));
  // Coordinate descent, L2 penalty as a fraction of sample size (same fit as
  // ml/train-nba.mjs, with the penalty exposed for the sweep).
  for (let epoch = 0; epoch < 80; epoch++)
    for (let j = 0; j < mean.length; j++) {
      const next =
        samples.reduce(
          (s, r) => s + r.x[j] * (r.residual + weights[j] * r.x[j]),
          0,
        ) /
        ((1 + lambda) * samples.length);
      for (const r of samples) r.residual -= (next - weights[j]) * r.x[j];
      weights[j] = next;
    }
  // Scoring drift correction: mean residual of the last 300 examples, the
  // term ml/train-nba.mjs ships in the pack. League totals drift between
  // seasons; the correction recentres predicted totals on the late-training
  // scoring environment.
  const drift = applyDrift
    ? samples.slice(-300).reduce((s, r) => s + r.residual, 0) / Math.min(300, samples.length)
    : 0;
  return {
    predict: (x) =>
      intercept -
      drift / 2 +
      x.reduce((s, v, j) => s + (v - mean[j]) * (weights[j] / sd[j]), 0),
    sd: Math.sqrt(
      samples.reduce((s, r) => s + r.residual ** 2, 0) / samples.length,
    ),
    n: ex.length,
  };
}

function evaluate(model) {
  let acc = 0,
    brier = 0,
    bias = 0,
    totalMAE = 0,
    n = 0;
  const margins = [],
    preds = [];
  for (const h of holdout) {
    const ph = model.predict(features(h.game, h.rows, 0));
    const pa = model.predict(features(h.game, h.rows, 1));
    const actualMargin = h.a[1] - h.b[1];
    bias += h.a[1] + h.b[1] - (ph + pa);
    totalMAE += Math.abs(h.a[1] + h.b[1] - (ph + pa));
    margins.push(actualMargin);
    preds.push(ph - pa);
    // Win probability from the margin residual spread of the training fit.
    const p = 1 / (1 + Math.exp(-(ph - pa) / (model.sd * Math.SQRT2 / 1.7)));
    const winner = actualMargin > 0 ? 1 : 0;
    if ((p > 0.5 ? 1 : 0) === winner) acc++;
    brier += (p - winner) ** 2;
    n++;
  }
  // Margin calibration: slope of actual on predicted. Above 1 means the
  // predicted margins are shrunk together (too close), below 1 overconfident.
  const mx = preds.reduce((a, b) => a + b, 0) / n,
    my = margins.reduce((a, b) => a + b, 0) / n;
  let sxy = 0,
    sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (preds[i] - mx) * (margins[i] - my);
    sxx += (preds[i] - mx) ** 2;
  }
  return {
    totalMAE: (totalMAE / n).toFixed(2),
    accuracy: ((acc / n) * 100).toFixed(1) + "%",
    brier: (brier / n).toFixed(4),
    totalBias: (bias / n).toFixed(2),
    marginSlope: (sxy / sxx).toFixed(3),
    n,
  };
}

console.log("lambda | accuracy | brier | total bias | margin slope");
for (const lambda of [0, 0.1, 0.25, 0.5, 1, 2])
  console.log(
    String(lambda).padEnd(6),
    JSON.stringify(evaluate(fitRidge(lambda))),
  );
console.log(
  "0.25 + drift (shipped)",
  JSON.stringify(evaluate(fitRidge(0.25, 0, true))),
);
const recent = (y) => Date.parse(y + "-10-01T00:00:00Z");
for (const from of [recent(String(data.year - 5)), recent(String(data.year - 3))])
  console.log(
    "window " + new Date(from).toISOString().slice(0, 4),
    JSON.stringify(evaluate(fitRidge(0.25, from))),
  );
