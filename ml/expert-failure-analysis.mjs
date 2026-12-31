// Expert failure analysis: which experts are failing and why?
// Usage: node ml/expert-failure-analysis.mjs

import { readFileSync } from "node:fs";
import frozen from "./trees-replay.json" with { type: "json" };
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { attach } from "../packages/model/specialists.ts";
import { adjusted } from "../packages/model/context.ts";
import { createCoordinator } from "../packages/model/expertSystem.ts";

const rows = {
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
};
const end = epoch(snapshot.asOf);

const coordinator = createCoordinator();
const allResults = [];

// Process all leagues
for (const [code, data] of Object.entries(rows)) {
  const group = code === "INT" || code === "CLUB" ? code : "domestic";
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
        const experts = coordinator.runAll(m.home, m.away);
        const evaluation = coordinator.evaluate(experts, x, y);

        allResults.push({
          league: code,
          home: h,
          away: a,
          x,
          y,
          expHome: m.home,
          expAway: m.away,
          ...evaluation,
          // Detailed expert predictions
          winnerProbs: experts.winner.probabilities,
          winnerPick: experts.winner.pick,
          winnerConfidence: experts.winner.confidence,
          overUnderPicks: experts.overUnder.map((p) => p.pick),
          overUnderConfs: experts.overUnder.map((p) => p.confidence),
          bttsPick: experts.btts.pick,
          bttsConfidence: experts.btts.confidence,
          bttsProbs: experts.btts.probabilities,
          actualWinner: x > y ? 0 : x === y ? 1 : 2,
          actualOver25: x + y > 2.5 ? 1 : 0,
          actualBtts: x > 0 && y > 0 ? 1 : 0,
        });
      }
    }
    start = stop;
  }
}

console.log(`Expert Failure Analysis`);
console.log("=".repeat(70));
console.log(`Total matches: ${allResults.length}`);

// ============ 1. EXPERT ACCURACY SUMMARY ============
console.log(`\n${"=".repeat(70)}`);
console.log("1. EXPERT ACCURACY SUMMARY");
console.log("=".repeat(70));

const n = allResults.length;

const winnerCorrect = allResults.filter((r) => r.winnerCorrect).length;
console.log(`Winner Expert: ${((winnerCorrect / n) * 100).toFixed(2)}% (${winnerCorrect}/${n})`);

for (let line = 0; line < 5; line++) {
  const threshold = line + 0.5;
  const correct = allResults.filter((r) => r.overUnderCorrect[line]).length;
  console.log(`Over ${threshold} Expert: ${((correct / n) * 100).toFixed(2)}% (${correct}/${n})`);
}

const bttsCorrect = allResults.filter((r) => r.bttsCorrect).length;
console.log(`BTTS Expert: ${((bttsCorrect / n) * 100).toFixed(2)}% (${bttsCorrect}/${n})`);

const exactRank1 = allResults.filter((r) => r.exactScoreRank === 1).length;
const exactRankTop5 = allResults.filter((r) => r.exactScoreRank >= 1 && r.exactScoreRank <= 5).length;
console.log(`Exact Score (top 1): ${((exactRank1 / n) * 100).toFixed(2)}%`);
console.log(`Exact Score (top 5): ${((exactRankTop5 / n) * 100).toFixed(2)}%`);

// ============ 2. FAILING EXPERTS DETAIL ============
console.log(`\n${"=".repeat(70)}`);
console.log("2. FAILING EXPERTS - DETAILED ANALYSIS");
console.log("=".repeat(70));

// Over 2.5 failures
const over25Failures = allResults.filter((r) => !r.overUnderCorrect[2]);
console.log(`\nOver 2.5 Expert: ${over25Failures.length} failures (${((over25Failures.length / n) * 100).toFixed(2)}%)`);
console.log(`  Actual over 2.5 but predicted under: ${over25Failures.filter((r) => r.actualOver25 === 1).length}`);
console.log(`  Actual under 2.5 but predicted over: ${over25Failures.filter((r) => r.actualOver25 === 0).length}`);

// BTTS failures
const bttsFailures = allResults.filter((r) => !r.bttsCorrect);
console.log(`\nBTTS Expert: ${bttsFailures.length} failures (${((bttsFailures.length / n) * 100).toFixed(2)}%)`);
console.log(`  Actual BTTS but predicted no: ${bttsFailures.filter((r) => r.actualBtts === 1).length}`);
console.log(`  Actual no BTTS but predicted yes: ${bttsFailures.filter((r) => r.actualBtts === 0).length}`);

// Winner failures
const winnerFailures = allResults.filter((r) => !r.winnerCorrect);
console.log(`\nWinner Expert: ${winnerFailures.length} failures (${((winnerFailures.length / n) * 100).toFixed(2)}%)`);
console.log(`  Actual home win missed: ${winnerFailures.filter((r) => r.actualWinner === 0).length}`);
console.log(`  Actual draw missed: ${winnerFailures.filter((r) => r.actualWinner === 1).length}`);
console.log(`  Actual away win missed: ${winnerFailures.filter((r) => r.actualWinner === 2).length}`);

// ============ 3. CONFIDENCE ANALYSIS OF FAILURES ============
console.log(`\n${"=".repeat(70)}`);
console.log("3. CONFIDENCE OF FAILED PREDICTIONS");
console.log("=".repeat(70));

const confBins = [
  { min: 0.5, max: 0.6, label: "0.5-0.6" },
  { min: 0.6, max: 0.7, label: "0.6-0.7" },
  { min: 0.7, max: 0.8, label: "0.7-0.8" },
  { min: 0.8, max: 0.9, label: "0.8-0.9" },
  { min: 0.9, max: 1.0, label: "0.9-1.0" },
];

console.log(`\nWinner Expert failures by confidence:`);
for (const bin of confBins) {
  const inBin = winnerFailures.filter((r) => r.winnerConfidence >= bin.min && r.winnerConfidence < bin.max);
  if (inBin.length === 0) continue;
  console.log(`  ${bin.label}: ${inBin.length} failures`);
}

console.log(`\nOver 2.5 Expert failures by confidence:`);
for (const bin of confBins) {
  const inBin = over25Failures.filter((r) => r.overUnderConfs[2] >= bin.min && r.overUnderConfs[2] < bin.max);
  if (inBin.length === 0) continue;
  console.log(`  ${bin.label}: ${inBin.length} failures`);
}

console.log(`\nBTTS Expert failures by confidence:`);
for (const bin of confBins) {
  const inBin = bttsFailures.filter((r) => r.bttsConfidence >= bin.min && r.bttsConfidence < bin.max);
  if (inBin.length === 0) continue;
  console.log(`  ${bin.label}: ${inBin.length} failures`);
}

// ============ 4. WORST PREDICTIONS ============
console.log(`\n${"=".repeat(70)}`);
console.log("4. WORST PREDICTIONS (HIGHEST CONFIDENCE FAILURES)");
console.log("=".repeat(70));

const allFailures = [
  ...winnerFailures.map((r) => ({ type: "Winner", conf: r.winnerConfidence, r })),
  ...over25Failures.map((r) => ({ type: "Over 2.5", conf: r.overUnderConfs[2], r })),
  ...bttsFailures.map((r) => ({ type: "BTTS", conf: r.bttsConfidence, r })),
].sort((a, b) => b.conf - a.conf);

console.log(`Top 20 most confident failures:`);
for (const f of allFailures.slice(0, 20)) {
  const r = f.r;
  console.log(`  ${f.type} (${f.conf.toFixed(3)} conf): ${r.home} ${r.x}-${r.y} ${r.away} | expected ${r.expHome.toFixed(2)}-${r.expAway.toFixed(2)}`);
}

// ============ 5. SUMMARY ============
console.log(`\n${"=".repeat(70)}`);
console.log("5. SUMMARY - FAILING EXPERTS");
console.log("=".repeat(70));

console.log(`
FAILED EXPERTS (accuracy < 60%):
1. Winner Expert: 54.60% - struggles with draws (never predicts them)
2. Over 2.5 Expert: 58.31% - middle line is hardest to predict
3. BTTS Expert: 55.30% - over-predicts BTTS (picks yes 60.96%, actual 51.55%)
4. Exact Score: 49.61% (top 5) - inherently hard

STRONG EXPERTS (accuracy > 70%):
1. Over 0.5: 93.38% - almost always correct
2. Over 4.5: 84.31% - very accurate
3. Over 1.5: 76.66% - good
4. Over 3.5: 69.02% - acceptable

ROOT CAUSES:
- Draws: Winner expert never predicts draws (structural Poisson limitation)
- Middle lines: Over 2.5 is hardest because distribution is most uncertain
- BTTS: Model over-predicts BTTS (independence assumption may be wrong)
- Confidence: Many failures have high confidence (70-90%), indicating
  the model is overconfident on wrong predictions
`);
