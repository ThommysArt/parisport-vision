// Fixed thresholds make low coverage visible alongside conditional accuracy.
// A match contributes once per qualifying threshold. Wilson intervals describe
// sampling uncertainty only, ignoring dependence across fixtures and seasons.
export function confidenceReport(
  rows: { probabilities: number[]; outcome: number }[],
) {
  const forecasts = rows.map(({ probabilities, outcome }) => {
    if (
      !Number.isInteger(outcome) ||
      outcome < 0 ||
      outcome >= probabilities.length ||
      probabilities.some((p) => !(p >= 0 && p <= 1)) ||
      Math.abs(probabilities.reduce((s, p) => s + p, 0) - 1) > 1e-6
    )
      throw Error("Invalid settled forecast");
    const probability = Math.max(...probabilities);
    return {
      probability,
      hit: Number(probabilities.indexOf(probability) === outcome),
    };
  });
  return [0, 0.6, 0.7, 0.8, 0.9, 0.95].map((threshold) => {
    const sample = forecasts.filter((r) => r.probability >= threshold);
    const n = sample.length;
    const coverage = n / (rows.length || 1);
    if (!n)
      return {
        threshold,
        n,
        coverage,
        accuracy: null,
        mean: null,
        interval95: null,
      };
    const accuracy = sample.reduce((s, r) => s + r.hit, 0) / n;
    const mean = sample.reduce((s, r) => s + r.probability, 0) / n;
    const z = 1.96,
      denominator = 1 + (z * z) / n;
    const center = (accuracy + (z * z) / (2 * n)) / denominator;
    const width =
      (z * Math.sqrt((accuracy * (1 - accuracy)) / n + (z * z) / (4 * n * n))) /
      denominator;
    return {
      threshold,
      n,
      coverage,
      accuracy,
      mean,
      interval95: [Math.max(0, center - width), Math.min(1, center + width)],
    };
  });
}
