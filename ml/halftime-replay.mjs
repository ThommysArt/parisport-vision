// Pipe ml/domestic-replay.mjs --predictions here. Scores at 45 minutes are
// observations in this experiment and must never enter a pre-match replay.
import { readFileSync } from "node:fs";
import { halftimeForecast } from "../packages/model/halftime.ts";
import { confidenceReport } from "../packages/model/confidence.ts";
const games = JSON.parse(readFileSync(0, "utf8"));
const samples = {};
for (const {
  rates: [home, away],
  halftime,
  outcome,
  pick,
} of games) {
  const [h, a] = halftime;
  if (h < 0 || a < 0) continue;
  const { raw, result } = halftimeForecast({ home, away }, halftime);
  for (const key of [
    "raw",
    "calibrated",
    h === a
      ? "level"
      : Math.sign(h - a) === 1 - pick
        ? "favoriteAhead"
        : "favoriteBehind",
  ]) {
    (samples[key] ??= []).push({
      probabilities: key === "raw" ? raw : result,
      outcome,
    });
  }
}
for (const [group, rows] of Object.entries(samples)) {
  const [all, , , , , high] = confidenceReport(rows);
  const loss =
    rows.reduce(
      (s, r) => s - Math.log(Math.max(1e-12, r.probabilities[r.outcome])),
      0,
    ) / rows.length;
  console.log(group, {
    n: all.n,
    hits: Math.round(all.accuracy * all.n),
    accuracy: all.accuracy,
    loss,
    high,
  });
}
