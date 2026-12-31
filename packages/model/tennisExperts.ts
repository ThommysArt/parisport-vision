// Tennis-specific expert system.
// Each expert predicts a specific aspect of the match.
// The meta-model combines them with learned weights.

import type { Game } from "./courts.ts";
import { analyze } from "./courtModel.ts";

export type TennisExpertPrediction = {
  name: string;
  probability: number;  // P(this event happens)
  confidence: number;   // max(p, 1-p) for binary, max(p) for categorical
  weight: number;       // learned weight from meta-model
};

export type TennisExpertResult = {
  winner: TennisExpertPrediction;
  decidingSet: TennisExpertPrediction;
  tieBreak: TennisExpertPrediction;
  totalGames: TennisExpertPrediction;
  totalPoints: TennisExpertPrediction;
  playerAces: TennisExpertPrediction[];
  playerDoubleFaults: TennisExpertPrediction[];
  playerBreaks: TennisExpertPrediction[];
  all: TennisExpertPrediction[];
};

/**
 * Winner expert: predicts match winner from set-by-set simulation.
 */
export class TennisWinnerExpert {
  predict(a: ReturnType<typeof analyze>): TennisExpertPrediction {
    const p = a.wins.length ? a.wins[0] : 0.5;
    return {
      name: "winner",
      probability: p,
      confidence: Math.max(p, 1 - p),
      weight: 1.0,
    };
  }
}

/**
 * Deciding set expert: predicts if match goes to max sets.
 */
export class TennisDecidingSetExpert {
  predict(a: ReturnType<typeof analyze>): TennisExpertPrediction {
    const p = a.markets.find((m) => m.label === "Deciding set")?.p ?? 0.5;
    return {
      name: "deciding set",
      probability: p,
      confidence: Math.max(p, 1 - p),
      weight: 1.0,
    };
  }
}

/**
 * Tie-break expert: predicts if any set goes to a tie-break.
 */
export class TennisTieBreakExpert {
  predict(a: ReturnType<typeof analyze>): TennisExpertPrediction {
    const p = a.markets.find((m) => m.label === "Any tie-break")?.p ?? 0.5;
    return {
      name: "tie-break",
      probability: p,
      confidence: Math.max(p, 1 - p),
      weight: 1.0,
    };
  }
}

/**
 * Total games expert: predicts over/under on total games.
 */
export class TennisTotalGamesExpert {
  predict(a: ReturnType<typeof analyze>, bestOf: number): TennisExpertPrediction {
    const line = a.lines.find((l) => l.label === "Total games");
    if (!line) return { name: "total games", probability: 0.5, confidence: 0.5, weight: 1.0 };
    const pOver = line.values.filter((v) => v > line.threshold).length / line.values.length;
    return {
      name: "total games",
      probability: pOver,
      confidence: Math.max(pOver, 1 - pOver),
      weight: 1.0,
    };
  }
}

/**
 * Total points expert: predicts over/under on total points.
 */
export class TennisTotalPointsExpert {
  predict(a: ReturnType<typeof analyze>, bestOf: number): TennisExpertPrediction {
    const line = a.lines.find((l) => l.label === "Total points");
    if (!line) return { name: "total points", probability: 0.5, confidence: 0.5, weight: 1.0 };
    const pOver = line.values.filter((v) => v > line.threshold).length / line.values.length;
    return {
      name: "total points",
      probability: pOver,
      confidence: Math.max(pOver, 1 - pOver),
      weight: 1.0,
    };
  }
}

/**
 * Player stat experts: predict per-player aces, DFs, breaks.
 */
export class TennisPlayerStatsExpert {
  predict(a: ReturnType<typeof analyze>): TennisExpertPrediction[] {
    const results: TennisExpertPrediction[] = [];
    const statTypes = ["aces", "double faults", "breaks"];
    for (const type of statTypes) {
      const lines = a.lines.filter((l) => l.label.endsWith(type) && !l.label.startsWith("Total"));
      for (const l of lines) {
        const pOver = l.values.filter((v) => v > l.threshold).length / l.values.length;
        results.push({
          name: l.label,
          probability: pOver,
          confidence: Math.max(pOver, 1 - pOver),
          weight: 1.0,
        });
      }
    }
    return results;
  }
}

/**
 * Run all tennis experts and combine results.
 */
export function runTennisExperts(
  game: Game,
  feed: Game[],
  now: number,
  scenario: number,
  trials = 100,
  snapshot?: any,
): TennisExpertResult {
  const a = analyze(game, feed, now, scenario, undefined, trials, snapshot);
  const bestOf = game.bestOf || 3;

  const winner = new TennisWinnerExpert().predict(a);
  const decidingSet = new TennisDecidingSetExpert().predict(a);
  const tieBreak = new TennisTieBreakExpert().predict(a);
  const totalGames = new TennisTotalGamesExpert().predict(a, bestOf);
  const totalPoints = new TennisTotalPointsExpert().predict(a, bestOf);
  const playerStats = new TennisPlayerStatsExpert().predict(a);

  const all = [winner, decidingSet, tieBreak, totalGames, totalPoints, ...playerStats];

  return {
    winner,
    decidingSet,
    tieBreak,
    totalGames,
    totalPoints,
    playerAces: playerStats.filter((p) => p.name.includes("aces")),
    playerDoubleFaults: playerStats.filter((p) => p.name.includes("double faults")),
    playerBreaks: playerStats.filter((p) => p.name.includes("breaks")),
    all,
  };
}
