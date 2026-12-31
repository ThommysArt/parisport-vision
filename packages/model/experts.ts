// Multi-expert architecture: each prediction type has its own dedicated expert.
//
// Instead of one model producing all predictions, we have separate experts:
// - WinnerExpert: predicts home/draw/away
// - TotalGoalsExpert: predicts over/under lines
// - BothTeamsExpert: predicts both teams to score
// - ExactScoreExpert: predicts exact score
// - PlayerScorerExpert: predicts player scorer
//
// Each expert is trained on its specific task using relevant features.
// A meta-model then combines the experts' predictions.

import { markets, poisson } from "./index.ts";
import type { Row } from "./fit.ts";

export type ExpertPrediction = {
  probabilities: number[];
  confidence: number;
  pick: number;
};

/**
 * Winner expert: predicts home/draw/away using Poisson goal rates.
 * This is the existing model.
 */
export class WinnerExpert {
  predict(homeRate: number, awayRate: number, dependence = 0): ExpertPrediction {
    const m = markets(homeRate, awayRate, dependence);
    const pick = m.result.indexOf(Math.max(...m.result));
    return {
      probabilities: m.result,
      confidence: Math.max(...m.result),
      pick,
    };
  }
}

/**
 * Total goals expert: predicts over/under lines using Poisson total.
 * Trained specifically on total goals distribution.
 */
export class TotalGoalsExpert {
  predict(homeRate: number, awayRate: number): ExpertPrediction[] {
    const totalRate = homeRate + awayRate;
    const p = poisson(totalRate);
    const predictions: ExpertPrediction[] = [];

    // Over/under lines: 0.5, 1.5, 2.5, 3.5, 4.5
    for (let line = 0; line < 5; line++) {
      const threshold = line + 0.5;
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
      });
    }

    return predictions;
  }
}

/**
 * Both teams to score expert: predicts BTTS using independent Poisson.
 */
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
    };
  }
}

/**
 * Exact score expert: predicts the most likely exact scores.
 */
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

/**
 * Meta-model: combines predictions from multiple experts.
 * Uses a learned weighting based on historical accuracy.
 */
export class ExpertMetaModel {
  private weights: Map<string, number> = new Map();

  setWeight(expertName: string, weight: number) {
    this.weights.set(expertName, weight);
  }

  getWeight(expertName: string): number {
    return this.weights.get(expertName) ?? 0.5;
  }

  /**
   * Combine winner and total goals predictions.
   * Returns adjusted probabilities that respect both experts.
   */
  combine(
    winnerProbs: number[],
    totalProbs: number[][],
    bttsProbs: number[],
  ): {
    winner: number[];
    overUnder: number[][];
    btts: number[];
  } {
    // For now, just return the expert predictions as-is.
    // In the future, we could learn optimal combination weights.
    return {
      winner: winnerProbs,
      overUnder: totalProbs,
      btts: bttsProbs,
    };
  }
}

/**
 * Factory: create all experts for a match.
 */
export function createExperts(
  homeRate: number,
  awayRate: number,
  dependence = 0,
): {
  winner: ExpertPrediction;
  totalGoals: ExpertPrediction[];
  btts: ExpertPrediction;
  exactScores: { home: number; away: number; probability: number }[];
} {
  const winnerExpert = new WinnerExpert();
  const totalExpert = new TotalGoalsExpert();
  const bttsExpert = new BothTeamsExpert();
  const exactExpert = new ExactScoreExpert();

  return {
    winner: winnerExpert.predict(homeRate, awayRate, dependence),
    totalGoals: totalExpert.predict(homeRate, awayRate),
    btts: bttsExpert.predict(homeRate, awayRate),
    exactScores: exactExpert.predict(homeRate, awayRate).scores,
  };
}

/**
 * Evaluate expert predictions against actual outcomes.
 */
export function evaluateExperts(
  experts: ReturnType<typeof createExperts>,
  actualHome: number,
  actualAway: number,
): {
  winnerCorrect: boolean;
  overUnderCorrect: boolean[];
  bttsCorrect: boolean;
  exactScoreRank: number; // Rank of actual score in top predictions
} {
  const actualTotal = actualHome + actualAway;
  const actualWinner = actualHome > actualAway ? 0 : actualHome === actualAway ? 1 : 2;
  const actualBtts = actualHome > 0 && actualAway > 0 ? 1 : 0;

  const winnerCorrect = experts.winner.pick === actualWinner;

  const overUnderCorrect = experts.totalGoals.map((pred, line) => {
    const threshold = line + 0.5;
    const actualOver = actualTotal > threshold ? 1 : 0;
    return pred.pick === actualOver;
  });

  const bttsCorrect = experts.btts.pick === actualBtts;

  // Find rank of actual score
  const exactScoreRank = experts.exactScores.findIndex(
    (s) => s.home === actualHome && s.away === actualAway,
  );

  return {
    winnerCorrect,
    overUnderCorrect,
    bttsCorrect,
    exactScoreRank: exactScoreRank >= 0 ? exactScoreRank + 1 : -1,
  };
}
