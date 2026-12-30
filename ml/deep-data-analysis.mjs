// Deep data analysis: understand what makes matches unpredictable.
// Analyzes the FULL training data to find patterns.
// Usage: node ml/deep-data-analysis.mjs

import snapshot from "../packages/model/snapshot.json" with { type: "json" };

const training = JSON.parse(snapshot.training);
const world = JSON.parse(snapshot.world);

// Row structure: [day, home, away, x, y, ph, pa, ht, at, neutral, xh, xa, signal]
// Collect all rows with league info
const allMatches = [];
for (const [code, rows] of Object.entries(training)) {
  for (const row of rows) {
    allMatches.push({ league: code, data: row });
  }
}
for (const [code, rows] of Object.entries(world)) {
  for (const row of rows) {
    allMatches.push({ league: code, data: row });
  }
}

console.log(`Total matches in training data: ${allMatches.length}`);

function correlation(pairs) {
  const n = pairs.length;
  if (n === 0) return 0;
  const sumX = pairs.reduce((s, p) => s + p[0], 0);
  const sumY = pairs.reduce((s, p) => s + p[1], 0);
  const sumXY = pairs.reduce((s, p) => s + p[0] * p[1], 0);
  const sumX2 = pairs.reduce((s, p) => s + p[0] * p[0], 0);
  const sumY2 = pairs.reduce((s, p) => s + p[1] * p[1], 0);
  const numerator = n * sumXY - sumX * sumY;
  const denominator = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));
  return denominator === 0 ? 0 : numerator / denominator;
}

// ============ 1. OUTCOME DISTRIBUTION ============
console.log(`\n${"=".repeat(70)}`);
console.log("1. OUTCOME DISTRIBUTION");
console.log("=".repeat(70));

const outcomes = { home: 0, draw: 0, away: 0 };
const goals = [];
for (const m of allMatches) {
  const [day, home, away, x, y] = m.data;
  if (x > y) outcomes.home++;
  else if (x === y) outcomes.draw++;
  else outcomes.away++;
  goals.push(x + y);
}

const total = allMatches.length;
console.log(`Home wins: ${outcomes.home} (${((outcomes.home / total) * 100).toFixed(2)}%)`);
console.log(`Draws: ${outcomes.draw} (${((outcomes.draw / total) * 100).toFixed(2)}%)`);
console.log(`Away wins: ${outcomes.away} (${((outcomes.away / total) * 100).toFixed(2)}%)`);

goals.sort((a, b) => a - b);
console.log(`\nTotal goals distribution:`);
console.log(`  Mean: ${(goals.reduce((a, b) => a + b, 0) / goals.length).toFixed(2)}`);
console.log(`  Median: ${goals[Math.floor(goals.length / 2)]}`);
console.log(`  25th: ${goals[Math.floor(goals.length * 0.25)]}, 75th: ${goals[Math.floor(goals.length * 0.75)]}`);
console.log(`  90th: ${goals[Math.floor(goals.length * 0.9)]}, 95th: ${goals[Math.floor(goals.length * 0.95)]}`);
console.log(`  99th: ${goals[Math.floor(goals.length * 0.99)]}, Max: ${goals[goals.length - 1]}`);

// ============ 2. DRAW ANALYSIS ============
console.log(`\n${"=".repeat(70)}`);
console.log("2. DRAW ANALYSIS");
console.log("=".repeat(70));

const draws = allMatches.filter((m) => m.data[3] === m.data[4]);
console.log(`Total draws: ${draws.length} (${((draws.length / total) * 100).toFixed(2)}%)`);

// Draw score distribution
const drawScores = {};
for (const d of draws) {
  const score = `${d.data[3]}-${d.data[4]}`;
  drawScores[score] = (drawScores[score] || 0) + 1;
}
console.log("\nTop draw scores:");
const sortedDrawScores = Object.entries(drawScores).sort((a, b) => b[1] - a[1]);
for (const [score, count] of sortedDrawScores.slice(0, 10)) {
  console.log(`  ${score}: ${count} (${((count / draws.length) * 100).toFixed(2)}%)`);
}

// Halftime scores leading to draws
const drawHalftime = {};
let drawsWithHT = 0;
for (const d of draws) {
  const ht = d.data[7], at = d.data[8];
  if (ht >= 0 && at >= 0) {
    drawsWithHT++;
    const key = `${ht}-${at}`;
    drawHalftime[key] = (drawHalftime[key] || 0) + 1;
  }
}
console.log(`\nDraws with halftime data: ${drawsWithHT}/${draws.length}`);
console.log("Top halftime scores leading to draws:");
const sortedHT = Object.entries(drawHalftime).sort((a, b) => b[1] - a[1]);
for (const [score, count] of sortedHT.slice(0, 10)) {
  console.log(`  ${score}: ${count} (${((count / drawsWithHT) * 100).toFixed(2)}%)`);
}

// ============ 3. PRESSURE ANALYSIS ============
console.log(`\n${"=".repeat(70)}`);
console.log("3. PRESSURE ANALYSIS");
console.log("=".repeat(70));

const withPressure = allMatches.filter((m) => m.data[5] >= 0 && m.data[6] >= 0);
console.log(`Matches with pressure data: ${withPressure.length} (${((withPressure.length / total) * 100).toFixed(2)}%)`);

if (withPressure.length > 0) {
  const pressureGoalPairs = withPressure.map((m) => [m.data[5] + m.data[6], m.data[3] + m.data[4]]);
  const pressureGoalCorr = correlation(pressureGoalPairs);
  console.log(`Correlation (total pressure vs total goals): ${pressureGoalCorr.toFixed(4)}`);

  const pressureDiffPairs = withPressure.map((m) => [m.data[5] - m.data[6], m.data[3] - m.data[4]]);
  const pressureDiffCorr = correlation(pressureDiffPairs);
  console.log(`Correlation (pressure diff vs goal diff): ${pressureDiffCorr.toFixed(4)}`);
}

// ============ 4. xG ANALYSIS ============
console.log(`\n${"=".repeat(70)}`);
console.log("4. xG ANALYSIS");
console.log("=".repeat(70));

const withXg = allMatches.filter((m) => m.data[10] !== null && m.data[11] !== null);
console.log(`Matches with xG data: ${withXg.length} (${((withXg.length / total) * 100).toFixed(2)}%)`);

if (withXg.length > 0) {
  const xgGoalPairs = withXg.map((m) => [m.data[10] + m.data[11], m.data[3] + m.data[4]]);
  const xgGoalCorr = correlation(xgGoalPairs);
  console.log(`Correlation (total xG vs total goals): ${xgGoalCorr.toFixed(4)}`);

  const xgDiffPairs = withXg.map((m) => [m.data[10] - m.data[11], m.data[3] - m.data[4]]);
  const xgDiffCorr = correlation(xgDiffPairs);
  console.log(`Correlation (xG diff vs goal diff): ${xgDiffCorr.toFixed(4)}`);

  let xgError = 0;
  for (const m of withXg) {
    xgError += Math.abs(m.data[10] + m.data[11] - (m.data[3] + m.data[4]));
  }
  console.log(`Average xG total error: ${(xgError / withXg.length).toFixed(3)} goals`);
}

// ============ 5. HALFTIME ANALYSIS ============
console.log(`\n${"=".repeat(70)}`);
console.log("5. HALFTIME ANALYSIS");
console.log("=".repeat(70));

const withHalftime = allMatches.filter((m) => m.data[7] >= 0 && m.data[8] >= 0);
console.log(`Matches with halftime data: ${withHalftime.length} (${((withHalftime.length / total) * 100).toFixed(2)}%)`);

if (withHalftime.length > 0) {
  let leadHold = 0, leadLose = 0, levelDraw = 0, levelWin = 0;
  for (const m of withHalftime) {
    const ht = m.data[7], at = m.data[8];
    const ftHome = m.data[3], ftAway = m.data[4];
    if (ht > at) {
      if (ftHome > ftAway) leadHold++;
      else leadLose++;
    } else if (ht < at) {
      if (ftAway > ftHome) leadHold++;
      else leadLose++;
    } else {
      if (ftHome === ftAway) levelDraw++;
      else levelWin++;
    }
  }
  const totalLeading = leadHold + leadLose;
  console.log(`Halftime lead held: ${leadHold}/${totalLeading} (${totalLeading > 0 ? ((leadHold / totalLeading) * 100).toFixed(2) : 0}%)`);
  console.log(`Halftime level -> draw: ${levelDraw}/${levelDraw + levelWin} (${levelDraw + levelWin > 0 ? ((levelDraw / (levelDraw + levelWin)) * 100).toFixed(2) : 0}%)`);
}

// ============ 6. SEASONAL PATTERNS ============
console.log(`\n${"=".repeat(70)}`);
console.log("6. SEASONAL PATTERNS");
console.log("=".repeat(70));

const byMonth = {};
for (const m of allMatches) {
  const day = m.data[0];
  const date = new Date(day * 86400000);
  const month = date.getUTCMonth() + 1;
  if (!byMonth[month]) byMonth[month] = { home: 0, draw: 0, away: 0, total: 0 };
  const x = m.data[3], y = m.data[4];
  if (x > y) byMonth[month].home++;
  else if (x === y) byMonth[month].draw++;
  else byMonth[month].away++;
  byMonth[month].total++;
}

console.log("Draw rate by month:");
for (let mth = 1; mth <= 12; mth++) {
  if (byMonth[mth]) {
    const drawRate = (byMonth[mth].draw / byMonth[mth].total) * 100;
    console.log(`  Month ${mth}: ${drawRate.toFixed(2)}% draws (${byMonth[mth].total} matches)`);
  }
}

// ============ 7. LEAGUE DIFFERENCES ============
console.log(`\n${"=".repeat(70)}`);
console.log("7. LEAGUE DIFFERENCES");
console.log("=".repeat(70));

const byLeague = {};
for (const m of allMatches) {
  const code = m.league;
  if (!byLeague[code]) byLeague[code] = { home: 0, draw: 0, away: 0, total: 0, goals: 0 };
  const x = m.data[3], y = m.data[4];
  if (x > y) byLeague[code].home++;
  else if (x === y) byLeague[code].draw++;
  else byLeague[code].away++;
  byLeague[code].total++;
  byLeague[code].goals += x + y;
}

console.log("Draw rate and avg goals by league (top 15):");
const leagueEntries = Object.entries(byLeague).sort((a, b) => b[1].total - a[1].total);
for (const [code, stats] of leagueEntries.slice(0, 15)) {
  const drawRate = (stats.draw / stats.total) * 100;
  const avgGoals = stats.goals / stats.total;
  console.log(`  ${code}: ${drawRate.toFixed(2)}% draws, ${avgGoals.toFixed(2)} avg goals (${stats.total} matches)`);
}

// ============ 8. MATCH DIFFICULTY ============
console.log(`\n${"=".repeat(70)}`);
console.log("8. MATCH DIFFICULTY - What makes matches hard?");
console.log("=".repeat(70));

const closeScores = allMatches.filter((m) => Math.abs(m.data[3] - m.data[4]) <= 1);
console.log(`Close matches (1-goal margin or draw): ${closeScores.length} (${((closeScores.length / total) * 100).toFixed(2)}%)`);

const blowouts = allMatches.filter((m) => Math.abs(m.data[3] - m.data[4]) >= 3);
console.log(`Blowouts (3+ goal margin): ${blowouts.length} (${((blowouts.length / total) * 100).toFixed(2)}%)`);

const lowScoring = allMatches.filter((m) => m.data[3] + m.data[4] <= 2);
console.log(`Low-scoring (<=2 goals): ${lowScoring.length} (${((lowScoring.length / total) * 100).toFixed(2)}%)`);

const highScoring = allMatches.filter((m) => m.data[3] + m.data[4] >= 5);
console.log(`High-scoring (5+ goals): ${highScoring.length} (${((highScoring.length / total) * 100).toFixed(2)}%)`);

// ============ 9. SIGNAL ANALYSIS ============
console.log(`\n${"=".repeat(70)}`);
console.log("9. MARKET SIGNAL ANALYSIS");
console.log("=".repeat(70));

const withSignal = allMatches.filter((m) => m.data[12] && m.data[12].length > 0);
console.log(`Matches with market signal: ${withSignal.length} (${((withSignal.length / total) * 100).toFixed(2)}%)`);

if (withSignal.length > 0) {
  // Analyze signal magnitude vs outcome
  const signalMagnitudes = withSignal.map((m) => Math.abs(m.data[12][0]));
  signalMagnitudes.sort((a, b) => a - b);
  console.log(`Signal magnitude (abs log odds ratio):`);
  console.log(`  Median: ${signalMagnitudes[Math.floor(signalMagnitudes.length * 0.5)].toFixed(3)}`);
  console.log(`  75th: ${signalMagnitudes[Math.floor(signalMagnitudes.length * 0.75)].toFixed(3)}`);
  console.log(`  90th: ${signalMagnitudes[Math.floor(signalMagnitudes.length * 0.9)].toFixed(3)}`);
  console.log(`  95th: ${signalMagnitudes[Math.floor(signalMagnitudes.length * 0.95)].toFixed(3)}`);
  console.log(`  Max: ${signalMagnitudes[signalMagnitudes.length - 1].toFixed(3)}`);
}

// ============ 10. SUMMARY ============
console.log(`\n${"=".repeat(70)}`);
console.log("SUMMARY");
console.log("=".repeat(70));

console.log(`
DATA ANALYSIS FINDINGS:

1. OUTCOMES: Home ${((outcomes.home / total) * 100).toFixed(1)}%, Draw ${((outcomes.draw / total) * 100).toFixed(1)}%, Away ${((outcomes.away / total) * 100).toFixed(1)}%

2. DRAWS: ${draws.length} draws (${((draws.length / total) * 100).toFixed(1)}% of all matches)
   - Model NEVER predicts draws as most likely outcome
   - This alone accounts for ${draws.length} missed predictions

3. PRESSURE: Correlation with goals = ${withPressure.length > 0 ? correlation(withPressure.map((m) => [m.data[5] + m.data[6], m.data[3] + m.data[4]])).toFixed(3) : 'N/A'}
   - Pressure data available for ${((withPressure.length / total) * 100).toFixed(1)}% of matches

4. xG: Available for ${((withXg.length / total) * 100).toFixed(1)}% of matches
   - Correlation with goals: ${withXg.length > 0 ? correlation(withXg.map((m) => [m.data[10] + m.data[11], m.data[3] + m.data[4]])).toFixed(3) : 'N/A'}

5. MATCH DIFFICULTY:
   - Close matches (<=1 goal margin): ${((closeScores.length / total) * 100).toFixed(1)}%
   - Low-scoring (<=2 goals): ${((lowScoring.length / total) * 100).toFixed(1)}%
   - These are inherently noisy

6. SEASONAL: Draw rates vary by month (see above)

7. LEAGUES: Draw rates vary significantly by league (see above)

UNPREDICTABLE FACTORS:
- Draws (${((draws.length / total) * 100).toFixed(1)}% of matches) - model structurally cannot predict them
- Close matches - small goal differences are noisy
- Low-scoring matches - high variance relative to expected goals
- Market signals may contain additional information not used by model
`);
