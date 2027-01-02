// One entry per predeclared question. For counts p is P(actual > line).
// For binary events p is P(yes), for a result vector actual is the class index.
export type EventTest = {
  key: string;
  p?: number | number[];
  actual?: number;
  line?: number;
  mean?: number;
};

export const eventCoverage = 85;

export function confidence(event: EventTest) {
  const p = event.p;
  if (p == null) return -1;
  const values = Array.isArray(p) ? p : [p, 1 - p];
  if (
    values.length < 2 ||
    values.some((v) => !Number.isFinite(v) || v < 0 || v > 1) ||
    Math.abs(values.reduce((a, b) => a + b, 0) - 1) > 1e-6
  )
    throw Error("Invalid event probabilities");
  return Math.max(...values);
}

// Select before reading actuals. Missing observations cannot promote a
// lower-ranked choice, and neither missing prices nor voids earn a hit.
export function eventReport(events: EventTest[]) {
  const ranked = events
    .map((event) => ({ event, score: confidence(event) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score);
  const required = Math.ceil((events.length * eventCoverage) / 100);
  let hits = 0,
    settled = 0,
    longestAt95 = 0,
    error = 0,
    counts = 0,
    exact = 0,
    brier = 0;
  let signedError = 0,
    falsePositive = 0,
    falseNegative = 0,
    confident = 0,
    confidentHits = 0;
  let positives = 0,
    negatives = 0;
  let selectedHits = 0,
    selectedSettled = 0;
  let verifiedHits = 0,
    prefix = 0;
  for (const [i, { event, score }] of ranked.entries()) {
    const { actual, line, mean, p } = event;
    if (actual == null) continue;
    if (
      !Number.isInteger(actual) ||
      actual < 0 ||
      (line != null && (!Number.isFinite(line) || line % 1 !== 0.5)) ||
      (line == null && actual >= (Array.isArray(p) ? p.length : 2))
    )
      throw Error("Invalid event observation");
    const hit = Array.isArray(p)
      ? p.indexOf(score) === actual
      : p! >= 0.5 === (line == null ? actual === 1 : actual > line);
    if (score >= 0.95) {
      confident++;
      confidentHits += Number(hit);
    }
    if (!Array.isArray(p)) {
      if (actual > (line ?? 0)) positives++;
      else negatives++;
      if (!hit) {
        if (p! >= 0.5) falsePositive++;
        else falseNegative++;
      }
    }
    settled++;
    hits += Number(hit);
    brier += (score - Number(hit)) ** 2;
    if (mean != null) {
      if (!Number.isFinite(mean)) throw Error("Invalid event mean");
      error += Math.abs(mean - actual);
      signedError += mean - actual;
      exact += Number(Math.round(mean) === actual);
      counts++;
    }
    if (i < required) {
      selectedHits = hits;
      selectedSettled = settled;
    }
    if (settled <= required) {
      verifiedHits = hits;
      prefix = i + 1;
    }
    if (20 * hits >= 19 * settled) longestAt95 = settled;
  }
  const sameCount = counts > 0 && events.every((x) => x.key === events[0].key);
  return {
    falsePositive,
    falseNegative,
    binary:
      settled && positives + negatives === settled
        ? {
            positives,
            negatives,
            detected: positives - falseNegative,
            recall: positives ? 1 - falseNegative / positives : null,
            specificity: negatives ? 1 - falsePositive / negatives : null,
            majorityHits: Math.max(positives, negatives),
          }
        : undefined,
    confident,
    confidentHits,
    roundedHits: sameCount ? exact : null,
    bias: sameCount ? signedError / counts : null,
    tests: events.length,
    issued: ranked.length,
    settled,
    hits,
    required,
    selectedHits,
    selectedSettled,
    accuracy: selectedSettled ? selectedHits / selectedSettled : null,
    // The full ranking may need more than 85% issued to verify 85%.
    verified:
      settled >= required && required
        ? { prefix, hits: verifiedHits, accuracy: verifiedHits / required }
        : null,
    mae: sameCount ? error / counts : null,
    brier: settled ? brier / settled : null,
    longestAt95,
    reached: required > 0 && longestAt95 >= required,
  };
}

export type GoalForecast = {
  goals: number[];
  both: number;
  home: number;
  away: number;
};

export function goalEvents(
  model?: GoalForecast,
  score?: number[],
): EventTest[] {
  const total = score && score[0] + score[1];
  return [
    ...[0, 1, 2, 3, 4].map((i) => ({
      key: "Goals " + (i + 0.5),
      line: i + 0.5,
      p: model?.goals[i],
      actual: total,
      mean: model && model.home + model.away,
    })),
    {
      key: "Both teams score",
      p: model?.both,
      actual: score && Number(score[0] > 0 && score[1] > 0),
    },
  ];
}

// Conditional on an appearance. Shrink short histories, then adjust for the
// strength of the opposing defence via the team's pre-match goal rate.
export function playerEvents(
  stats:
    | {
        games: number;
        goals: number;
        assists: number;
        shots?: number;
        onTarget?: number;
      }
    | undefined,
  rate: number | undefined,
): EventTest[] {
  const inputs = [
    ["goals", 0.5, stats?.goals, 0.23],
    ["assists", 0.5, stats?.assists, 0.12],
    ["shots", 1.5, stats?.shots, 1.8],
    ["shots on target", 0.5, stats?.onTarget, 0.65],
  ] as const;
  return inputs.map(([label, line, count, prior], i) => {
    const key = "player " + label;
    if (!stats?.games || count == null || !rate) return { key, line };
    const mean =
      ((count + 8 * prior) / (stats.games + 8)) *
      (rate / 1.4) ** (i < 2 ? 0.65 : 0.35);
    // Assisting depends on both creation and a teammate's conversion.
    // Mix over a Gamma-distributed match rate (shape 3, scale mean/3).
    // This leaves the count mean intact while allowing more zero games.
    const p =
      label === "assists"
        ? 1 - (1 + mean / 3) ** -3
        : 1 - Math.exp(-mean) * (line === 1.5 ? 1 + mean : 1);
    return { key, line, mean, p };
  });
}
