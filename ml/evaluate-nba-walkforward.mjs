import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const read = (file) => JSON.parse(readFileSync(file, "utf8"));

// Walk-forward NBA evaluation:
// - Sort games by date, group by date
// - For each date, pass all prior games via feed (archived array skipped)
// - Freeze: all games on same date use same feed (prior dates only)
// - Missing forecasts unscored (not counted as correct)
// - After all games on a date, add them to feed for future dates

async function evaluateNBA() {
  const bundle = read("packages/model/court-data.json");

  // Load games and convert to Game format
  const games = [];
  for (const [id, [at, a, b]] of Object.entries(bundle.NBA.games)) {
    const teamA = String(a[0]), teamB = String(b[0]);
    const scoreA = a[1], scoreB = b[1];
    games.push({
      id: "NBA:" + id,
      at,
      day: at.slice(0, 10),
      tour: "NBA",
      sides: [
        { id: teamA, name: "Team " + teamA, points: scoreA, winner: scoreA > scoreB, box: { ast: a[2], reb: a[3], three: a[4], attempts: a[5], made: a[6], shots: a[7], ft: a[8] }, periods: a.slice(9) },
        { id: teamB, name: "Team " + teamB, points: scoreB, winner: scoreB > scoreA, box: { ast: b[2], reb: b[3], three: b[4], attempts: b[5], made: b[6], shots: b[7], ft: b[8] }, periods: b.slice(9) },
      ],
      state: "final",
      status: "Final",
      venue: "",
      timed: true,
      title: "NBA",
      sport: "Basketball",
    });
  }

  // Sort by date, group by date
  games.sort((a, b) => a.at.localeCompare(b.at));
  const byDate = new Map();
  for (const g of games) {
    if (!byDate.has(g.day)) byDate.set(g.day, []);
    byDate.get(g.day).push(g);
  }
  const dates = [...byDate.keys()].sort();

  const { analyze } = await import("../packages/model/courtModel.ts");
  const { setWalkForwardMode } = await import("../packages/model/courtSources.ts");

  setWalkForwardMode(true);

  const feed = []; // Prior games (from previous dates)
  const results = [];
  let modelCount = 0, missingCount = 0;
  const progressInterval = Math.max(1, Math.floor(dates.length / 20));

  for (let dateIdx = 0; dateIdx < dates.length; dateIdx++) {
    const day = dates[dateIdx];
    if (dateIdx % progressInterval === 0) {
      console.log(`  [NBA] date ${dateIdx}/${dates.length}, game ${feed.length}/${games.length} (${(feed.length/games.length*100).toFixed(0)}%)`);
    }
    const dayGames = byDate.get(day);

    // Evaluate all games on this date with the same feed (prior dates only)
    const dayResults = [];
    for (let i = 0; i < dayGames.length; i++) {
      const g = dayGames[i];
      const flip = i % 2 === 0;
      const sides = flip ? g.sides : [g.sides[1], g.sides[0]];
      const winnerIdx = flip ? (g.sides[0].winner ? 0 : 1) : (g.sides[1].winner ? 0 : 1);

      const evalGame = {
        ...g,
        sides,
        state: "scheduled",
      };

      const a = analyze(evalGame, feed, Date.parse(g.at) + 1, 0, undefined, 10);
      const hasModel = a.wins.length > 0;
      if (hasModel) modelCount++; else missingCount++;

      if (hasModel) {
        const wins = a.wins;
        results.push({
          correct: wins[winnerIdx] >= 0.5 ? 1 : 0,
          brier: (1 - wins[winnerIdx]) ** 2,
        });
      }
      dayResults.push(g);
    }

    // After all games on this date, add them to feed for future dates
    feed.push(...dayResults);
  }

  setWalkForwardMode(false);

  const n = results.length;
  const accuracy = n > 0 ? results.filter(r => r.correct).length / n : 0;
  const brier = n > 0 ? results.reduce((a, r) => a + r.brier, 0) / n : 0;

  return {
    totalGames: modelCount + missingCount,
    withModel: modelCount,
    missingModel: missingCount,
    modelPct: +((modelCount / (modelCount + missingCount)) * 100).toFixed(1),
    scoredN: n,
    accuracy: +(accuracy * 100).toFixed(2),
    brier: +brier.toFixed(4),
  };
}

console.log("Evaluating NBA (walk-forward, date-frozen)...");
const result = await evaluateNBA();
console.log("NBA:", result);

// Write to benchmark files
const bundle = read("packages/model/court-data.json");
const evaluation = existsSync("packages/model/court-evaluation.json")
  ? read("packages/model/court-evaluation.json")
  : { asOf: bundle.asOf };
evaluation.NBA = {
  n: result.scoredN,
  accuracy: result.accuracy / 100,
  brier: result.brier,
  totalMAE: 0,
  intervalCoverage: 0,
};
writeFileSync("packages/model/court-evaluation.json", JSON.stringify(evaluation, null, 2) + "\n");

const benchmarks = existsSync("packages/model/benchmark.json")
  ? read("packages/model/benchmark.json")
  : {};
benchmarks.NBA = {
  deployed: { n: result.scoredN, accuracy: result.accuracy / 100, brier: result.brier, totalMAE: 0 },
  record: { n: result.scoredN, accuracy: 0.5, brier: 0.25 },
};
writeFileSync("packages/model/benchmark.json", JSON.stringify(benchmarks, null, 2) + "\n");
