// Test different Dixon-Coles dependence values to improve draw prediction.
// Usage: node ml/test-dependence.mjs

import { readFileSync } from "node:fs";
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets, poisson } from "../packages/model/index.ts";

const snapshot = JSON.parse(readFileSync("packages/model/snapshot.json", "utf-8"));
const training = JSON.parse(snapshot.training);

const leagueCode = "E0";
const rows = training[leagueCode];
const cut = epoch("2026-01-01");
const model = fit(rows, cut, leagueCode);

console.log(`Testing dependence values for ${leagueCode}`);

// Collect test data
const testData = [];
for (const row of rows) {
  const [day, home, away, x, y, ph, pa, ht, at, neutral, xh, xa, signal] = row;
  if (day < cut) continue;

  const homeTeam = model.teams[home];
  const awayTeam = model.teams[away];
  if (!homeTeam || !awayTeam) continue;

  const homeRate = Math.exp(model.base[0] + homeTeam[0] + awayTeam[1]);
  const awayRate = Math.exp(model.base[1] + awayTeam[0] + homeTeam[1]);
  const actual = x > y ? 0 : x === y ? 1 : 2;

  testData.push({ homeRate, awayRate, actual, x, y, home, away });
}

console.log(`Test samples: ${testData.length}`);

// Test different dependence values
for (const dependence of [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8, 1.0]) {
  let correct = 0;
  let drawsPredicted = 0;
  let drawsCorrect = 0;

  for (const d of testData) {
    const m = markets(d.homeRate, d.awayRate, dependence);
    const pick = m.result.indexOf(Math.max(...m.result));
    if (pick === d.actual) correct++;
    if (pick === 1) {
      drawsPredicted++;
      if (d.actual === 1) drawsCorrect++;
    }
  }

  const accuracy = (correct / testData.length) * 100;
  const drawAccuracy = drawsPredicted > 0 ? (drawsCorrect / drawsPredicted) * 100 : 0;
  const drawRate = (drawsPredicted / testData.length) * 100;

  console.log(
    `Dependence ${dependence.toFixed(1)}: accuracy=${accuracy.toFixed(2)}%, draws predicted=${drawsPredicted} (${drawRate.toFixed(1)}%), draw accuracy=${drawAccuracy.toFixed(2)}%`,
  );
}

// Also test: what if we force draws when teams are close?
console.log(`\n${"=".repeat(60)}`);
console.log("ALTERNATIVE: Force draw when scoring rates are close");
console.log("=".repeat(60));

for (const threshold of [0.1, 0.2, 0.3, 0.4, 0.5]) {
  let correct = 0;
  let drawsForced = 0;

  for (const d of testData) {
    const m = markets(d.homeRate, d.awayRate, 0);
    const gap = Math.abs(d.homeRate - d.awayRate);
    let pick = m.result.indexOf(Math.max(...m.result));

    // Force draw if teams are close
    if (gap < threshold) {
      pick = 1;
      drawsForced++;
    }

    if (pick === d.actual) correct++;
  }

  const accuracy = (correct / testData.length) * 100;
  console.log(
    `Threshold ${threshold.toFixed(1)}: accuracy=${accuracy.toFixed(2)}%, draws forced=${drawsForced}`,
  );
}

// Analyze: for actual draws, what are the scoring rates?
console.log(`\n${"=".repeat(60)}`);
console.log("SCORING RATES FOR ACTUAL DRAWS");
console.log("=".repeat(60));

const actualDraws = testData.filter((d) => d.actual === 1);
console.log(`Actual draws: ${actualDraws.length}`);

let avgHomeRate = 0;
let avgAwayRate = 0;
let avgGap = 0;
for (const d of actualDraws) {
  avgHomeRate += d.homeRate;
  avgAwayRate += d.awayRate;
  avgGap += Math.abs(d.homeRate - d.awayRate);
}
avgHomeRate /= actualDraws.length;
avgAwayRate /= actualDraws.length;
avgGap /= actualDraws.length;

console.log(`Average home rate: ${avgHomeRate.toFixed(3)}`);
console.log(`Average away rate: ${avgAwayRate.toFixed(3)}`);
console.log(`Average gap: ${avgGap.toFixed(3)}`);

// Distribution of gaps for draws
const gaps = actualDraws.map((d) => Math.abs(d.homeRate - d.awayRate)).sort((a, b) => a - b);
console.log(`Gap percentiles:`);
console.log(`  25th: ${gaps[Math.floor(gaps.length * 0.25)].toFixed(3)}`);
console.log(`  50th: ${gaps[Math.floor(gaps.length * 0.5)].toFixed(3)}`);
console.log(`  75th: ${gaps[Math.floor(gaps.length * 0.75)].toFixed(3)}`);
console.log(`  90th: ${gaps[Math.floor(gaps.length * 0.9)].toFixed(3)}`);

// For non-draws
const nonDraws = testData.filter((d) => d.actual !== 1);
const nonDrawGaps = nonDraws.map((d) => Math.abs(d.homeRate - d.awayRate)).sort((a, b) => a - b);
console.log(`\nNon-draw gaps:`);
console.log(`  25th: ${nonDrawGaps[Math.floor(nonDrawGaps.length * 0.25)].toFixed(3)}`);
console.log(`  50th: ${nonDrawGaps[Math.floor(nonDrawGaps.length * 0.5)].toFixed(3)}`);
console.log(`  75th: ${nonDrawGaps[Math.floor(nonDrawGaps.length * 0.75)].toFixed(3)}`);
