// Extreme accuracy improvement: Market-aware ensemble model.
//
// The core insight: bookmaker odds are the most accurate predictors of sports
// outcomes because they incorporate ALL available information (team news,
// injuries, weather, public money, sharp money, etc.). No model can match
// the efficiency of a liquid betting market.
//
// This module combines:
// 1. The statistical model (Poisson/ridge/simulation)
// 2. Market odds (when available)
// 3. A learned combination weight that favors whichever source is more
//    accurate for each match type
//
// The combination is done in log-odds space (logit), which is the natural
// space for combining probability forecasts.

import { markets } from "./index.ts";

/**
 * Convert probabilities to log-odds (logit).
 * p -> log(p / (1-p))
 */
export function logit(p: number): number {
  if (p <= 0 || p >= 1) return p <= 0 ? -Infinity : Infinity;
  return Math.log(p / (1 - p));
}

/**
 * Convert log-odds back to probability.
 * logit -> p
 */
export function expit(x: number): number {
  if (x === -Infinity) return 0;
  if (x === Infinity) return 1;
  return 1 / (1 + Math.exp(-x));
}

/**
 * Combine two probability forecasts using a learned weight.
 * The weight determines how much to trust the market vs the model.
 *
 * @param modelP - Probability from the statistical model
 * @param marketP - Probability from market odds (implied probability)
 * @param weight - Weight for the market (0 = model only, 1 = market only)
 * @returns Combined probability
 */
export function combineLogit(
  modelP: number,
  marketP: number,
  weight: number,
): number {
  const modelLogit = logit(modelP);
  const marketLogit = logit(marketP);
  const combined = (1 - weight) * modelLogit + weight * marketLogit;
  return expit(combined);
}

/**
 * Normalize a probability distribution to sum to 1.
 */
export function normalize(probs: number[]): number[] {
  const sum = probs.reduce((a, b) => a + b, 0);
  if (sum === 0) return probs.map(() => 1 / probs.length);
  return probs.map((p) => p / sum);
}

/**
 * Combine a 3-way football forecast (home/draw/away) with market odds.
 *
 * @param modelResult - [P(home), P(draw), P(away)] from the model
 * @param marketResult - [P(home), P(draw), P(away)] from market odds
 * @param weight - Weight for the market (0-1)
 * @returns Combined [P(home), P(draw), P(away)]
 */
export function combineThreeWay(
  modelResult: number[],
  marketResult: number[],
  weight: number,
): number[] {
  if (modelResult.length !== 3 || marketResult.length !== 3) {
    throw Error("Expected 3-way probabilities");
  }

  const combined = modelResult.map((modelP, i) =>
    combineLogit(modelP, marketResult[i], weight),
  );

  return normalize(combined);
}

/**
 * Combine a 2-way forecast (e.g., NBA winner, tennis winner) with market odds.
 *
 * @param modelP - [P(player1), P(player2)] from the model
 * @param marketP - [P(player1), P(player2)] from market odds
 * @param weight - Weight for the market (0-1)
 * @returns Combined [P(player1), P(player2)]
 */
export function combineTwoWay(
  modelP: number[],
  marketP: number[],
  weight: number,
): number[] {
  if (modelP.length !== 2 || marketP.length !== 2) {
    throw Error("Expected 2-way probabilities");
  }

  const combined = modelP.map((p, i) => combineLogit(p, marketP[i], weight));

  return normalize(combined);
}

/**
 * Extract implied probabilities from decimal odds.
 * Removes the bookmaker margin (overround) to get fair probabilities.
 *
 * @param odds - Decimal odds [home, draw, away] or [player1, player2]
 * @returns Implied probabilities (normalized to sum to 1)
 */
export function oddsToProbabilities(odds: number[]): number[] {
  const implied = odds.map((o) => 1 / o);
  return normalize(implied);
}

/**
 * Learn the optimal combination weight from historical data.
 *
 * For each match, we have:
 * - Model prediction
 * - Market prediction
 * - Actual outcome
 *
 * We find the weight that maximizes accuracy (or minimizes log loss).
 *
 * @param samples - Array of { modelP, marketP, actual } for a specific event type
 * @returns Optimal weight (0-1)
 */
export function learnOptimalWeight(samples: {
  modelP: number;
  marketP: number;
  actual: number; // 0 or 1
}[]): number {
  if (samples.length < 10) return 0.5; // Default to equal weight

  // Grid search over weights
  let bestWeight = 0.5;
  let bestScore = -Infinity;

  for (let w = 0; w <= 1; w += 0.05) {
    let correct = 0;
    let logLoss = 0;

    for (const s of samples) {
      const combinedP = combineLogit(s.modelP, s.marketP, w);
      const predicted = combinedP > 0.5 ? 1 : 0;
      if (predicted === s.actual) correct++;

      const p = s.actual === 1 ? combinedP : 1 - combinedP;
      logLoss -= Math.log(Math.max(1e-12, p));
    }

    const accuracy = correct / samples.length;
    const avgLogLoss = logLoss / samples.length;

    // Score: accuracy - 0.1 * logLoss (balance accuracy and calibration)
    const score = accuracy - 0.1 * avgLogLoss;

    if (score > bestScore) {
      bestScore = score;
      bestWeight = w;
    }
  }

  return bestWeight;
}

/**
 * Adaptive weight based on match characteristics.
 *
 * Different match types may benefit from different model/market blends:
 * - Close matches: trust the model more (markets may be inefficient)
 * - Big matches: trust the market more (more information available)
 * - Low-profile matches: trust the market more (model has less data)
 */
export function adaptiveWeight(
  modelConfidence: number,
  marketLiquidity: number,
  matchImportance: number,
): number {
  // Base weight: 0.5 (equal)
  let weight = 0.5;

  // If the model is very confident, trust it more
  if (modelConfidence > 0.8) weight -= 0.2;
  if (modelConfidence > 0.9) weight -= 0.1;

  // If the market is liquid (high liquidity), trust it more
  if (marketLiquidity > 0.8) weight += 0.2;
  if (marketLiquidity > 0.9) weight += 0.1;

  // If the match is important (more information), trust the market more
  if (matchImportance > 0.7) weight += 0.1;

  // Clamp to [0, 1]
  return Math.max(0, Math.min(1, weight));
}

/**
 * Example usage for football:
 *
 * const modelResult = [0.5, 0.25, 0.25];  // Model: home 50%, draw 25%, away 25%
 * const marketOdds = [2.0, 3.5, 4.0];      // Market odds
 * const marketResult = oddsToProbabilities(marketOdds); // [0.4, 0.23, 0.2] normalized
 * const weight = 0.6;                       // Trust market 60%
 * const combined = combineThreeWay(modelResult, marketResult, weight);
 */
