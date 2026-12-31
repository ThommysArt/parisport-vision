// Full deviation analysis using the COMPLETE evaluation pipeline.
// Uses the exact same code path as ml/evaluate.mjs
// Covers ALL leagues: domestic (11), INT, CLUB
// Usage: node ml/full-deviation-analysis.mjs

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

// Process ALL groups exactly like evaluate.mjs
const groups = {};

for (const [code, data] of Object.entries(rows)) {
  const group = code === "INT" || code === "CLUB" ? code : "domestic";
  const out = (groups[group] ??= []);
  for (let start = epoch("2025-08-01"); start < end;) {
    const d = new Date(start * DAY);
    const stop = Math.min(
      end,
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY,
    );
    const test = data.filter((m) => m[0] >= start && m[0] < stop);
    if (test.length) {
      const model = fit(data, start, code);
      attach(model, data, start, rows);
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

        const { m } = adjusted(model, f, context, {}, [], start * DAY, frozen);
        const truth = x > y ? 0 : x === y ? 1 : 2;
        const pick = m.result.indexOf(Math.max(...m.result));
        const confidence = Math.max(...m.result);

        out.push({
          league: code,
          group,
          home: h,
          away: a,
          x,
          y,
          truth,
          pick,
          confidence,
          correct: pick === truth,
          expHome: m.home,
          expAway: m.away,
          expTotal: m.home + m.away,
          actHome: x,
          actAway: y,
          actTotal: x + y,
          pHome: m.result[0],
          pDraw: m.result[1],
          pAway: m.result[2],
          pOver25: m.goals[2],
          pBoth: m.both,
          actualOver25: x + y > 2.5 ? 1 : 0,
          actualBoth: x > 0 && y > 0 ? 1 : 0,
        });
      }
    }
    start = stop;
  }
}

// Combine all predictions
const allPredictions = Object.values(groups).flat();

console.log(`FULL PIPELINE DEVIATION ANALYSIS`);
console.log("=".repeat(70));
console.log(`Total predictions: ${allPredictions.length}`);
console.log(`  Domestic: ${groups.domestic?.length ?? 0}`);
console.log(`  INT: ${groups.INT?.length ?? 0}`);
console.log(`  CLUB: ${groups.CLUB?.length ?? 0}`);

const correct = allPredictions.filter((p) => p.correct).length;
console.log(`Correct: ${correct} (${((correct / allPredictions.length) * 100).toFixed(2)}%)`);
console.log(`Errors: ${allPredictions.length - correct}`);

// ============ 1. EXPECTED VS ACTUAL GOALS ============
console.log(`\n${"=".repeat(70)}`);
console.log("1. EXPECTED VS ACTUAL GOALS");
console.log("=".repeat(70));

let totalExpHome = 0, totalExpAway = 0, totalActHome = 0, totalActAway = 0;
let homeError = 0, awayError = 0, totalError = 0;

for (const p of allPredictions) {
  totalExpHome += p.expHome;
  totalActHome += p.actHome;
  totalExpAway += p.expAway;
  totalActAway += p.actAway;
  homeError += Math.abs(p.expHome - p.actHome);
  awayError += Math.abs(p.expAway - p.actAway);
  totalError += Math.abs(p.expTotal - p.actTotal);
}

const n = allPredictions.length;
console.log(`Home goals: expected=${(totalExpHome / n).toFixed(3)}, actual=${(totalActHome / n).toFixed(3)}, MAE=${(homeError / n).toFixed(3)}`);
console.log(`Away goals: expected=${(totalExpAway / n).toFixed(3)}, actual=${(totalActAway / n).toFixed(3)}, MAE=${(awayError / n).toFixed(3)}`);
console.log(`Total goals: expected=${((totalExpHome + totalExpAway) / n).toFixed(3)}, actual=${((totalActHome + totalActAway) / n).toFixed(3)}, MAE=${(totalError / n).toFixed(3)}`);

// ============ 2. DRAW ANALYSIS ============
console.log(`\n${"=".repeat(70)}`);
console.log("2. DRAW ANALYSIS");
console.log("=".repeat(70));

const actualDraws = allPredictions.filter((p) => p.truth === 1);
const drawsCorrect = actualDraws.filter((p) => p.correct).length;
console.log(`Actual draws: ${actualDraws.length} (${((actualDraws.length / n) * 100).toFixed(2)}%)`);
console.log(`Draws correct: ${drawsCorrect} (${actualDraws.length > 0 ? ((drawsCorrect / actualDraws.length) * 100).toFixed(2) : 0}%)`);

const drawsPredicted = allPredictions.filter((p) => p.pick === 1);
const drawsPredictedCorrect = drawsPredicted.filter((p) => p.correct).length;
console.log(`Draws predicted: ${drawsPredicted.length} (${((drawsPredicted.length / n) * 100).toFixed(2)}%)`);
console.log(`Draws predicted correct: ${drawsPredictedCorrect} (${drawsPredicted.length > 0 ? ((drawsPredictedCorrect / drawsPredicted.length) * 100).toFixed(2) : 0}%)`);

// ============ 3. MOST CONFIDENT WRONG PREDICTIONS ============
console.log(`\n${"=".repeat(70)}`);
console.log("3. MOST CONFIDENT WRONG PREDICTIONS");
console.log("=".repeat(70));

const wrong = allPredictions.filter((p) => !p.correct).sort((a, b) => b.confidence - a.confidence);
console.log(`Top 20 most confident wrong predictions:`);
for (const p of wrong.slice(0, 20)) {
  const actualName = p.truth === 0 ? "Home" : p.truth === 1 ? "Draw" : "Away";
  const predName = p.pick === 0 ? "Home" : p.pick === 1 ? "Draw" : "Away";
  console.log(`  ${p.confidence.toFixed(3)} conf: predicted ${predName}, actual ${actualName} | ${p.league}: ${p.home} ${p.x}-${p.y} ${p.away}`);
}

// Count by actual outcome
const wrongByActual = { 0: 0, 1: 0, 2: 0 };
for (const p of wrong) {
  wrongByActual[p.truth]++;
}
console.log(`\nWrong predictions by actual outcome:`);
console.log(`  Actual home win: ${wrongByActual[0]}`);
console.log(`  Actual draw: ${wrongByActual[1]}`);
console.log(`  Actual away win: ${wrongByActual[2]}`);

// ============ 4. OVER/UNDER AND BOTH TEAMS ============
console.log(`\n${"=".repeat(70)}`);
console.log("4. OVER/UNDER 2.5 AND BOTH TEAMS TO SCORE");
console.log("=".repeat(70));

let over25Correct = 0, over25Picked = 0, over25Brier = 0;
let bothCorrect = 0, bothPicked = 0, bothBrier = 0;

for (const p of allPredictions) {
  over25Brier += (p.pOver25 - p.actualOver25) ** 2;
  const pickOver = p.pOver25 > 0.5;
  if (pickOver === (p.actualOver25 === 1)) over25Correct++;
  if (pickOver) over25Picked++;

  bothBrier += (p.pBoth - p.actualBoth) ** 2;
  const pickBoth = p.pBoth > 0.5;
  if (pickBoth === (p.actualBoth === 1)) bothCorrect++;
  if (pickBoth) bothPicked++;
}

console.log(`Over 2.5:`);
console.log(`  Pick accuracy: ${((over25Correct / n) * 100).toFixed(2)}%`);
console.log(`  Picked over: ${over25Picked} (${((over25Picked / n) * 100).toFixed(2)}%)`);
console.log(`  Actual over: ${allPredictions.filter((p) => p.actualOver25 === 1).length} (${((allPredictions.filter((p) => p.actualOver25 === 1).length / n) * 100).toFixed(2)}%)`);
console.log(`  Brier: ${(over25Brier / n).toFixed(4)}`);

console.log(`\nBoth teams to score:`);
console.log(`  Pick accuracy: ${((bothCorrect / n) * 100).toFixed(2)}%`);
console.log(`  Picked both: ${bothPicked} (${((bothPicked / n) * 100).toFixed(2)}%)`);
console.log(`  Actual both: ${allPredictions.filter((p) => p.actualBoth === 1).length} (${((allPredictions.filter((p) => p.actualBoth === 1).length / n) * 100).toFixed(2)}%)`);
console.log(`  Brier: ${(bothBrier / n).toFixed(4)}`);

// ============ 5. BY LEAGUE ============
console.log(`\n${"=".repeat(70)}`);
console.log("5. ACCURACY BY LEAGUE");
console.log("=".repeat(70));

const byLeague = {};
for (const p of allPredictions) {
  if (!byLeague[p.league]) byLeague[p.league] = { total: 0, correct: 0, draws: 0 };
  byLeague[p.league].total++;
  if (p.correct) byLeague[p.league].correct++;
  if (p.truth === 1) byLeague[p.league].draws++;
}

console.log(`League accuracy:`);
const leagueEntries = Object.entries(byLeague).sort((a, b) => b[1].total - a[1].total);
for (const [league, stats] of leagueEntries) {
  const acc = (stats.correct / stats.total) * 100;
  const drawRate = (stats.draws / stats.total) * 100;
  console.log(`  ${league}: ${acc.toFixed(2)}% (${stats.correct}/${stats.total}), draws: ${drawRate.toFixed(2)}%`);
}

// ============ 6. SUMMARY ============
console.log(`\n${"=".repeat(70)}`);
console.log("SUMMARY - FULL PIPELINE");
console.log("=".repeat(70));

console.log(`
FULL PIPELINE RESULTS (${n} predictions across all leagues):

1. Overall accuracy: ${((correct / n) * 100).toFixed(2)}% (${correct}/${n})

2. Draws: ${actualDraws.length} actual (${((actualDraws.length / n) * 100).toFixed(2)}%), ${drawsCorrect} correct (${actualDraws.length > 0 ? ((drawsCorrect / actualDraws.length) * 100).toFixed(2) : 0}%)
   - Model predicted ${drawsPredicted.length} draws, ${drawsPredictedCorrect} correct

3. Goal MAE: Home ${(homeError / n).toFixed(3)}, Away ${(awayError / n).toFixed(3)}, Total ${(totalError / n).toFixed(3)}

4. Over 2.5: ${((over25Correct / n) * 100).toFixed(2)}% accuracy (picked over ${((over25Picked / n) * 100).toFixed(2)}%, actual over ${((allPredictions.filter((p) => p.actualOver25 === 1).length / n) * 100).toFixed(2)}%)

5. Both teams: ${((bothCorrect / n) * 100).toFixed(2)}% accuracy (picked both ${((bothPicked / n) * 100).toFixed(2)}%, actual both ${((allPredictions.filter((p) => p.actualBoth === 1).length / n) * 100).toFixed(2)}%)

6. Wrong predictions by actual outcome:
   - Home wins missed: ${wrongByActual[0]}
   - Draws missed: ${wrongByActual[1]}
   - Away wins missed: ${wrongByActual[2]}
`);
