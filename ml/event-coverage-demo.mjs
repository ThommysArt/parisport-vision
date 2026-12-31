// Demonstration of event-level accuracy measurement.
//
// This script shows how to extract multiple event predictions from a football
// match forecast and measure accuracy across all events, not just the winner.
//
// Run with: node ml/event-coverage-demo.mjs

import {
  eventCoverageReport,
  winnerEvent,
  overUnderEvent,
  binaryEvent,
} from "../packages/model/eventCoverage.ts";
import { markets } from "../packages/model/index.ts";

// Synthetic match data: [homeGoals, awayGoals, homeRate, awayRate]
const matches = [
  { home: "Arsenal", away: "Chelsea", x: 2, y: 1, homeRate: 1.8, awayRate: 1.2 },
  { home: "Liverpool", away: "Everton", x: 3, y: 0, homeRate: 2.1, awayRate: 0.8 },
  { home: "Man City", away: "Spurs", x: 1, y: 1, homeRate: 1.5, awayRate: 1.4 },
  { home: "Newcastle", away: "West Ham", x: 0, y: 2, homeRate: 1.3, awayRate: 1.6 },
  { home: "Brighton", away: "Fulham", x: 2, y: 2, homeRate: 1.4, awayRate: 1.3 },
  { home: "Wolves", away: "Brentford", x: 1, y: 0, homeRate: 1.1, awayRate: 1.0 },
  { home: "Aston Villa", away: "Crystal Palace", x: 2, y: 0, homeRate: 1.7, awayRate: 1.1 },
  { home: "Tottenham", away: "Arsenal", x: 0, y: 3, homeRate: 1.2, awayRate: 2.0 },
];

const events = [];

for (const match of matches) {
  const { home, away, x, y, homeRate, awayRate } = match;
  const m = markets(homeRate, awayRate);

  // Event 1: Winner/Draw/Loss
  const outcome = x > y ? 0 : x === y ? 1 : 2;
  events.push(
    winnerEvent(`${home} vs ${away} winner`, m.result, outcome, "football"),
  );

  // Event 2: Over 2.5 goals
  // m.goals = [P(over 0.5), P(over 1.5), P(over 2.5), P(over 3.5), P(over 4.5)]
  const totalGoals = x + y;
  events.push(
    overUnderEvent(
      `${home} vs ${away} over 2.5 goals`,
      m.goals[2], // P(total > 2.5)
      totalGoals > 2.5,
      "football",
      "total goals",
    ),
  );

  // Event 3: Over 1.5 goals
  events.push(
    overUnderEvent(
      `${home} vs ${away} over 1.5 goals`,
      m.goals[1], // P(total > 1.5)
      totalGoals > 1.5,
      "football",
      "total goals",
    ),
  );

  // Event 4: Both teams to score
  events.push(
    binaryEvent(
      `${home} vs ${away} both teams score`,
      m.both,
      x > 0 && y > 0,
      "football",
      "both teams",
    ),
  );

  // Event 5: Over 3.5 goals
  events.push(
    overUnderEvent(
      `${home} vs ${away} over 3.5 goals`,
      m.goals[3], // P(total > 3.5)
      totalGoals > 3.5,
      "football",
      "total goals",
    ),
  );
}

console.log("Event-level accuracy report");
console.log("===========================");
console.log(`Total events: ${events.length}`);
console.log(`  - Winner events: ${events.filter((e) => e.category === "winner").length}`);
console.log(`  - Total goals events: ${events.filter((e) => e.category === "total goals").length}`);
console.log(`  - Both teams events: ${events.filter((e) => e.category === "both teams").length}`);
console.log("");

const report = eventCoverageReport(events, [0.5, 0.7, 0.8, 0.85, 1.0]);

for (const level of report.atLevels) {
  console.log(`\nAt ${Math.round(level.coverage * 100)}% coverage:`);
  console.log(`  Events selected: ${level.n}`);
  console.log(`  Correct: ${level.hits}`);
  console.log(`  Accuracy: ${level.accuracy !== null ? (level.accuracy * 100).toFixed(1) + "%" : "N/A"}`);
  console.log(`  Mean confidence: ${level.meanConfidence !== null ? (level.meanConfidence * 100).toFixed(1) + "%" : "N/A"}`);

  if (Object.keys(level.byCategory).length > 0) {
    console.log("  By category:");
    for (const [cat, stats] of Object.entries(level.byCategory)) {
      console.log(
        `    ${cat}: ${stats.hits}/${stats.n} (${stats.accuracy !== null ? (stats.accuracy * 100).toFixed(1) + "%" : "N/A"})`,
      );
    }
  }
}

console.log("\n" + "=".repeat(50));
console.log("Target: 95% accuracy at 85% coverage");
console.log(`Reached: ${report.target.reached ? "YES" : "NO"}`);
console.log(`Shortfall: ${report.target.shortfall ?? "N/A"} correct predictions`);

// Compare with winner-only accuracy
const winnerOnly = events.filter((e) => e.category === "winner");
const winnerReport = eventCoverageReport(winnerOnly, [0.8, 1.0]);

console.log("\n" + "=".repeat(50));
console.log("Winner-only comparison (traditional benchmark):");
for (const level of winnerReport.atLevels) {
  console.log(
    `  At ${Math.round(level.coverage * 100)}% coverage: ${level.hits}/${level.n} = ${level.accuracy !== null ? (level.accuracy * 100).toFixed(1) + "%" : "N/A"}`,
  );
}

console.log("\n" + "=".repeat(50));
console.log("Key insight:");
console.log("  The traditional benchmark only measures winner predictions.");
console.log("  Event-level measurement includes totals, both-teams-to-score,");
console.log("  player stats, and all other predictions the model makes.");
console.log("  This gives a more complete picture of prediction quality.");
