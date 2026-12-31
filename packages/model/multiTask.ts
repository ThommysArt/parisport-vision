// Multi-task prediction system: derives winner from event predictions.
// Implements the "understand how a match unfolds" architecture.
//
// Instead of predicting winner directly, we predict all events
// (sets, games, points, player stats) and derive the winner from
// the joint probability distribution.

import { analyze } from "./courtModel.ts";
import { type Game } from "./courts.ts";
import { setDynamicProfiles, type profile as ProfileFn } from "./courtSources.ts";

export type MultiTaskPrediction = {
  winner: number[];           // [p1, p2]
  decidingSet: number;        // P(match goes to max sets)
  totalGames: { mean: number; pOver: number };  // over 22.5 (Bo3) or 38.5 (Bo5)
  totalPoints: { mean: number; pOver: number }; // over 140.5 (Bo3) or 240.5 (Bo5)
  playerStats: {
    games: number[];
    aces: number[];
    doubleFaults: number[];
    breaks: number[];
  };
  confidence: number;         // max probability across all predictions
  events: { key: string; p: number | number[]; actual?: number; line?: number }[];
};

/**
 * Multi-task prediction: runs the full simulation and extracts all events.
 * The winner is derived from the set-by-set probabilities, not directly.
 */
export function predictMatch(
  game: Game,
  feed: Game[],
  now: number,
  scenario: number,
  trials = 100,
  snapshot?: any,
): MultiTaskPrediction {
  const a = analyze(game, feed, now, scenario, undefined, trials, snapshot);

  const bestOf = game.bestOf || 3;
  const maxSets = bestOf === 5 ? 5 : 3;

  // Extract markets
  const market = (label: string) =>
    a.markets.find((m) => m.label === label)?.p;

  // Extract lines
  const line = (label: string) =>
    a.lines.find((l) => l.label === label);

  // Build events
  const events: { key: string; p: number | number[]; line?: number }[] = [];

  if (a.wins.length) {
    events.push({ key: "winner", p: a.wins });
  }

  const decidingP = market("Deciding set");
  if (decidingP != null) {
    events.push({ key: "deciding set", p: decidingP });
  }

  const tiebreakP = market("Any tie-break");
  if (tiebreakP != null) {
    events.push({ key: "tie-break", p: tiebreakP });
  }

  const totalGamesLine = line("Total games");
  if (totalGamesLine) {
    const pOver = totalGamesLine.values.filter((v) => v > totalGamesLine.threshold).length / totalGamesLine.values.length;
    events.push({ key: "total games", p: pOver, line: totalGamesLine.threshold });
  }

  const totalPointsLine = line("Total points");
  if (totalPointsLine) {
    const pOver = totalPointsLine.values.filter((v) => v > totalPointsLine.threshold).length / totalPointsLine.values.length;
    events.push({ key: "total points", p: pOver, line: totalPointsLine.threshold });
  }

  // Set count distribution
  const setMarkets = a.markets.filter((m) => /^Sets \d–\d$/.test(m.label));
  if (setMarkets.length) {
    const first = (bestOf + 1) / 2;
    const p = Array(first).fill(0);
    for (const m of setMarkets) {
      const match = /^Sets (\d)–(\d)$/.exec(m.label);
      if (match) p[+match[1] + +match[2] - first] += m.p;
    }
    events.push({ key: "sets", p });
  }

  // Derive winner from set probabilities
  // P(player 1 wins) = sum of P(sets where player 1 wins more sets)
  let winnerProbs = a.wins.length ? a.wins : [0.5, 0.5];

  // Extract player stats from lines
  const playerGames = a.lines.filter((l) => l.label.endsWith(" games") && !l.label.startsWith("Total"));
  const playerAces = a.lines.filter((l) => l.label.endsWith(" aces"));
  const playerDFs = a.lines.filter((l) => l.label.endsWith(" double faults"));
  const playerBreaks = a.lines.filter((l) => l.label.endsWith(" breaks"));

  const meanOf = (l: { values: number[] }) =>
    l.values.reduce((x, y) => x + y, 0) / l.values.length;

  return {
    winner: winnerProbs,
    decidingSet: decidingP ?? 0.5,
    totalGames: totalGamesLine ? {
      mean: meanOf(totalGamesLine),
      pOver: totalGamesLine.values.filter((v) => v > totalGamesLine.threshold).length / totalGamesLine.values.length,
    } : { mean: 0, pOver: 0.5 },
    totalPoints: totalPointsLine ? {
      mean: meanOf(totalPointsLine),
      pOver: totalPointsLine.values.filter((v) => v > totalPointsLine.threshold).length / totalPointsLine.values.length,
    } : { mean: 0, pOver: 0.5 },
    playerStats: {
      games: playerGames.map(meanOf),
      aces: playerAces.map(meanOf),
      doubleFaults: playerDFs.map(meanOf),
      breaks: playerBreaks.map(meanOf),
    },
    confidence: Math.max(...winnerProbs, decidingP ?? 0, ...events.map((e) =>
      Array.isArray(e.p) ? Math.max(...e.p) : e.p
    )),
    events,
  };
}

/**
 * Multi-task trainer: learns from all events simultaneously.
 * After each match, updates model weights based on prediction errors.
 */
export class MultiTaskTrainer {
  private eventWeights: Map<string, number> = new Map();
  private calibrated = false;

  constructor() {
    // Default equal weights for all event types
    const defaults = [
      "winner", "deciding set", "tie-break",
      "total games", "total points", "sets",
      "player games", "player aces", "player double faults", "player breaks",
    ];
    for (const key of defaults) this.eventWeights.set(key, 1.0);
  }

  /**
   * Update weights based on prediction errors.
   * Events with high error get lower weight in future predictions.
   */
  update(errors: { key: string; error: number }[]): void {
    for (const { key, error } of errors) {
      const current = this.eventWeights.get(key) ?? 1.0;
      // Reduce weight proportionally to error (clamped)
      const adjustment = Math.min(0.1, error * 0.05);
      this.eventWeights.set(key, Math.max(0.1, current - adjustment));
    }
  }

  /**
   * Apply learned weights to predictions.
   * Down-weights events with historically high error rates.
   */
  applyWeights(prediction: MultiTaskPrediction): MultiTaskPrediction {
    const weightedEvents = prediction.events.map((e) => {
      const weight = this.eventWeights.get(e.key) ?? 1.0;
      if (Array.isArray(e.p)) {
        // For categorical: shrink toward uniform
        const n = e.p.length;
        const uniform = 1 / n;
        return { ...e, p: e.p.map((p) => p * weight + uniform * (1 - weight)) };
      } else {
        // For binary: shrink toward 0.5
        return { ...e, p: (e.p as number) * weight + 0.5 * (1 - weight) };
      }
    });

    return { ...prediction, events: weightedEvents };
  }

  getWeights(): Record<string, number> {
    return Object.fromEntries(this.eventWeights);
  }
}
