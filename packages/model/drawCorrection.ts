// Draw correction: adjust result probabilities to better predict draws.
//
// The Poisson model with team ratings rarely predicts draws as the most
// likely outcome because the scoring gap between teams makes one side
// more likely to win. This module adjusts the probabilities based on
// the scoring gap and other factors.
//
// Key insight from error analysis:
// - 106 draws (32.72% of matches) were all missed
// - Forcing draws when scoring gap < 0.3 improved accuracy by 3.7%
// - Draw scoring gaps overlap with non-draw gaps, so a simple threshold
//   is not perfect but helps significantly

export type ResultProbabilities = [number, number, number]; // [home, draw, away]

/**
 * Adjust result probabilities to favor draws when the scoring gap is small.
 *
 * @param result - [P(home), P(draw), P(away)]
 * @param homeRate - Expected home goals
 * @param awayRate - Expected away goals
 * @param threshold - Scoring gap threshold below which to boost draws (default 0.3)
 * @param strength - How much to boost draws (0-1, default 0.5)
 * @returns Adjusted [P(home), P(draw), P(away)]
 */
export function adjustForDraws(
  result: ResultProbabilities,
  homeRate: number,
  awayRate: number,
  threshold = 0.3,
  strength = 0.5,
): ResultProbabilities {
  const gap = Math.abs(homeRate - awayRate);

  // If the gap is large, don't adjust
  if (gap >= threshold) return result;

  // Calculate how close the match is (0 = very close, 1 = at threshold)
  const closeness = 1 - gap / threshold;

  // Boost draw probability proportionally to closeness and strength
  const drawBoost = closeness * strength;

  // Take probability mass from the more likely outcome
  const [home, draw, away] = result;
  const maxWin = Math.max(home, away);
  const takeFromHome = home >= away;

  const newDraw = draw + drawBoost * maxWin * 0.3;
  const newMaxWin = maxWin * (1 - drawBoost * 0.3);
  const newMinWin = Math.min(home, away);

  // Normalize
  const total = newMaxWin + newDraw + newMinWin;
  const normalizedMaxWin = newMaxWin / total;
  const normalizedDraw = newDraw / total;
  const normalizedMinWin = newMinWin / total;

  return takeFromHome
    ? [normalizedMaxWin, normalizedDraw, normalizedMinWin]
    : [normalizedMinWin, normalizedDraw, normalizedMaxWin];
}

/**
 * Alternative approach: blend the result probabilities with a "draw prior"
 * based on historical draw frequency.
 *
 * @param result - [P(home), P(draw), P(away)]
 * @param drawPrior - Historical draw frequency (e.g., 0.25 for football)
 * @param weight - Weight for the draw prior (0-1)
 * @returns Adjusted probabilities
 */
export function blendWithDrawPrior(
  result: ResultProbabilities,
  drawPrior = 0.25,
  weight = 0.2,
): ResultProbabilities {
  const [home, draw, away] = result;

  // Blend with a uniform-ish prior that favors draws
  const prior: ResultProbabilities = [
    (1 - drawPrior) / 2,
    drawPrior,
    (1 - drawPrior) / 2,
  ];

  const blended: ResultProbabilities = [
    home * (1 - weight) + prior[0] * weight,
    draw * (1 - weight) + prior[1] * weight,
    away * (1 - weight) + prior[2] * weight,
  ];

  // Renormalize
  const sum = blended[0] + blended[1] + blended[2];
  return [blended[0] / sum, blended[1] / sum, blended[2] / sum];
}

/**
 * Learn the optimal draw adjustment parameters from historical data.
 *
 * @param samples - Array of { result, homeRate, awayRate, actual }
 * @returns Optimal { threshold, strength, drawPrior, weight }
 */
export function learnDrawAdjustment(samples: {
  result: ResultProbabilities;
  homeRate: number;
  awayRate: number;
  actual: number;
}[]): { threshold: number; strength: number; drawPrior: number; weight: number } {
  let bestParams = { threshold: 0.3, strength: 0.5, drawPrior: 0.25, weight: 0.2 };
  let bestAccuracy = 0;

  // Grid search
  for (const threshold of [0.1, 0.2, 0.3, 0.4, 0.5]) {
    for (const strength of [0.3, 0.5, 0.7, 0.9]) {
      for (const drawPrior of [0.2, 0.25, 0.3]) {
        for (const weight of [0.1, 0.2, 0.3]) {
          let correct = 0;

          for (const s of samples) {
            let adjusted = adjustForDraws(
              s.result,
              s.homeRate,
              s.awayRate,
              threshold,
              strength,
            );
            adjusted = blendWithDrawPrior(adjusted, drawPrior, weight);

            const pick = adjusted.indexOf(Math.max(...adjusted));
            if (pick === s.actual) correct++;
          }

          const accuracy = correct / samples.length;
          if (accuracy > bestAccuracy) {
            bestAccuracy = accuracy;
            bestParams = { threshold, strength, drawPrior, weight };
          }
        }
      }
    }
  }

  return bestParams;
}
