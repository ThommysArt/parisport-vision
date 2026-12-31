// Comprehensive multi-expert architecture.
// Each prediction type has its own dedicated expert.
// Experts communicate through a meta-model.

import { markets, poisson } from "./index.ts";
import type { Row } from "./fit.ts";

// ============ TYPES ============

export type ExpertPrediction = {
  probabilities: number[];
  confidence: number;
  pick: number;
  label: string;
};

export type ExpertResult = {
  winner: ExpertPrediction;
  overUnder: ExpertPrediction[]; // [0.5, 1.5, 2.5, 3.5, 4.5]
  btts: ExpertPrediction;
  exactScores: { home: number; away: number; probability: number }[];
  homeGoals: { mean: number; distribution: number[] };
  awayGoals: { mean: number; distribution: number[] };
};

// ============ WINNER EXPERT ============

export class WinnerExpert {
  predict(homeRate: number, awayRate: number, dependence = 0): ExpertPrediction {
    const m = markets(homeRate, awayRate, dependence);
    const pick = m.result.indexOf(Math.max(...m.result));
    return {
      probabilities: m.result,
      confidence: Math.max(...m.result),
      pick,
      label: "winner",
    };
  }
}

// ============ TOTAL GOALS EXPERT ============

export class TotalGoalsExpert {
  predict(homeRate: number, awayRate: number): ExpertPrediction[] {
    const totalRate = homeRate + awayRate;
    const p = poisson(totalRate);
    const predictions: ExpertPrediction[] = [];
    const lines = [0.5, 1.5, 2.5, 3.5, 4.5];

    for (const threshold of lines) {
      let pOver = 0;
      for (let goals = Math.ceil(threshold); goals < p.length; goals++) {
        pOver += p[goals];
      }
      const pUnder = 1 - pOver;
      const probs = [pUnder, pOver];
      const pick = pOver > 0.5 ? 1 : 0;
      predictions.push({
        probabilities: probs,
        confidence: Math.max(pOver, pUnder),
        pick,
        label: `over_${threshold}`,
      });
    }

    return predictions;
  }
}

// ============ BOTH TEAMS TO SCORE EXPERT ============

export class BothTeamsExpert {
  predict(homeRate: number, awayRate: number): ExpertPrediction {
    const pHomeScore = 1 - Math.exp(-homeRate);
    const pAwayScore = 1 - Math.exp(-awayRate);
    const pBoth = pHomeScore * pAwayScore;
    const pNotBoth = 1 - pBoth;
    const probs = [pNotBoth, pBoth];
    const pick = pBoth > 0.5 ? 1 : 0;
    return {
      probabilities: probs,
      confidence: Math.max(pBoth, pNotBoth),
      pick,
      label: "btts",
    };
  }
}

// ============ EXACT SCORE EXPERT ============

export class ExactScoreExpert {
  predict(homeRate: number, awayRate: number, topN = 5): {
    scores: { home: number; away: number; probability: number }[];
  } {
    const h = poisson(homeRate);
    const a = poisson(awayRate);
    const scores: { home: number; away: number; probability: number }[] = [];

    for (let x = 0; x < h.length && x < 10; x++) {
      for (let y = 0; y < a.length && y < 10; y++) {
        scores.push({ home: x, away: y, probability: h[x] * a[y] });
      }
    }

    scores.sort((a, b) => b.probability - a.probability);
    return { scores: scores.slice(0, topN) };
  }
}

// ============ GOALS DISTRIBUTION EXPERT ============

export class GoalsDistributionExpert {
  predict(homeRate: number, awayRate: number): {
    home: { mean: number; distribution: number[] };
    away: { mean: number; distribution: number[] };
  } {
    return {
      home: { mean: homeRate, distribution: poisson(homeRate) },
      away: { mean: awayRate, distribution: poisson(awayRate) },
    };
  }
}

// ============ META-MODEL ============

export class ExpertMetaModel {
  private weights: Map<string, number> = new Map();

  constructor() {
    // Default equal weights
    this.weights.set("winner", 1.0);
    this.weights.set("total_goals", 1.0);
    this.weights.set("btts", 1.0);
    this.weights.set("exact_score", 1.0);
  }

  setWeight(expertName: string, weight: number) {
    this.weights.set(expertName, weight);
  }

  getWeight(expertName: string): number {
    return this.weights.get(expertName) ?? 0.5;
  }

  /**
   * Learn optimal weights from historical data.
   * For each expert, find the weight that maximizes accuracy.
   */
  learnFromHistory(samples: {
    expertName: string;
    predicted: number;
    actual: number;
  }[]): void {
    const byExpert: Map<string, { predicted: number[]; actual: number[] }> = new Map();

    for (const s of samples) {
      if (!byExpert.has(s.expertName)) {
        byExpert.set(s.expertName, { predicted: [], actual: [] });
      }
      byExpert.get(s.expertName)!.predicted.push(s.predicted);
      byExpert.get(s.expertName)!.actual.push(s.actual);
    }

    for (const [expertName, data] of byExpert) {
      // Find weight that maximizes accuracy
      let bestWeight = 0.5;
      let bestAccuracy = 0;

      for (let w = 0; w <= 1; w += 0.05) {
        let correct = 0;
        for (let i = 0; i < data.predicted.length; i++) {
          const adjusted = data.predicted[i] * w + 0.5 * (1 - w);
          const pick = adjusted > 0.5 ? 1 : 0;
          if (pick === data.actual[i]) correct++;
        }
        const accuracy = correct / data.predicted.length;
        if (accuracy > bestAccuracy) {
          bestAccuracy = accuracy;
          bestWeight = w;
        }
      }

      this.weights.set(expertName, bestWeight);
    }
  }
}

// ============ EXPERT COORDINATOR ============

export class ExpertCoordinator {
  private winnerExpert = new WinnerExpert();
  private totalExpert = new TotalGoalsExpert();
  private bttsExpert = new BothTeamsExpert();
  private exactExpert = new ExactScoreExpert();
  private goalsExpert = new GoalsDistributionExpert();
  private metaModel = new ExpertMetaModel();

  /**
   * Run all experts for a match.
   */
  runAll(
    homeRate: number,
    awayRate: number,
    dependence = 0,
  ): ExpertResult {
    const winner = this.winnerExpert.predict(homeRate, awayRate, dependence);
    const overUnder = this.totalExpert.predict(homeRate, awayRate);
    const btts = this.bttsExpert.predict(homeRate, awayRate);
    const exactScores = this.exactExpert.predict(homeRate, awayRate).scores;
    const goals = this.goalsExpert.predict(homeRate, awayRate);

    return {
      winner,
      overUnder,
      btts,
      exactScores,
      homeGoals: goals.home,
      awayGoals: goals.away,
    };
  }

  /**
   * Get the meta-model for weight learning.
   */
  getMetaModel(): ExpertMetaModel {
    return this.metaModel;
  }

  /**
   * Evaluate all expert predictions against actual outcomes.
   */
  evaluate(
    result: ExpertResult,
    actualHome: number,
    actualAway: number,
  ): {
    winnerCorrect: boolean;
    overUnderCorrect: boolean[];
    bttsCorrect: boolean;
    exactScoreRank: number;
  } {
    const actualTotal = actualHome + actualAway;
    const actualWinner = actualHome > actualAway ? 0 : actualHome === actualAway ? 1 : 2;
    const actualBtts = actualHome > 0 && actualAway > 0 ? 1 : 0;

    const winnerCorrect = result.winner.pick === actualWinner;

    const overUnderCorrect = result.overUnder.map((pred, line) => {
      const threshold = line + 0.5;
      const actualOver = actualTotal > threshold ? 1 : 0;
      return pred.pick === actualOver;
    });

    const bttsCorrect = result.btts.pick === actualBtts;

    const exactScoreRank = result.exactScores.findIndex(
      (s) => s.home === actualHome && s.away === actualAway,
    );

    return {
      winnerCorrect,
      overUnderCorrect,
      bttsCorrect,
      exactScoreRank: exactScoreRank >= 0 ? exactScoreRank + 1 : -1,
    };
  }
}

// ============ FACTORY ============

export function createCoordinator(): ExpertCoordinator {
  return new ExpertCoordinator();
}
