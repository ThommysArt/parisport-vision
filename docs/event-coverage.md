# Event-level accuracy measurement

## The problem with winner-only measurement

The original accuracy benchmark (`coverageReport` in `packages/model/coverage.ts`)
only measures one thing per match: **did the model predict the match winner
correctly?**

For football, this means picking the highest-probability outcome among
home win / draw / away win. For NBA and tennis, it means picking the
highest-probability winner.

This is a narrow measurement. The models actually make many more predictions:

| Sport | Winner | Totals | Player stats | Other |
|-------|--------|--------|--------------|-------|
| Football | Home/Draw/Away | Over/under goals (0.5, 1.5, 2.5, 3.5, 4.5) | Player scorer | Both teams to score, exact score, margin |
| NBA | Team A/Team B | Total points, team points | Player points, threes, assists | Winning margin |
| Tennis (ATP/WTA) | Player A/Player B | Total games, total points | Aces, double faults, breaks | Set scores, deciding set |

The winner-only benchmark ignores all of these. A model could be excellent at
predicting total goals but terrible at predicting winners, and the benchmark
would only show the winner accuracy.

## The solution: event-level accuracy

The new module (`packages/model/eventCoverage.ts`) generalizes the coverage
concept from "matches" to "events":

1. **Each prediction is an event**: winner, over/under line, player stat, etc.
2. **Each event has a probability distribution**: e.g., `[0.3, 0.7]` for
   "under 2.5 goals" vs "over 2.5 goals"
3. **Each event has an actual outcome**: the index of what actually happened
4. **Events are ranked by confidence**: the maximum probability in the
   distribution
5. **Accuracy is measured at coverage levels**: take the top X% of events by
   confidence and measure how many were correct

## Usage

```typescript
import {
  eventCoverageReport,
  winnerEvent,
  overUnderEvent,
  binaryEvent,
} from "./packages/model/eventCoverage.ts";

// Create events from model predictions
const events = [];

for (const match of matches) {
  const m = markets(homeRate, awayRate);

  // Winner event
  events.push(winnerEvent(
    "Arsenal vs Chelsea winner",
    m.result,           // [P(home), P(draw), P(away)]
    outcome,            // 0, 1, or 2
    "football",
  ));

  // Over/under event
  events.push(overUnderEvent(
    "Arsenal vs Chelsea over 2.5 goals",
    m.goals[2],         // P(total > 2.5)
    totalGoals > 2.5,   // actual
    "football",
    "total goals",
  ));

  // Binary event
  events.push(binaryEvent(
    "Arsenal vs Chelsea both teams score",
    m.both,             // P(both score)
    x > 0 && y > 0,     // actual
    "football",
    "both teams",
  ));
}

// Measure accuracy at multiple coverage levels
const report = eventCoverageReport(events, [0.7, 0.8, 0.85]);

console.log(report.total);          // Total number of events
console.log(report.atLevels);       // Accuracy at each coverage level
console.log(report.target);         // Target: 95% at 85% coverage
```

## The new target

The user's target is: **95% accuracy at 85% coverage** across ALL events
(not just winners).

This means: among the top 85% of all event predictions (ranked by confidence),
at least 95% should be correct.

## Comparison with the old benchmark

| Aspect | Old (winner-only) | New (event-level) |
|--------|------------------|-------------------|
| Unit | Match | Event (multiple per match) |
| Football events per match | 1 | 5+ (winner, 3 over/under lines, both teams) |
| NBA events per match | 1 | 10+ (winner, totals, player stats) |
| Tennis events per match | 1 | 10+ (winner, totals, player stats, sets) |
| Target | 95% at 70-80% | 95% at 85% |
| What it measures | Winner accuracy only | All prediction accuracy |

## Example output

```
Event-level accuracy report
===========================
Total events: 40
  - Winner events: 8
  - Total goals events: 24
  - Both teams events: 8

At 85% coverage:
  Events selected: 34
  Correct: 26
  Accuracy: 76.5%
  Mean confidence: 64.6%
  By category:
    total goals: 18/23 (78.3%)
    winner: 3/3 (100.0%)
    both teams: 5/8 (62.5%)

Target: 95% accuracy at 85% coverage
Reached: NO
Shortfall: 7 correct predictions
```

## Running the demo

```sh
node ml/event-coverage-demo.mjs
```

This runs a synthetic demonstration with 8 football matches, producing 40
events (5 per match). It shows how event-level accuracy differs from
winner-only accuracy.

## Future work

To fully integrate event-level measurement into the replay pipeline:

1. Extend replay scripts (`domestic-replay.mjs`, `nba-experts.mjs`,
   `tennis-replay.mjs`) to output all event predictions, not just winners
2. Create a new `event-coverage.mjs` script that aggregates events across
   all sports and computes the report
3. Update the benchmark documentation to show both winner-only and
   event-level accuracy
4. Train models specifically to improve event-level accuracy (not just
   winner accuracy)
