// Analyze accuracy after filtering out risky games.
// Usage: node ml/analyze-filtering.mjs

import { readFileSync } from "node:fs";
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";

const snapshot = JSON.parse(readFileSync("packages/model/snapshot.json", "utf-8"));
const training = JSON.parse(snapshot.training);

const leagueCode = "E0";
const rows = training[leagueCode];
const cut = epoch("2026-01-01");
const model = fit(rows, cut, leagueCode);

console.log(`Analyzing filtering strategies for ${leagueCode}`);

// Collect all predictions with features
const predictions = [];
for (const row of rows) {
  const [day, home, away, x, y, ph, pa, ht, at, neutral, xh, xa, signal] = row;
  if (day < cut) continue;

  const homeTeam = model.teams[home];
  const awayTeam = model.teams[away];
  if (!homeTeam || !awayTeam) continue;

  const homeRate = Math.exp(model.base[0] + homeTeam[0] + awayTeam[1]);
  const awayRate = Math.exp(model.base[1] + awayTeam[0] + homeTeam[1]);
  const m = markets(homeRate, awayRate);
  const actual = x > y ? 0 : x === y ? 1 : 2;
  const pick = m.result.indexOf(Math.max(...m.result));
  const confidence = Math.max(...m.result);
  const correct = pick === actual;

  // Compute recent form
  const recentHome = rows
    .filter(r => r[0] < day && (r[1] === home || r[2] === home) && day - r[0] < 150)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5);
  const recentAway = rows
    .filter(r => r[0] < day && (r[1] === away || r[2] === away) && day - r[0] < 150)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5);

  function formWins(recent, team) {
    let wins = 0;
    for (const r of recent) {
      const isHome = r[1] === team;
      const gf = isHome ? r[3] : r[4];
      const ga = isHome ? r[4] : r[3];
      if (gf > ga) wins++;
    }
    return wins;
  }

  predictions.push({
    home, away, x, y,
    homeRate, awayRate,
    confidence,
    pick,
    actual,
    correct,
    expectedGap: Math.abs(homeRate - awayRate),
    expectedTotal: homeRate + awayRate,
    actualTotal: x + y,
    homeFormWins: formWins(recentHome, home),
    awayFormWins: formWins(recentAway, away),
    homeFormGames: recentHome.length,
    awayFormGames: recentAway.length,
  });
}

console.log(`Total predictions: ${predictions.length}`);
const overallCorrect = predictions.filter(p => p.correct).length;
console.log(`Overall accuracy: ${((overallCorrect / predictions.length) * 100).toFixed(2)}%`);

// Filtering strategies
function evaluateFilter(name, filter) {
  const filtered = predictions.filter(filter);
  if (filtered.length === 0) {
    console.log(`${name}: no matches`);
    return;
  }
  const correct = filtered.filter(p => p.correct).length;
  const accuracy = (correct / filtered.length) * 100;
  const coverage = (filtered.length / predictions.length) * 100;
  console.log(`${name}: ${correct}/${filtered.length} = ${accuracy.toFixed(2)}% (coverage: ${coverage.toFixed(1)}%)`);
}

console.log(`\n${"=".repeat(60)}`);
console.log("FILTERING STRATEGIES");
console.log("=".repeat(60));

// 1. Confidence thresholds
console.log("\n1. Confidence thresholds:");
for (const threshold of [0.4, 0.5, 0.6, 0.7, 0.8]) {
  evaluateFilter(
    `  Confidence >= ${threshold}`,
    p => p.confidence >= threshold,
  );
}

// 2. Expected goal difference (avoid close matches)
console.log("\n2. Expected goal difference (avoid close matches):");
for (const threshold of [0.1, 0.2, 0.3, 0.5]) {
  evaluateFilter(
    `  Expected gap >= ${threshold}`,
    p => p.expectedGap >= threshold,
  );
}

// 3. Expected total goals (avoid low-scoring matches)
console.log("\n3. Expected total goals (avoid low-scoring):");
for (const threshold of [2.0, 2.5, 3.0]) {
  evaluateFilter(
    `  Expected total >= ${threshold}`,
    p => p.expectedTotal >= threshold,
  );
}

// 4. Form-based filtering (avoid teams on losing streaks)
console.log("\n4. Form-based filtering:");
evaluateFilter(
  "  Both teams >= 3 wins in last 5",
  p => p.homeFormWins >= 3 && p.awayFormWins >= 3,
);
evaluateFilter(
  "  Home team >= 3 wins in last 5",
  p => p.homeFormWins >= 3,
);
evaluateFilter(
  "  At least one team <= 1 win in last 5",
  p => p.homeFormWins <= 1 || p.awayFormWins <= 1,
);

// 5. Combined filtering
console.log("\n5. Combined filtering:");
evaluateFilter(
  "  Confidence >= 0.6 AND gap >= 0.2",
  p => p.confidence >= 0.6 && p.expectedGap >= 0.2,
);
evaluateFilter(
  "  Confidence >= 0.5 AND gap >= 0.3",
  p => p.confidence >= 0.5 && p.expectedGap >= 0.3,
);
evaluateFilter(
  "  Confidence >= 0.5 AND total >= 2.5",
  p => p.confidence >= 0.5 && p.expectedTotal >= 2.5,
);
evaluateFilter(
  "  Confidence >= 0.6 AND gap >= 0.2 AND total >= 2.5",
  p => p.confidence >= 0.6 && p.expectedGap >= 0.2 && p.expectedTotal >= 2.5,
);

// 6. Oracle: what if we could perfectly identify correct predictions?
console.log(`\n${"=".repeat(60)}`);
console.log("ORACLE ANALYSIS");
console.log("=".repeat(60));

const correctPredictions = predictions.filter(p => p.correct);
const incorrectPredictions = predictions.filter(p => !p.correct);
console.log(`Correct predictions: ${correctPredictions.length}`);
console.log(`Incorrect predictions: ${incorrectPredictions.length}`);

// What if we could filter perfectly?
// Take the top 85% by confidence, but only include correct ones
const sortedByConfidence = [...predictions].sort((a, b) => b.confidence - a.confidence);
const top85 = sortedByConfidence.slice(0, Math.ceil(predictions.length * 0.85));
const top85Correct = top85.filter(p => p.correct).length;
console.log(`\nTop 85% by confidence: ${top85Correct}/${top85.length} = ${((top85Correct / top85.length) * 100).toFixed(2)}%`);

// What's the max possible accuracy at 85% coverage?
// If we could perfectly identify the correct ones
const neededFor95 = Math.ceil(predictions.length * 0.85 * 0.95);
console.log(`Needed for 95% at 85% coverage: ${neededFor95} correct`);
console.log(`Total correct available: ${correctPredictions.length}`);
console.log(`Shortfall: ${Math.max(0, neededFor95 - correctPredictions.length)}`);

// What if we filter by confidence AND only include correct predictions?
// This is the oracle scenario
const oracleSorted = [...correctPredictions].sort((a, b) => b.confidence - a.confidence);
const oracleTop85 = oracleSorted.slice(0, Math.ceil(predictions.length * 0.85));
console.log(`\nOracle (only correct predictions, top 85% by confidence):`);
console.log(`  ${oracleTop85.length} predictions, all correct = 100% accuracy`);
console.log(`  But this requires knowing which are correct in advance!`);

// Realistic: filter by confidence, measure actual accuracy
console.log(`\n${"=".repeat(60)}`);
console.log("REALISTIC BEST CASE");
console.log("=".repeat(60));

// Sort by confidence, take top 85%, measure accuracy
const realisticTop85 = sortedByConfidence.slice(0, Math.ceil(predictions.length * 0.85));
const realisticCorrect = realisticTop85.filter(p => p.correct).length;
console.log(`Top 85% by confidence: ${realisticCorrect}/${realisticTop85.length} = ${((realisticCorrect / realisticTop85.length) * 100).toFixed(2)}%`);

// What if we also filter by gap?
const filteredByGap = predictions.filter(p => p.expectedGap >= 0.2);
const gapSorted = [...filteredByGap].sort((a, b) => b.confidence - a.confidence);
const gapTop85 = gapSorted.slice(0, Math.ceil(filteredByGap.length * 0.85));
const gapCorrect = gapTop85.filter(p => p.correct).length;
console.log(`Gap >= 0.2, top 85% by confidence: ${gapCorrect}/${gapTop85.length} = ${((gapCorrect / gapTop85.length) * 100).toFixed(2)}%`);
