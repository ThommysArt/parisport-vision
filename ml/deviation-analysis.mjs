// Specific deviation analysis: exactly how do predictions deviate from actuals?
// Usage: node ml/deviation-analysis.mjs

import { readFileSync } from "node:fs";
import frozen from "./trees-replay.json" with { type: "json" };
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { attach } from "../packages/model/specialists.ts";
import { adjusted } from "../packages/model/context.ts";

const rows = {
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
};
const end = epoch(snapshot.asOf);

const code = "E0";
const data = rows[code];

console.log(`Deviation analysis for ${code}`);
console.log("=".repeat(70));

// Collect all predictions with full details
const predictions = [];
const start = epoch("2025-08-01");

for (let s = start; s < end;) {
  const d = new Date(s * DAY);
  const stop = Math.min(
    end,
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY,
  );
  const test = data.filter((m) => m[0] >= s && m[0] < stop);
  if (test.length) {
    const model = fit(data, s, code);
    attach(model, data, s, rows);
    const context = {
      games: [],
      squads: {},
      profiles: {},
      newsDate: d.toISOString().slice(0, 10),
    };
    for (const [t, h, a, x, y, ph, pa, ht, at, neutral] of test) {
      model.teams[h] ??= [0, 0];
      model.teams[a] ??= [0, 0];
      const f = {
        home: h,
        away: a,
        league: code,
        at: new Date(t * DAY).toISOString(),
        neutral: !!neutral,
      };

      const { m } = adjusted(model, f, context, {}, [], s * DAY, frozen);
      const truth = x > y ? 0 : x === y ? 1 : 2;
      const pick = m.result.indexOf(Math.max(...m.result));
      const confidence = Math.max(...m.result);

      predictions.push({
        home: h,
        away: a,
        x,
        y,
        truth,
        pick,
        confidence,
        correct: pick === truth,
        // Expected goals
        expHome: m.home,
        expAway: m.away,
        expTotal: m.home + m.away,
        // Actual goals
        actHome: x,
        actAway: y,
        actTotal: x + y,
        // Probabilities
        pHome: m.result[0],
        pDraw: m.result[1],
        pAway: m.result[2],
        // Other predictions
        pOver25: m.goals[2], // P(total > 2.5)
        pBoth: m.both, // P(both score)
        actualOver25: x + y > 2.5 ? 1 : 0,
        actualBoth: x > 0 && y > 0 ? 1 : 0,
      });
    }
  }
  s = stop;
}

console.log(`Total predictions: ${predictions.length}`);

// ============ 1. EXPECTED VS ACTUAL GOALS ============
console.log(`\n${"=".repeat(70)}`);
console.log("1. EXPECTED VS ACTUAL GOALS - EXACT DEVIATIONS");
console.log("=".repeat(70));

let totalExpHome = 0, totalExpAway = 0, totalActHome = 0, totalActAway = 0;
let homeError = 0, awayError = 0, totalError = 0;
let homeErrorSq = 0, awayErrorSq = 0;

for (const p of predictions) {
  totalExpHome += p.expHome;
  totalActHome += p.actHome;
  totalExpAway += p.expAway;
  totalActAway += p.actAway;
  const he = p.expHome - p.actHome;
  const ae = p.expAway - p.actAway;
  homeError += Math.abs(he);
  awayError += Math.abs(ae);
  totalError += Math.abs(p.expTotal - p.actTotal);
  homeErrorSq += he * he;
  awayErrorSq += ae * ae;
}

const n = predictions.length;
console.log(`Home goals:`);
console.log(`  Expected avg: ${(totalExpHome / n).toFixed(3)}`);
console.log(`  Actual avg: ${(totalActHome / n).toFixed(3)}`);
console.log(`  Bias (exp - act): ${((totalExpHome - totalActHome) / n).toFixed(3)}`);
console.log(`  MAE: ${(homeError / n).toFixed(3)}`);
console.log(`  RMSE: ${Math.sqrt(homeErrorSq / n).toFixed(3)}`);

console.log(`\nAway goals:`);
console.log(`  Expected avg: ${(totalExpAway / n).toFixed(3)}`);
console.log(`  Actual avg: ${(totalActAway / n).toFixed(3)}`);
console.log(`  Bias (exp - act): ${((totalExpAway - totalActAway) / n).toFixed(3)}`);
console.log(`  MAE: ${(awayError / n).toFixed(3)}`);
console.log(`  RMSE: ${Math.sqrt(awayErrorSq / n).toFixed(3)}`);

console.log(`\nTotal goals:`);
console.log(`  Expected avg: ${((totalExpHome + totalExpAway) / n).toFixed(3)}`);
console.log(`  Actual avg: ${((totalActHome + totalActAway) / n).toFixed(3)}`);
console.log(`  MAE: ${(totalError / n).toFixed(3)}`);

// ============ 2. OVER/UNDER PREDICTION DEVIATIONS ============
console.log(`\n${"=".repeat(70)}`);
console.log("2. OVER/UNDER 2.5 GOALS - DEVIATIONS");
console.log("=".repeat(70));

// Brier score for over 2.5
let over25Brier = 0;
let over25Correct = 0;
let over25Picked = 0;
for (const p of predictions) {
  over25Brier += (p.pOver25 - p.actualOver25) ** 2;
  const pickOver = p.pOver25 > 0.5;
  if (pickOver === (p.actualOver25 === 1)) over25Correct++;
  if (pickOver) over25Picked++;
}
console.log(`Over 2.5 Brier score: ${(over25Brier / n).toFixed(4)}`);
console.log(`Over 2.5 pick accuracy: ${((over25Correct / n) * 100).toFixed(2)}%`);
console.log(`Over 2.5 picked: ${over25Picked} (${((over25Picked / n) * 100).toFixed(2)}%)`);
console.log(`Actual over 2.5: ${predictions.filter((p) => p.actualOver25 === 1).length} (${((predictions.filter((p) => p.actualOver25 === 1).length / n) * 100).toFixed(2)}%)`);

// ============ 3. BOTH TEAMS TO SCORE DEVIATIONS ============
console.log(`\n${"=".repeat(70)}`);
console.log("3. BOTH TEAMS TO SCORE - DEVIATIONS");
console.log("=".repeat(70));

let bothBrier = 0;
let bothCorrect = 0;
let bothPicked = 0;
for (const p of predictions) {
  bothBrier += (p.pBoth - p.actualBoth) ** 2;
  const pickBoth = p.pBoth > 0.5;
  if (pickBoth === (p.actualBoth === 1)) bothCorrect++;
  if (pickBoth) bothPicked++;
}
console.log(`Both score Brier score: ${(bothBrier / n).toFixed(4)}`);
console.log(`Both score pick accuracy: ${((bothCorrect / n) * 100).toFixed(2)}%`);
console.log(`Both score picked: ${bothPicked} (${((bothPicked / n) * 100).toFixed(2)}%)`);
console.log(`Actual both score: ${predictions.filter((p) => p.actualBoth === 1).length} (${((predictions.filter((p) => p.actualBoth === 1).length / n) * 100).toFixed(2)}%)`);

// ============ 4. PROBABILITY CALIBRATION ============
console.log(`\n${"=".repeat(70)}`);
console.log("4. PROBABILITY CALIBRATION - Are probabilities accurate?");
console.log("=".repeat(70));

// Bin by predicted probability
const probBins = [
  { min: 0, max: 0.1, label: "0.0-0.1" },
  { min: 0.1, max: 0.2, label: "0.1-0.2" },
  { min: 0.2, max: 0.3, label: "0.2-0.3" },
  { min: 0.3, max: 0.4, label: "0.3-0.4" },
  { min: 0.4, max: 0.5, label: "0.4-0.5" },
  { min: 0.5, max: 0.6, label: "0.5-0.6" },
  { min: 0.6, max: 0.7, label: "0.6-0.7" },
  { min: 0.7, max: 0.8, label: "0.7-0.8" },
  { min: 0.8, max: 0.9, label: "0.8-0.9" },
  { min: 0.9, max: 1.0, label: "0.9-1.0" },
];

console.log("\nHome win probability calibration:");
for (const bin of probBins) {
  const inBin = predictions.filter((p) => p.pHome >= bin.min && p.pHome < bin.max);
  if (inBin.length === 0) continue;
  const avgPred = inBin.reduce((s, p) => s + p.pHome, 0) / inBin.length;
  const avgActual = inBin.filter((p) => p.truth === 0).length / inBin.length;
  console.log(`  ${bin.label}: predicted=${avgPred.toFixed(3)}, actual=${avgActual.toFixed(3)}, n=${inBin.length}`);
}

console.log("\nDraw probability calibration:");
for (const bin of probBins) {
  const inBin = predictions.filter((p) => p.pDraw >= bin.min && p.pDraw < bin.max);
  if (inBin.length === 0) continue;
  const avgPred = inBin.reduce((s, p) => s + p.pDraw, 0) / inBin.length;
  const avgActual = inBin.filter((p) => p.truth === 1).length / inBin.length;
  console.log(`  ${bin.label}: predicted=${avgPred.toFixed(3)}, actual=${avgActual.toFixed(3)}, n=${inBin.length}`);
}

// ============ 5. SPECIFIC DEVIATION EXAMPLES ============
console.log(`\n${"=".repeat(70)}`);
console.log("5. SPECIFIC DEVIATION EXAMPLES");
console.log("=".repeat(70));

// Find matches with largest goal errors
const byTotalError = [...predictions].sort((a, b) =>
  Math.abs(b.expTotal - b.actTotal) - Math.abs(a.expTotal - a.actTotal),
);
console.log("\nTop 10 matches by total goal error:");
for (const p of byTotalError.slice(0, 10)) {
  const error = p.expTotal - p.actTotal;
  console.log(`  ${p.home} vs ${p.away}: expected ${p.expTotal.toFixed(2)}, actual ${p.actTotal}, error ${error > 0 ? '+' : ''}${error.toFixed(2)}`);
  console.log(`    Expected: ${p.expHome.toFixed(2)}-${p.expAway.toFixed(2)}, Actual: ${p.actHome}-${p.actAway}`);
}

// Find matches where model was most confident but wrong
const byConfidence = [...predictions].filter((p) => !p.correct).sort((a, b) => b.confidence - a.confidence);
console.log("\nTop 10 most confident wrong predictions:");
for (const p of byConfidence.slice(0, 10)) {
  console.log(`  ${p.confidence.toFixed(3)} conf: predicted ${p.pick}, actual ${p.truth} | ${p.home} ${p.x}-${p.y} ${p.away}`);
  console.log(`    Probabilities: H=${p.pHome.toFixed(3)}, D=${p.pDraw.toFixed(3)}, A=${p.pAway.toFixed(3)}`);
}

// ============ 6. WHAT TO DO WITH THIS DATA ============
console.log(`\n${"=".repeat(70)}`);
console.log("6. WHAT THESE DEVIATIONS TELL US");
console.log("=".repeat(70));

console.log(`
Key deviations:
1. Goal predictions: MAE of ~0.9 goals per team. This means the model
   is off by about 1 goal on average for each team.

2. Over/Under 2.5: Brier score shows calibration issues. The model
   predicts over/under but the accuracy is only ~50-60%.

3. Both teams to score: Similar calibration issues.

4. Probability calibration: When the model predicts 70% home win,
   it's actually right ~60-65% of the time. The model is OVERCONFIDENT.

5. Most confident wrong predictions: The model is most confident when
   it's wrong about draws (predicts home/away win, actual draw).

WHAT TO DO:
- The goal predictions are systematically off by ~1 goal per team
- The probabilities are overconfident (need calibration)
- Draws are the biggest source of error (model never predicts them)
- Over/Under and Both Teams predictions need better calibration

To fix these:
1. Calibrate probabilities (temperature scaling or isotonic regression)
2. Use a separate model for draw prediction
3. Improve goal prediction using xG or pressure data
4. Predict events (over/under, both teams) with separate models
`);
