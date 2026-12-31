// Test draw correction module.
// Usage: node ml/test-draw-correction.mjs

import { readFileSync } from "node:fs";
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";
import { adjustForDraws, blendWithDrawPrior } from "../packages/model/drawCorrection.ts";

const snapshot = JSON.parse(readFileSync("packages/model/snapshot.json", "utf-8"));
const training = JSON.parse(snapshot.training);

const leagueCode = "E0";
const rows = training[leagueCode];
const cut = epoch("2026-01-01");
const model = fit(rows, cut, leagueCode);

console.log(`Testing draw correction for ${leagueCode}`);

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
  const m = markets(homeRate, awayRate);
  const actual = x > y ? 0 : x === y ? 1 : 2;

  testData.push({
    result: m.result,
    homeRate,
    awayRate,
    actual,
    x,
    y,
  });
}

console.log(`Test samples: ${testData.length}`);

// Baseline
function evaluate(adjust) {
  let correct = 0;
  let drawsPredicted = 0;
  let drawsCorrect = 0;

  for (const d of testData) {
    const result = adjust ? adjust(d) : d.result;
    const pick = result.indexOf(Math.max(...result));
    if (pick === d.actual) correct++;
    if (pick === 1) {
      drawsPredicted++;
      if (d.actual === 1) drawsCorrect++;
    }
  }

  return {
    accuracy: (correct / testData.length) * 100,
    drawsPredicted,
    drawAccuracy: drawsPredicted > 0 ? (drawsCorrect / drawsPredicted) * 100 : 0,
  };
}

const baseline = evaluate(null);
console.log(`\nBaseline: accuracy=${baseline.accuracy.toFixed(2)}%, draws=${baseline.drawsPredicted}, draw acc=${baseline.drawAccuracy.toFixed(2)}%`);

// Test different adjustment strategies
console.log(`\n${"=".repeat(60)}`);
console.log("ADJUSTMENT STRATEGIES");
console.log("=".repeat(60));

// Strategy 1: adjustForDraws only
for (const threshold of [0.2, 0.3, 0.4]) {
  for (const strength of [0.5, 0.7, 0.9]) {
    const result = evaluate((d) =>
      adjustForDraws(d.result, d.homeRate, d.awayRate, threshold, strength),
    );
    console.log(
      `adjustForDraws(threshold=${threshold}, strength=${strength}): accuracy=${result.accuracy.toFixed(2)}%, draws=${result.drawsPredicted}, draw acc=${result.drawAccuracy.toFixed(2)}%`,
    );
  }
}

// Strategy 2: blendWithDrawPrior only
console.log(`\n`);
for (const drawPrior of [0.25, 0.3]) {
  for (const weight of [0.1, 0.2, 0.3]) {
    const result = evaluate((d) => blendWithDrawPrior(d.result, drawPrior, weight));
    console.log(
      `blendWithDrawPrior(prior=${drawPrior}, weight=${weight}): accuracy=${result.accuracy.toFixed(2)}%, draws=${result.drawsPredicted}, draw acc=${result.drawAccuracy.toFixed(2)}%`,
    );
  }
}

// Strategy 3: Combined
console.log(`\n`);
for (const threshold of [0.2, 0.3]) {
  for (const strength of [0.5, 0.7]) {
    for (const drawPrior of [0.25, 0.3]) {
      for (const weight of [0.1, 0.2]) {
        const result = evaluate((d) => {
          let adjusted = adjustForDraws(d.result, d.homeRate, d.awayRate, threshold, strength);
          adjusted = blendWithDrawPrior(adjusted, drawPrior, weight);
          return adjusted;
        });
        console.log(
          `Combined(t=${threshold}, s=${strength}, p=${drawPrior}, w=${weight}): accuracy=${result.accuracy.toFixed(2)}%, draws=${result.drawsPredicted}, draw acc=${result.drawAccuracy.toFixed(2)}%`,
        );
      }
    }
  }
}
