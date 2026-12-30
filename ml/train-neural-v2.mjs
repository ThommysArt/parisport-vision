// Improved neural network training with larger architecture and more features.
// Usage: node ml/train-neural-v2.mjs

import { readFileSync } from "node:fs";
import { NeuralNetwork, trainWithEarlyStopping } from "../packages/model/neuralNetworkProper.ts";
import { fit, epoch, DAY } from "../packages/model/fit.ts";

const snapshot = JSON.parse(readFileSync("packages/model/snapshot.json", "utf-8"));
const training = JSON.parse(snapshot.training);

// Test on multiple leagues
const leagues = ["E0", "SP1", "D1", "I1"];

for (const leagueCode of leagues) {
  const rows = training[leagueCode];
  if (!rows || rows.length < 100) continue;

  console.log(`\n${"=".repeat(60)}`);
  console.log(`League: ${leagueCode} (${rows.length} matches)`);
  console.log("=".repeat(60));

  const cut = epoch("2026-01-01");
  const model = fit(rows, cut, leagueCode);

  function createFeatures(row, model, allRows) {
    const [day, home, away, x, y, ph, pa, ht, at, neutral, xh, xa, signal] = row;

    const homeTeam = model.teams[home];
    const awayTeam = model.teams[away];
    if (!homeTeam || !awayTeam) return null;

    // Recent form (last 5 matches, 150 days)
    const recentHome = allRows
      .filter(r => r[0] < day && (r[1] === home || r[2] === home) && day - r[0] < 150)
      .sort((a, b) => b[0] - a[0])
      .slice(0, 5);

    const recentAway = allRows
      .filter(r => r[0] < day && (r[1] === away || r[2] === away) && day - r[0] < 150)
      .sort((a, b) => b[0] - a[0])
      .slice(0, 5);

    function formRate(recent, team) {
      if (recent.length === 0) return 0.5;
      let wins = 0;
      for (const r of recent) {
        const isHome = r[1] === team;
        const gf = isHome ? r[3] : r[4];
        const ga = isHome ? r[4] : r[3];
        if (gf > ga) wins++;
      }
      return wins / recent.length;
    }

    // Goal difference in recent form
    function goalDiff(recent, team) {
      if (recent.length === 0) return 0;
      let diff = 0;
      for (const r of recent) {
        const isHome = r[1] === team;
        const gf = isHome ? r[3] : r[4];
        const ga = isHome ? r[4] : r[3];
        diff += gf - ga;
      }
      return diff / recent.length;
    }

    // Head-to-head
    const h2h = allRows
      .filter(r => r[0] < day && ((r[1] === home && r[2] === away) || (r[1] === away && r[2] === home)))
      .sort((a, b) => b[0] - a[0])
      .slice(0, 5);

    let h2hScore = 0;
    for (const r of h2h) {
      const homeWon = r[3] > r[4];
      const draw = r[3] === r[4];
      const isHomeFixture = r[1] === home;
      if (draw) h2hScore += 0;
      else if ((homeWon && isHomeFixture) || (!homeWon && !isHomeFixture)) h2hScore += 1;
      else h2hScore -= 1;
    }
    h2hScore = h2h.length > 0 ? h2hScore / h2h.length : 0;

    // Days since last match
    const lastHome = recentHome[0]?.[0] ?? day - 30;
    const lastAway = recentAway[0]?.[0] ?? day - 30;
    const restHome = Math.min(30, (day - lastHome) / DAY);
    const restAway = Math.min(30, (day - lastAway) / DAY);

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
        // Additional features (packed into existing slots)
        marketHome: goalDiff(recentHome, home) / 10, // Normalized goal diff
        marketDraw: goalDiff(recentAway, away) / 10,
        marketAway: (restHome - restAway) / 30, // Rest difference
      },
      label,
    };
  }

  const samples = [];
  for (const row of rows) {
    if (row[0] >= cut) continue;
    const sample = createFeatures(row, model, rows);
    if (sample) samples.push(sample);
  }

  const split = Math.floor(samples.length * 0.8);
  const trainSamples = samples.slice(0, split);
  const valSamples = samples.slice(split);

  console.log(`Train: ${trainSamples.length}, Val: ${valSamples.length}`);

  // Larger network
  const config = {
    inputSize: 15,
    hiddenSizes: [128, 64, 32],
    outputSize: 3,
    learningRate: 0.0005,
    batchSize: 64,
    epochs: 100,
    dropout: 0.3,
    l2Penalty: 0.0001,
  };

  console.log("Training larger neural network...");
  const { network } = trainWithEarlyStopping(config, trainSamples, valSamples, 100, 15);

  const valResult = network.evaluate(valSamples);
  console.log(`\n${leagueCode} Results:`);
  console.log(`  Accuracy: ${(valResult.accuracy * 100).toFixed(2)}%`);
  console.log(`  Log Loss: ${valResult.logLoss.toFixed(4)}`);
}
