// Evaluate the multi-expert architecture on full pipeline data.
// Usage: node ml/evaluate-experts.mjs

import { readFileSync } from "node:fs";
import frozen from "./trees-replay.json" with { type: "json" };
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { attach } from "../packages/model/specialists.ts";
import { adjusted } from "../packages/model/context.ts";
import { createExperts, evaluateExperts } from "../packages/model/experts.ts";

const rows = {
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
};
const end = epoch(snapshot.asOf);

// Process all leagues
const allResults = [];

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

        // Create experts
        const experts = createExperts(m.home, m.away);
        const evaluation = evaluateExperts(experts, x, y);

        allResults.push({
          league: code,
          group,
          ...evaluation,
          // Also store the original model's predictions for comparison
          originalWinnerCorrect: m.result.indexOf(Math.max(...m.result)) ===
            (x > y ? 0 : x === y ? 1 : 2),
        });
      }
    }
    start = stop;
  }
}

console.log(`Multi-Expert Evaluation`);
console.log("=".repeat(70));
console.log(`Total matches: ${allResults.length}`);

// Winner accuracy
const winnerCorrect = allResults.filter((r) => r.winnerCorrect).length;
console.log(`\nWinner Expert Accuracy: ${((winnerCorrect / allResults.length) * 100).toFixed(2)}% (${winnerCorrect}/${allResults.length})`);

const originalCorrect = allResults.filter((r) => r.originalWinnerCorrect).length;
console.log(`Original Model Accuracy: ${((originalCorrect / allResults.length) * 100).toFixed(2)}% (${originalCorrect}/${allResults.length})`);

// Over/Under accuracy (for each line)
console.log(`\nOver/Under Expert Accuracy:`);
for (let line = 0; line < 5; line++) {
  const threshold = line + 0.5;
  const correct = allResults.filter((r) => r.overUnderCorrect[line]).length;
  console.log(`  Over ${threshold}: ${((correct / allResults.length) * 100).toFixed(2)}%`);
}

// BTTS accuracy
const bttsCorrect = allResults.filter((r) => r.bttsCorrect).length;
console.log(`\nBoth Teams Expert Accuracy: ${((bttsCorrect / allResults.length) * 100).toFixed(2)}% (${bttsCorrect}/${allResults.length})`);

// Exact score accuracy
const exactRank1 = allResults.filter((r) => r.exactScoreRank === 1).length;
const exactRankTop5 = allResults.filter((r) => r.exactScoreRank >= 1 && r.exactScoreRank <= 5).length;
console.log(`\nExact Score Expert:`);
console.log(`  Top 1 correct: ${((exactRank1 / allResults.length) * 100).toFixed(2)}%`);
console.log(`  Top 5 correct: ${((exactRankTop5 / allResults.length) * 100).toFixed(2)}%`);

// By league
console.log(`\n${"=".repeat(70)}`);
console.log("BY LEAGUE");
console.log("=".repeat(70));

const byLeague = {};
for (const r of allResults) {
  if (!byLeague[r.league]) byLeague[r.league] = { total: 0, winner: 0, btts: 0, over25: 0 };
  byLeague[r.league].total++;
  if (r.winnerCorrect) byLeague[r.league].winner++;
  if (r.bttsCorrect) byLeague[r.league].btts++;
  if (r.overUnderCorrect[2]) byLeague[r.league].over25++; // Over 2.5
}

console.log(`League | Winner | Over 2.5 | BTTS`);
console.log(`-------|--------|----------|-----`);
const leagueEntries = Object.entries(byLeague).sort((a, b) => b[1].total - a[1].total);
for (const [league, stats] of leagueEntries) {
  const winnerAcc = ((stats.winner / stats.total) * 100).toFixed(2);
  const overAcc = ((stats.over25 / stats.total) * 100).toFixed(2);
  const bttsAcc = ((stats.btts / stats.total) * 100).toFixed(2);
  console.log(`${league.padEnd(6)} | ${winnerAcc.padStart(5)}% | ${overAcc.padStart(7)}% | ${bttsAcc.padStart(5)}%`);
}

// Summary
console.log(`\n${"=".repeat(70)}`);
console.log("SUMMARY");
console.log("=".repeat(70));
console.log(`
Multi-Expert Architecture Results (${allResults.length} matches):

1. Winner Expert: ${((winnerCorrect / allResults.length) * 100).toFixed(2)}%
   (Same as original model - uses same Poisson)

2. Over/Under Experts:
   - Over 0.5: ${((allResults.filter((r) => r.overUnderCorrect[0]).length / allResults.length) * 100).toFixed(2)}%
   - Over 1.5: ${((allResults.filter((r) => r.overUnderCorrect[1]).length / allResults.length) * 100).toFixed(2)}%
   - Over 2.5: ${((allResults.filter((r) => r.overUnderCorrect[2]).length / allResults.length) * 100).toFixed(2)}%
   - Over 3.5: ${((allResults.filter((r) => r.overUnderCorrect[3]).length / allResults.length) * 100).toFixed(2)}%
   - Over 4.5: ${((allResults.filter((r) => r.overUnderCorrect[4]).length / allResults.length) * 100).toFixed(2)}%

3. Both Teams Expert: ${((bttsCorrect / allResults.length) * 100).toFixed(2)}%

4. Exact Score Expert:
   - Top 1: ${((exactRank1 / allResults.length) * 100).toFixed(2)}%
   - Top 5: ${((exactRankTop5 / allResults.length) * 100).toFixed(2)}%

KEY INSIGHT:
Each expert predicts independently. The over/under experts use the
Poisson total directly, which may be more accurate than deriving
over/under from the winner model. Same for BTTS.
`);
