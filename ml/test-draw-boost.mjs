// Test the draw boost in markets function.
// Usage: node ml/test-draw-boost.mjs

import { readFileSync } from "node:fs";
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";

const snapshot = JSON.parse(readFileSync("packages/model/snapshot.json", "utf-8"));
const training = JSON.parse(snapshot.training);

const leagueCode = "E0";
const rows = training[leagueCode];
const cut = epoch("2026-01-01");
const model = fit(rows, cut, leagueCode);

console.log(`Testing draw boost for ${leagueCode}`);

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

  testData.push({ homeRate, awayRate, actual, x, y });
}

console.log(`Test samples: ${testData.length}`);

// Test different draw boost parameters
console.log(`\n${"=".repeat(60)}`);
console.log("DRAW BOOST PARAMETERS");
console.log("=".repeat(60));

for (const threshold of [0, 0.2, 0.3, 0.4, 0.5]) {
  for (const strength of [0, 0.3, 0.5, 0.7, 0.9]) {
    if (threshold === 0 && strength > 0) continue;
    if (threshold > 0 && strength === 0) continue;

    let correct = 0;
    let drawsPredicted = 0;
    let drawsCorrect = 0;

    for (const d of testData) {
      const m = markets(d.homeRate, d.awayRate, 0, undefined, threshold, strength);
      const pick = m.result.indexOf(Math.max(...m.result));
      if (pick === d.actual) correct++;
      if (pick === 1) {
        drawsPredicted++;
        if (d.actual === 1) drawsCorrect++;
      }
    }

    const accuracy = (correct / testData.length) * 100;
    const drawAcc = drawsPredicted > 0 ? (drawsCorrect / drawsPredicted) * 100 : 0;
    console.log(
      `threshold=${threshold.toFixed(1)}, strength=${strength.toFixed(1)}: accuracy=${accuracy.toFixed(2)}%, draws=${drawsPredicted}, draw acc=${drawAcc.toFixed(2)}%`,
    );
  }
}

// Find the best parameters
console.log(`\n${"=".repeat(60)}`);
console.log("BEST PARAMETERS");
console.log("=".repeat(60));

let bestAccuracy = 0;
let bestParams = { threshold: 0, strength: 0 };

for (const threshold of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
  for (const strength of [0.3, 0.5, 0.7, 0.9, 1.0]) {
    let correct = 0;
    for (const d of testData) {
      const m = markets(d.homeRate, d.awayRate, 0, undefined, threshold, strength);
      const pick = m.result.indexOf(Math.max(...m.result));
      if (pick === d.actual) correct++;
    }
    const accuracy = correct / testData.length;
    if (accuracy > bestAccuracy) {
      bestAccuracy = accuracy;
      bestParams = { threshold, strength };
    }
  }
}

console.log(`Best: threshold=${bestParams.threshold}, strength=${bestParams.strength}, accuracy=${(bestAccuracy * 100).toFixed(2)}%`);
