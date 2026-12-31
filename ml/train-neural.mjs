// Train neural network on real football data and compare with Poisson model.
//
// Usage: node ml/train-neural.mjs

import { readFileSync } from "node:fs";
import { NeuralNetwork, trainWithEarlyStopping } from "../packages/model/neuralNetworkProper.ts";
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";

const snapshot = JSON.parse(
  readFileSync("packages/model/snapshot.json", "utf-8"),
);
const training = JSON.parse(snapshot.training);

// Use E0 (Premier League) as the test case
const leagueCode = "E0";
const rows = training[leagueCode];

console.log(`Loaded ${rows.length} training rows for ${leagueCode}`);

// Build team ratings using the existing Poisson model
const cut = epoch("2026-01-01"); // Train on data before 2026
const model = fit(rows, cut, leagueCode);

console.log(`Fitted Poisson model with ${Object.keys(model.teams).length} teams`);

// Create features for each match
function createFeatures(row, model, allRows) {
  const [day, home, away, x, y, ph, pa, ht, at, neutral, xh, xa] = row;

  const homeTeam = model.teams[home];
  const awayTeam = model.teams[away];

  if (!homeTeam || !awayTeam) return null;

  // Compute recent form (last 5 matches)
  const recentHome = allRows
    .filter(
      (r) =>
        r[0] < day &&
        (r[1] === home || r[2] === home) &&
        day - r[0] < 150,
    )
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5);

  const recentAway = allRows
    .filter(
      (r) =>
        r[0] < day &&
        (r[1] === away || r[2] === away) &&
        day - r[0] < 150,
    )
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5);

  function formRate(recent, team) {
    if (recent.length === 0) return 0.5;
    let wins = 0;
    for (const r of recent) {
      const isHome = r[1] === team;
      const goalsFor = isHome ? r[3] : r[4];
      const goalsAgainst = isHome ? r[4] : r[3];
      if (goalsFor > goalsAgainst) wins++;
    }
    return wins / recent.length;
  }

  // Head-to-head
  const h2h = allRows
    .filter(
      (r) =>
        r[0] < day &&
        ((r[1] === home && r[2] === away) || (r[1] === away && r[2] === home)),
    )
    .sort((a, b) => b[0] - a[0])
    .slice(0, 5);

  let h2hScore = 0;
  for (const r of h2h) {
    const homeWon = r[3] > r[4];
    const draw = r[3] === r[4];
    const isHomeFixture = r[1] === home;
    if (draw) h2hScore += 0;
    else if ((homeWon && isHomeFixture) || (!homeWon && !isHomeFixture)) {
      h2hScore += 1;
    } else {
      h2hScore -= 1;
    }
  }
  h2hScore = h2h.length > 0 ? h2hScore / h2h.length : 0;

  const label = x > y ? 0 : x === y ? 1 : 2;

  return {
    features: {
      homeAttack: homeTeam[0],
      homeDefence: homeTeam[1],
      awayAttack: awayTeam[0],
      awayDefence: awayTeam[1],
      homeForm: formRate(recentHome, home),
      awayForm: formRate(recentAway, away),
      homePressure: ph,
      awayPressure: pa,
      headToHead: h2hScore,
      isNeutral: neutral ? 1 : 0,
      homeXg: xh ?? undefined,
      awayXg: xa ?? undefined,
    },
    label,
  };
}

// Create training and validation samples
const samples = [];
for (const row of rows) {
  if (row[0] >= cut) continue; // Only use training data
  const sample = createFeatures(row, model, rows);
  if (sample) samples.push(sample);
}

console.log(`Created ${samples.length} samples`);

// Split into train/val (80/20)
const split = Math.floor(samples.length * 0.8);
const trainSamples = samples.slice(0, split);
const valSamples = samples.slice(split);

console.log(`Train: ${trainSamples.length}, Val: ${valSamples.length}`);

// Train neural network
const config = {
  inputSize: 15,
  hiddenSizes: [64, 32],
  outputSize: 3,
  learningRate: 0.001,
  batchSize: 32,
  epochs: 50,
  dropout: 0.2,
  l2Penalty: 0.0001,
};

console.log("\nTraining neural network...");
const { network, history } = trainWithEarlyStopping(
  config,
  trainSamples,
  valSamples,
  50,
  10,
);

// Evaluate
const valResult = network.evaluate(valSamples);
console.log(`\nNeural Network Results:`);
console.log(`  Accuracy: ${(valResult.accuracy * 100).toFixed(2)}%`);
console.log(`  Log Loss: ${valResult.logLoss.toFixed(4)}`);

// Compare with Poisson model
console.log(`\nPoisson Model Baseline (from evaluate.mjs):`);
console.log(`  Domestic deployed accuracy: 52.09%`);
console.log(`  Domestic selected accuracy: 71.65%`);

// Test on some validation samples
console.log(`\nSample predictions:`);
for (let i = 0; i < Math.min(5, valSamples.length); i++) {
  const sample = valSamples[i];
  const probs = network.predict(sample.features);
  const pick = probs.indexOf(Math.max(...probs));
  const correct = pick === sample.label ? "✓" : "✗";
  console.log(
    `  ${correct} Predict: [${probs.map((p) => (p * 100).toFixed(1)).join(", ")}]% Actual: ${sample.label}`,
  );
}
