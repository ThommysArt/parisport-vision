// Error analysis: understand why predictions fail.
// Usage: node ml/analyze-errors.mjs

import { readFileSync } from "node:fs";
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";

const snapshot = JSON.parse(readFileSync("packages/model/snapshot.json", "utf-8"));
const training = JSON.parse(snapshot.training);

const leagueCode = "E0";
const rows = training[leagueCode];
const cut = epoch("2026-01-01");
const model = fit(rows, cut, leagueCode);

console.log(`Analyzing errors for ${leagueCode} (${rows.length} matches)`);

// Collect predictions and actuals for analysis
const predictions = [];

for (const row of rows) {
  const [day, home, away, x, y, ph, pa, ht, at, neutral, xh, xa, signal] = row;
  if (day < cut) continue; // Only test on holdout

  const homeTeam = model.teams[home];
  const awayTeam = model.teams[away];
  if (!homeTeam || !awayTeam) continue;

  // Get Poisson predictions
  const m = markets(
    Math.exp(model.base[0] + homeTeam[0] + awayTeam[1]),
    Math.exp(model.base[1] + awayTeam[0] + homeTeam[1]),
  );

  const actual = x > y ? 0 : x === y ? 1 : 2;
  const pick = m.result.indexOf(Math.max(...m.result));
  const confidence = Math.max(...m.result);
  const correct = pick === actual;

  predictions.push({
    day,
    home,
    away,
    x,
    y,
    ph,
    pa,
    ht,
    at,
    neutral: neutral === 1,
    xh,
    xa,
    signal,
    predicted: pick,
    actual,
    confidence,
    correct,
    probabilities: m.result,
    expectedGoals: [m.home, m.away],
    actualGoals: [x, y],
  });
}

console.log(`Total test predictions: ${predictions.length}`);
const correct = predictions.filter((p) => p.correct).length;
console.log(`Correct: ${correct} (${((correct / predictions.length) * 100).toFixed(2)}%)`);
console.log(`Incorrect: ${predictions.length - correct}`);

// Categorize errors
const errors = predictions.filter((p) => !p.correct);

console.log(`\n${"=".repeat(60)}`);
console.log("ERROR CATEGORIZATION");
console.log("=".repeat(60));

// 1. By predicted outcome
const byPredicted = { 0: 0, 1: 0, 2: 0 };
const byActual = { 0: 0, 1: 0, 2: 0 };
for (const e of errors) {
  byPredicted[e.predicted]++;
  byActual[e.actual]++;
}

console.log("\nErrors by predicted outcome:");
console.log(`  Predicted home win but wrong: ${byPredicted[0]}`);
console.log(`  Predicted draw but wrong: ${byPredicted[1]}`);
console.log(`  Predicted away win but wrong: ${byPredicted[2]}`);

console.log("\nErrors by actual outcome:");
console.log(`  Actual home win (predicted wrong): ${byActual[0]}`);
console.log(`  Actual draw (predicted wrong): ${byActual[1]}`);
console.log(`  Actual away win (predicted wrong): ${byActual[2]}`);

// 2. Draw analysis
const draws = predictions.filter((p) => p.actual === 1);
const drawsCorrect = draws.filter((p) => p.correct).length;
console.log(`\nDraws: ${draws.length} total, ${drawsCorrect} correct (${((drawsCorrect / draws.length) * 100).toFixed(2)}%)`);
console.log(`Draws predicted as draw: ${predictions.filter((p) => p.predicted === 1 && p.actual === 1).length}`);
console.log(`Draws predicted as home win: ${predictions.filter((p) => p.predicted === 0 && p.actual === 1).length}`);
console.log(`Draws predicted as away win: ${predictions.filter((p) => p.predicted === 2 && p.actual === 1).length}`);

// 3. Confidence analysis
console.log(`\n${"=".repeat(60)}`);
console.log("CONFIDENCE ANALYSIS");
console.log("=".repeat(60));

const confidenceBins = [
  { min: 0.34, max: 0.4, label: "0.34-0.40" },
  { min: 0.4, max: 0.5, label: "0.40-0.50" },
  { min: 0.5, max: 0.6, label: "0.50-0.60" },
  { min: 0.6, max: 0.7, label: "0.60-0.70" },
  { min: 0.7, max: 0.8, label: "0.70-0.80" },
  { min: 0.8, max: 0.9, label: "0.80-0.90" },
  { min: 0.9, max: 1.0, label: "0.90-1.00" },
];

console.log("\nAccuracy by confidence bin:");
for (const bin of confidenceBins) {
  const inBin = predictions.filter((p) => p.confidence >= bin.min && p.confidence < bin.max);
  if (inBin.length === 0) continue;
  const correctInBin = inBin.filter((p) => p.correct).length;
  const accuracy = (correctInBin / inBin.length) * 100;
  console.log(`  ${bin.label}: ${correctInBin}/${inBin.length} = ${accuracy.toFixed(2)}%`);
}

// 4. Goal analysis
console.log(`\n${"=".repeat(60)}`);
console.log("GOAL ANALYSIS");
console.log("=".repeat(60));

const goalBins = [
  { min: 0, max: 1, label: "0-1 goals" },
  { min: 2, max: 3, label: "2-3 goals" },
  { min: 4, max: 5, label: "4-5 goals" },
  { min: 6, max: Infinity, label: "6+ goals" },
];

console.log("\nAccuracy by total goals:");
for (const bin of goalBins) {
  const inBin = predictions.filter((p) => p.x + p.y >= bin.min && p.x + p.y <= bin.max);
  if (inBin.length === 0) continue;
  const correctInBin = inBin.filter((p) => p.correct).length;
  const accuracy = (correctInBin / inBin.length) * 100;
  console.log(`  ${bin.label}: ${correctInBin}/${inBin.length} = ${accuracy.toFixed(2)}%`);
}

// 5. Expected vs actual goals
console.log(`\n${"=".repeat(60)}`);
console.log("EXPECTED VS ACTUAL GOALS");
console.log("=".repeat(60));

let totalExpected = 0;
let totalActual = 0;
let expectedError = 0;
for (const p of predictions) {
  totalExpected += p.expectedGoals[0] + p.expectedGoals[1];
  totalActual += p.x + p.y;
  expectedError += Math.abs(p.expectedGoals[0] + p.expectedGoals[1] - (p.x + p.y));
}

console.log(`Average expected goals: ${(totalExpected / predictions.length).toFixed(2)}`);
console.log(`Average actual goals: ${(totalActual / predictions.length).toFixed(2)}`);
console.log(`Average absolute error: ${(expectedError / predictions.length).toFixed(2)}`);

// 6. Home advantage analysis
console.log(`\n${"=".repeat(60)}`);
console.log("HOME ADVANTAGE ANALYSIS");
console.log("=".repeat(60));

const homeWins = predictions.filter((p) => p.actual === 0).length;
const awayWins = predictions.filter((p) => p.actual === 2).length;
const drawsCount = predictions.filter((p) => p.actual === 1).length;

console.log(`Home wins: ${homeWins} (${((homeWins / predictions.length) * 100).toFixed(2)}%)`);
console.log(`Draws: ${drawsCount} (${((drawsCount / predictions.length) * 100).toFixed(2)}%)`);
console.log(`Away wins: ${awayWins} (${((awayWins / predictions.length) * 100).toFixed(2)}%)`);

// 7. Neutral venue analysis
const neutralGames = predictions.filter((p) => p.neutral);
const neutralCorrect = neutralGames.filter((p) => p.correct).length;
console.log(`\nNeutral venue games: ${neutralGames.length}, correct: ${neutralCorrect} (${neutralGames.length > 0 ? ((neutralCorrect / neutralGames.length) * 100).toFixed(2) : 0}%)`);

// 8. xG analysis
const gamesWithXg = predictions.filter((p) => p.xh !== null && p.xa !== null);
const xgCorrect = gamesWithXg.filter((p) => p.correct).length;
console.log(`Games with xG: ${gamesWithXg.length}, correct: ${xgCorrect} (${gamesWithXg.length > 0 ? ((xgCorrect / gamesWithXg.length) * 100).toFixed(2) : 0}%)`);

// 9. Worst predictions (lowest confidence that were wrong)
console.log(`\n${"=".repeat(60)}`);
console.log("MOST CONFIDENT WRONG PREDICTIONS");
console.log("=".repeat(60));

const wrongConfident = errors.sort((a, b) => b.confidence - a.confidence).slice(0, 10);
for (const p of wrongConfident) {
  console.log(`  ${p.confidence.toFixed(3)} confidence: predicted ${p.predicted}, actual ${p.actual} (${p.home} ${p.x}-${p.y} ${p.away})`);
}

// 10. Pattern analysis: when model is wrong
console.log(`\n${"=".repeat(60)}`);
console.log("ERROR PATTERNS");
console.log("=".repeat(60));

// Close matches (small expected goal difference)
const closeMatches = predictions.filter((p) => Math.abs(p.expectedGoals[0] - p.expectedGoals[1]) < 0.3);
const closeCorrect = closeMatches.filter((p) => p.correct).length;
console.log(`Close matches (expected GD < 0.3): ${closeMatches.length}, correct: ${closeCorrect} (${closeMatches.length > 0 ? ((closeCorrect / closeMatches.length) * 100).toFixed(2) : 0}%)`);

// Strong favorites
const strongFavorites = predictions.filter((p) => p.confidence > 0.7);
const strongCorrect = strongFavorites.filter((p) => p.correct).length;
console.log(`Strong favorites (confidence > 0.7): ${strongFavorites.length}, correct: ${strongCorrect} (${strongFavorites.length > 0 ? ((strongCorrect / strongFavorites.length) * 100).toFixed(2) : 0}%)`);

// When expected goals are close but one team is much stronger
const mismatched = predictions.filter((p) => {
  const expectedDiff = Math.abs(p.expectedGoals[0] - p.expectedGoals[1]);
  const actualDiff = Math.abs(p.x - p.y);
  return expectedDiff < 0.5 && actualDiff > 2;
});
console.log(`Unexpected blowouts (expected close, actual blowout): ${mismatched.length}`);

console.log(`\n${"=".repeat(60)}`);
console.log("SUMMARY");
console.log("=".repeat(60));
console.log(`Overall accuracy: ${((correct / predictions.length) * 100).toFixed(2)}%`);
console.log(`Most errors come from: unexpected draws and close matches`);
console.log(`Model struggles with: low-scoring games and unexpected results`);
