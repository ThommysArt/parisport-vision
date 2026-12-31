// Deep error analysis using the FULL evaluation pipeline.
// Uses the same data and models as ml/evaluate.mjs
// Usage: node ml/deep-error-analysis.mjs

import { readFileSync } from "node:fs";
import frozen from "./trees-replay.json" with { type: "json" };
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";
import { attach } from "../packages/model/specialists.ts";
import { adjusted } from "../packages/model/context.ts";

const rows = {
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
};
const end = epoch(snapshot.asOf);

// Analyze domestic league (E0) with full pipeline
const code = "E0";
const data = rows[code];
const group = "domestic";

console.log(`Deep error analysis for ${code} (${data.length} total matches)`);

// Replicate the evaluate.mjs logic but capture full details
const start = epoch("2025-08-01");
const errors = [];
const allPredictions = [];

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
    for (const [t, h, a, x, y, , , , , neutral] of test) {
      model.teams[h] ??= [0, 0];
      model.teams[a] ??= [0, 0];
      const f = {
        home: h,
        away: a,
        league: code,
        at: new Date(t * DAY).toISOString(),
        neutral: !!neutral,
      };

      const { base, m, candidate, challenger, risk, trees, expert, sides } =
        adjusted(model, f, context, {}, [], s * DAY, frozen);
      const truth = x > y ? 0 : x === y ? 1 : 2;
      const deployedPick = m.result.indexOf(Math.max(...m.result));
      const deployedConfidence = Math.max(...m.result);
      const correct = deployedPick === truth;

      const prediction = {
        date: new Date(t * DAY).toISOString().slice(0, 10),
        home: h,
        away: a,
        x,
        y,
        truth,
        pick: deployedPick,
        confidence: deployedConfidence,
        correct,
        probabilities: m.result,
        expectedGoals: [m.home, m.away],
        actualGoals: [x, y],
        risk,
        hasExpert: !!expert,
        hasTrees: !!trees,
        sides: sides.map((s) => ({
          attack: s.attack,
          defence: s.defence,
          absenceCount: s.absenceCount,
        })),
      };

      allPredictions.push(prediction);
      if (!correct) errors.push(prediction);
    }
  }
  s = stop;
}

console.log(`\nTotal predictions: ${allPredictions.length}`);
console.log(`Correct: ${allPredictions.filter((p) => p.correct).length}`);
console.log(`Errors: ${errors.length}`);
console.log(`Accuracy: ${((allPredictions.filter((p) => p.correct).length / allPredictions.length) * 100).toFixed(2)}%`);

// Categorize errors by type
console.log(`\n${"=".repeat(70)}`);
console.log("ERROR CATEGORIZATION");
console.log("=".repeat(70));

// 1. By actual outcome
const byActual = { 0: 0, 1: 0, 2: 0 };
const byPredicted = { 0: 0, 1: 0, 2: 0 };
for (const e of errors) {
  byActual[e.truth]++;
  byPredicted[e.pick]++;
}

console.log("\nErrors by ACTUAL outcome:");
console.log(`  Actual home win missed: ${byActual[0]}`);
console.log(`  Actual draw missed: ${byActual[1]}`);
console.log(`  Actual away win missed: ${byActual[2]}`);

console.log("\nErrors by PREDICTED outcome:");
console.log(`  Predicted home win but wrong: ${byPredicted[0]}`);
console.log(`  Predicted draw but wrong: ${byPredicted[1]}`);
console.log(`  Predicted away win but wrong: ${byPredicted[2]}`);

// 2. Draw analysis
const actualDraws = allPredictions.filter((p) => p.truth === 1);
const drawsCorrect = actualDraws.filter((p) => p.correct).length;
console.log(`\nActual draws: ${actualDraws.length}, correct: ${drawsCorrect} (${((drawsCorrect / actualDraws.length) * 100).toFixed(2)}%)`);
const drawsPredicted = allPredictions.filter((p) => p.pick === 1);
const drawsPredictedCorrect = drawsPredicted.filter((p) => p.correct).length;
console.log(`Draws predicted: ${drawsPredicted.length}, correct: ${drawsPredictedCorrect} (${drawsPredicted.length > 0 ? ((drawsPredictedCorrect / drawsPredicted.length) * 100).toFixed(2) : 0}%)`);

// 3. Confidence analysis
console.log(`\n${"=".repeat(70)}`);
console.log("CONFIDENCE ANALYSIS");
console.log("=".repeat(70));

const confBins = [
  { min: 0.34, max: 0.45, label: "0.34-0.45" },
  { min: 0.45, max: 0.55, label: "0.45-0.55" },
  { min: 0.55, max: 0.65, label: "0.55-0.65" },
  { min: 0.65, max: 0.75, label: "0.65-0.75" },
  { min: 0.75, max: 0.85, label: "0.75-0.85" },
  { min: 0.85, max: 1.0, label: "0.85-1.00" },
];

console.log("\nAccuracy by confidence bin:");
for (const bin of confBins) {
  const inBin = allPredictions.filter((p) => p.confidence >= bin.min && p.confidence < bin.max);
  if (inBin.length === 0) continue;
  const correct = inBin.filter((p) => p.correct).length;
  console.log(`  ${bin.label}: ${correct}/${inBin.length} = ${((correct / inBin.length) * 100).toFixed(2)}%`);
}

// 4. Goal analysis
console.log(`\n${"=".repeat(70)}`);
console.log("GOAL ANALYSIS");
console.log("=".repeat(70));

const goalBins = [
  { min: 0, max: 1, label: "0-1 goals" },
  { min: 2, max: 3, label: "2-3 goals" },
  { min: 4, max: 5, label: "4-5 goals" },
  { min: 6, max: Infinity, label: "6+ goals" },
];

console.log("\nAccuracy by total goals:");
for (const bin of goalBins) {
  const inBin = allPredictions.filter((p) => p.x + p.y >= bin.min && p.x + p.y <= bin.max);
  if (inBin.length === 0) continue;
  const correct = inBin.filter((p) => p.correct).length;
  console.log(`  ${bin.label}: ${correct}/${inBin.length} = ${((correct / inBin.length) * 100).toFixed(2)}%`);
}

// 5. Expected vs actual goals
console.log(`\n${"=".repeat(70)}`);
console.log("EXPECTED VS ACTUAL GOALS");
console.log("=".repeat(70));

let totalExpHome = 0, totalExpAway = 0, totalActHome = 0, totalActAway = 0;
let homeError = 0, awayError = 0;
for (const p of allPredictions) {
  totalExpHome += p.expectedGoals[0];
  totalExpAway += p.expectedGoals[1];
  totalActHome += p.x;
  totalActAway += p.y;
  homeError += Math.abs(p.expectedGoals[0] - p.x);
  awayError += Math.abs(p.expectedGoals[1] - p.y);
}

console.log(`Home goals - expected: ${(totalExpHome / allPredictions.length).toFixed(2)}, actual: ${(totalActHome / allPredictions.length).toFixed(2)}, MAE: ${(homeError / allPredictions.length).toFixed(2)}`);
console.log(`Away goals - expected: ${(totalExpAway / allPredictions.length).toFixed(2)}, actual: ${(totalActAway / allPredictions.length).toFixed(2)}, MAE: ${(awayError / allPredictions.length).toFixed(2)}`);

// 6. Expected gap analysis
console.log(`\n${"=".repeat(70)}`);
console.log("EXPECTED GAP ANALYSIS");
console.log("=".repeat(70));

const gapBins = [
  { min: 0, max: 0.2, label: "0-0.2 (very close)" },
  { min: 0.2, max: 0.5, label: "0.2-0.5 (close)" },
  { min: 0.5, max: 1.0, label: "0.5-1.0 (moderate)" },
  { min: 1.0, max: Infinity, label: "1.0+ (clear favorite)" },
];

console.log("\nAccuracy by expected goal gap:");
for (const bin of gapBins) {
  const inBin = allPredictions.filter((p) => {
    const gap = Math.abs(p.expectedGoals[0] - p.expectedGoals[1]);
    return gap >= bin.min && gap < bin.max;
  });
  if (inBin.length === 0) continue;
  const correct = inBin.filter((p) => p.correct).length;
  console.log(`  ${bin.label}: ${correct}/${inBin.length} = ${((correct / inBin.length) * 100).toFixed(2)}%`);
}

// 7. Risk analysis
console.log(`\n${"=".repeat(70)}`);
console.log("RISK ANALYSIS");
console.log("=".repeat(70));

const withRisk = allPredictions.filter((p) => p.risk !== undefined);
const withoutRisk = allPredictions.filter((p) => p.risk === undefined);
console.log(`With risk score: ${withRisk.length}, without: ${withoutRisk.length}`);

if (withRisk.length > 0) {
  const riskBins = [
    { min: 0, max: 0.3, label: "0-0.3 (low risk)" },
    { min: 0.3, max: 0.5, label: "0.3-0.5 (medium)" },
    { min: 0.5, max: 0.7, label: "0.5-0.7 (high)" },
    { min: 0.7, max: 1.0, label: "0.7+ (very high)" },
  ];
  console.log("\nAccuracy by risk score:");
  for (const bin of riskBins) {
    const inBin = withRisk.filter((p) => p.risk >= bin.min && p.risk < bin.max);
    if (inBin.length === 0) continue;
    const correct = inBin.filter((p) => p.correct).length;
    console.log(`  ${bin.label}: ${correct}/${inBin.length} = ${((correct / inBin.length) * 100).toFixed(2)}%`);
  }
}

// 8. Absence analysis
console.log(`\n${"=".repeat(70)}`);
console.log("ABSENCE ANALYSIS");
console.log("=".repeat(70));

const withAbsences = allPredictions.filter((p) => p.sides.some((s) => s.absenceCount > 0));
const withoutAbsences = allPredictions.filter((p) => p.sides.every((s) => s.absenceCount === 0));
console.log(`With absences: ${withAbsences.length} (${((withAbsences.filter((p) => p.correct).length / withAbsences.length) * 100).toFixed(2)}% correct)`);
console.log(`Without absences: ${withoutAbsences.length} (${((withoutAbsences.filter((p) => p.correct).length / withoutAbsences.length) * 100).toFixed(2)}% correct)`);

// 9. Worst predictions
console.log(`\n${"=".repeat(70)}`);
console.log("MOST CONFIDENT WRONG PREDICTIONS");
console.log("=".repeat(70));

const worst = errors.sort((a, b) => b.confidence - a.confidence).slice(0, 15);
for (const p of worst) {
  console.log(`  ${p.confidence.toFixed(3)} conf: predicted ${p.pick}, actual ${p.truth} | ${p.home} ${p.x}-${p.y} ${p.away} | risk=${p.risk?.toFixed(2) ?? "N/A"}`);
}

// 10. Error patterns by month
console.log(`\n${"=".repeat(70)}`);
console.log("ERRORS BY MONTH");
console.log("=".repeat(70));

const byMonth = {};
for (const p of allPredictions) {
  const month = p.date.slice(0, 7);
  if (!byMonth[month]) byMonth[month] = { total: 0, correct: 0 };
  byMonth[month].total++;
  if (p.correct) byMonth[month].correct++;
}

console.log("\nMonthly accuracy:");
for (const [month, stats] of Object.entries(byMonth).sort()) {
  const acc = (stats.correct / stats.total) * 100;
  console.log(`  ${month}: ${stats.correct}/${stats.total} = ${acc.toFixed(2)}%`);
}
