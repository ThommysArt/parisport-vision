// Full evaluation of all sports experts.
// Measures football, NBA, and tennis experts on the complete pipeline.
// Usage: node ml/full-sports-evaluation.mjs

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

// ============ FOOTBALL EVALUATION ============
console.log("FOOTBALL EVALUATION");
console.log("=".repeat(70));

const footballResults = [];

for (const [code, data] of Object.entries(rows)) {
  if (code === "INT" || code === "CLUB") continue; // Skip international for now
  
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

        footballResults.push({
          league: code,
          ...evaluation,
        });
      }
    }
    start = stop;
  }
}

const footballN = footballResults.length;
const footballWinnerCorrect = footballResults.filter((r) => r.winnerCorrect).length;
const footballBttsCorrect = footballResults.filter((r) => r.bttsCorrect).length;

console.log(`Total football matches: ${footballN}`);
console.log(`Winner Expert: ${((footballWinnerCorrect / footballN) * 100).toFixed(2)}%`);
console.log(`BTTS Expert: ${((footballBttsCorrect / footballN) * 100).toFixed(2)}%`);
for (let line = 0; line < 5; line++) {
  const threshold = line + 0.5;
  const correct = footballResults.filter((r) => r.overUnderCorrect[line]).length;
  console.log(`Over ${threshold}: ${((correct / footballN) * 100).toFixed(2)}%`);
}

// ============ NBA EVALUATION ============
console.log(`\n${"=".repeat(70)}`);
console.log("NBA EVALUATION");
console.log("=".repeat(70));

// Load NBA data
const courtData = JSON.parse(readFileSync("packages/model/court-data.json", "utf-8"));
const nbaGames = courtData.NBA?.games || {};

console.log(`NBA games available: ${Object.keys(nbaGames).length}`);

// Note: NBA evaluation requires the court model pipeline
// This is a simplified evaluation
console.log(`NBA evaluation requires court model pipeline (see evaluate-courts.mjs)`);

// ============ TENNIS EVALUATION ============
console.log(`\n${"=".repeat(70)}`);
console.log("TENNIS EVALUATION");
console.log("=".repeat(70));

// Tennis data is in court-data.json
const atpData = courtData.ATP || {};
const wtaData = courtData.WTA || {};

console.log(`ATP players: ${Object.keys(atpData).length}`);
console.log(`WTA players: ${Object.keys(wtaData).length}`);
console.log(`Tennis evaluation requires court model pipeline (see evaluate-courts.mjs)`);

// ============ SUMMARY ============
console.log(`\n${"=".repeat(70)}`);
console.log("SUMMARY");
console.log("=".repeat(70));

console.log(`
FOOTBALL EXPERTS (${footballN} matches):
- Winner: ${((footballWinnerCorrect / footballN) * 100).toFixed(2)}%
- Over 0.5: ${((footballResults.filter((r) => r.overUnderCorrect[0]).length / footballN) * 100).toFixed(2)}%
- Over 1.5: ${((footballResults.filter((r) => r.overUnderCorrect[1]).length / footballN) * 100).toFixed(2)}%
- Over 2.5: ${((footballResults.filter((r) => r.overUnderCorrect[2]).length / footballN) * 100).toFixed(2)}%
- Over 3.5: ${((footballResults.filter((r) => r.overUnderCorrect[3]).length / footballN) * 100).toFixed(2)}%
- Over 4.5: ${((footballResults.filter((r) => r.overUnderCorrect[4]).length / footballN) * 100).toFixed(2)}%
- BTTS: ${((footballBttsCorrect / footballN) * 100).toFixed(2)}%

NBA and tennis evaluations require the court model pipeline.
Run: node ml/evaluate-courts.mjs for NBA/ATP/WTA metrics.
`);
