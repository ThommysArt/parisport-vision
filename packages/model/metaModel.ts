// Expert meta-model: combines predictions from multiple experts.
// Learns optimal weights from historical data.

import type { ExpertPrediction } from "./expertSystem.ts";

export type ExpertInput = {
  name: string;
  probabilities: number[];
  confidence: number;
};

export type MetaPrediction = {
  probabilities: number[];
  confidence: number;
  pick: number;
  expertWeights: Record<string, number>;
};

/**
 * Meta-model that combines predictions from multiple experts.
 * Uses learned weights to determine how much to trust each expert.
 */
export class ExpertMetaModel {
  private weights: Map<string, number> = new Map();
  private trained = false;

  constructor() {
    // Default equal weights
    this.weights.set("winner", 1.0);
    this.weights.set("total_goals", 1.0);
    this.weights.set("btts", 1.0);
    this.weights.set("exact_score", 1.0);
  }

  /**
   * Set the weight for a specific expert.
   */
  setWeight(expertName: string, weight: number): void {
    this.weights.set(expertName, Math.max(0, Math.min(1, weight)));
  }

  /**
   * Get the weight for a specific expert.
   */
  getWeight(expertName: string): number {
    return this.weights.get(expertName) ?? 0.5;
  }

  /**
   * Train the meta-model from historical data.
   * For each expert, finds the weight that maximizes accuracy.
   *
   * @param samples - Array of { expertName, predicted, actual } where
   *   predicted is the probability (0-1) and actual is 0 or 1
   */
  train(samples: { expertName: string; predicted: number; actual: number }[]): void {
    const byExpert: Map<string, { predicted: number[]; actual: number[] }> = new Map();

    for (const s of samples) {
      if (!byExpert.has(s.expertName)) {
        byExpert.set(s.expertName, { predicted: [], actual: [] });
      }
      byExpert.get(s.expertName)!.predicted.push(s.predicted);
      byExpert.get(s.expertName)!.actual.push(s.actual);
    }

    for (const [expertName, data] of byExpert) {
      if (data.predicted.length < 10) continue; // Need enough samples

      let bestWeight = 0.5;
      let bestScore = -Infinity;

      // Grid search over weights
      for (let w = 0; w <= 1; w += 0.05) {
        let correct = 0;
        let logLoss = 0;

        for (let i = 0; i < data.predicted.length; i++) {
          // Adjust prediction using weight
          const adjusted = data.predicted[i] * w + 0.5 * (1 - w);
          const pick = adjusted > 0.5 ? 1 : 0;
          if (pick === data.actual[i]) correct++;

          const p = data.actual[i] === 1 ? adjusted : 1 - adjusted;
          logLoss -= Math.log(Math.max(1e-12, p));
        }

        const accuracy = correct / data.predicted.length;
        const avgLogLoss = logLoss / data.predicted.length;
        // Score: accuracy - 0.1 * logLoss (balance accuracy and calibration)
        const score = accuracy - 0.1 * avgLogLoss;

        if (score > bestScore) {
          bestScore = score;
          bestWeight = w;
        }
      }

      this.weights.set(expertName, bestWeight);
    }

    this.trained = true;
  }

  /**
   * Combine predictions from multiple experts.
   * Uses log-odds space for combination.
   */
  combine(inputs: ExpertInput[]): MetaPrediction {
    if (inputs.length === 0) {
      return {
        probabilities: [0.5, 0.5],
        confidence: 0.5,
        pick: 0,
        expertWeights: {},
      };
    }

    // For binary predictions (2 outcomes)
    if (inputs[0].probabilities.length === 2) {
      let totalWeight = 0;
      let weightedLogit = 0;
      const expertWeights: Record<string, number> = {};

      for (const input of inputs) {
        const weight = this.getWeight(input.name);
        expertWeights[input.name] = weight;
        totalWeight += weight;

        const p = input.probabilities[1]; // P(outcome = 1)
        const logit = p <= 0 ? -10 : p >= 1 ? 10 : Math.log(p / (1 - p));
        weightedLogit += weight * logit;
      }

      if (totalWeight === 0) totalWeight = 1;
      const avgLogit = weightedLogit / totalWeight;
      const combinedP = 1 / (1 + Math.exp(-avgLogit));
      const probabilities = [1 - combinedP, combinedP];
      const pick = combinedP > 0.5 ? 1 : 0;

      return {
        probabilities,
        confidence: Math.max(combinedP, 1 - combinedP),
        pick,
        expertWeights,
      };
    }

    // For multi-class predictions (3+ outcomes)
    const numOutcomes = inputs[0].probabilities.length;
    const combined = new Array(numOutcomes).fill(0);
    let totalWeight = 0;
    const expertWeights: Record<string, number> = {};

    for (const input of inputs) {
      const weight = this.getWeight(input.name);
      expertWeights[input.name] = weight;
      totalWeight += weight;

      for (let i = 0; i < numOutcomes; i++) {
        combined[i] += weight * input.probabilities[i];
      }
    }

    if (totalWeight === 0) totalWeight = 1;
    for (let i = 0; i < numOutcomes; i++) {
      combined[i] /= totalWeight;
    }

    // Normalize
    const sum = combined.reduce((a, b) => a + b, 0);
    const probabilities = combined.map((p) => p / sum);
    const pick = probabilities.indexOf(Math.max(...probabilities));

    return {
      probabilities,
      confidence: Math.max(...probabilities),
      pick,
      expertWeights,
    };
  }

  /**
   * Check if the meta-model has been trained.
   */
  isTrained(): boolean {
    return this.trained;
  }

  /**
   * Get all current weights.
   */
  getWeights(): Record<string, number> {
    const result: Record<string, number> = {};
    for (const [name, weight] of this.weights) {
      result[name] = weight;
    }
    return result;
  }
}

/**
 * Factory: create a meta-model.
 */
export function createMetaModel(): ExpertMetaModel {
  return new ExpertMetaModel();
}

/**
 * Evaluate meta-model predictions against actual outcomes.
 */
export function evaluateMetaPrediction(
  prediction: MetaPrediction,
  actual: number,
): { correct: boolean; logLoss: number; brier: number } {
  const pick = prediction.pick;
  const correct = pick === actual;
  const p = prediction.probabilities[actual];
  const logLoss = -Math.log(Math.max(1e-12, p));
  const brier = (prediction.probabilities[actual] - 1) ** 2 +
    prediction.probabilities.filter((_, i) => i !== actual).reduce((s, p) => s + p * p, 0);

  return { correct, logLoss, brier };
}
