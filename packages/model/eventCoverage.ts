// Event-level accuracy measurement.
//
// The original coverageReport measures only the match winner: for each match,
// it takes the highest-probability outcome and checks whether it matches the
// actual result. This module generalizes that idea to individual events.
//
// A single match can produce many predictions:
//   - Football: winner/draw/loss, total goals over/under, both teams to score,
//     exact score, player scorer
//   - NBA: winner, total points over/under, team points, player points,
//     threes, assists
//   - Tennis: winner, total games over/under, set scores, aces, double faults
//
// Each prediction is an "event" with its own probability distribution and
// actual outcome. We rank all events by confidence (max probability) and
// measure how many of the top-ranked events were predicted correctly.

export type EventPrediction = {
  /** Human-readable label, e.g. "winner", "total goals over 2.5", "LeBron points over 25.5" */
  label: string;
  /** Probability distribution over possible outcomes. Must sum to 1. */
  probabilities: number[];
  /** Index of the actual outcome in the probabilities array. */
  outcome: number;
  /** Optional category for grouping (e.g. "winner", "total", "player stats"). */
  category?: string;
  /** Optional sport identifier (e.g. "football", "NBA", "ATP", "WTA"). */
  sport?: string;
};

export type EventCoverageSummary = {
  n: number;
  hits: number;
  accuracy: number | null;
  meanConfidence: number | null;
  coverage: number;
  byCategory: Record<
    string,
    { n: number; hits: number; accuracy: number | null }
  >;
  bySport: Record<
    string,
    { n: number; hits: number; accuracy: number | null }
  >;
};

export type EventCoverageReport = {
  total: number;
  atLevels: (EventCoverageSummary & { coverage: number })[];
  all: EventCoverageSummary;
  target: {
    accuracy: number;
    coverage: number;
    reached: boolean;
    shortfall: number | null;
  };
};

/**
 * Validate and normalize an event prediction.
 * Throws if the probabilities are invalid.
 */
function normalizeEvent(event: EventPrediction) {
  const { probabilities: p, outcome, label } = event;
  if (!Array.isArray(p) || p.length < 2)
    throw Error(`Event "${label}" must have at least 2 outcomes`);
  if (!Number.isInteger(outcome) || outcome < 0 || outcome >= p.length)
    throw Error(`Event "${label}" has invalid outcome index ${outcome}`);
  if (p.some((v) => !Number.isFinite(v) || v < 0 || v > 1))
    throw Error(`Event "${label}" has invalid probabilities`);
  const sum = p.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - 1) > 1e-6)
    throw Error(`Event "${label}" probabilities sum to ${sum}, expected 1`);
  const confidence = Math.max(...p);
  const pick = p.indexOf(confidence);
  return {
    ...event,
    confidence,
    pick,
    hit: pick === outcome,
  };
}

/**
 * Score event-level predictions at a given coverage level.
 * Ranks all events by confidence, takes the top `coverage` fraction,
 * and measures accuracy.
 */
function scoreEvents(
  events: ReturnType<typeof normalizeEvent>[],
  totalEvents: number,
  coverageFraction: number,
): EventCoverageSummary {
  const required = Math.ceil(totalEvents * coverageFraction);
  const sorted = [...events].sort((a, b) => b.confidence - a.confidence);
  const selected = sorted.slice(0, required);

  const hits = selected.filter((e) => e.hit).length;
  const meanConfidence = selected.length
    ? selected.reduce((s, e) => s + e.confidence, 0) / selected.length
    : null;

  // Group by category
  const byCategory: Record<
    string,
    { n: number; hits: number; accuracy: number | null }
  > = {};
  for (const e of selected) {
    const cat = e.category ?? "other";
    if (!byCategory[cat]) byCategory[cat] = { n: 0, hits: 0, accuracy: null };
    byCategory[cat].n++;
    byCategory[cat].hits += Number(e.hit);
  }
  for (const cat of Object.keys(byCategory)) {
    byCategory[cat].accuracy = byCategory[cat].n
      ? byCategory[cat].hits / byCategory[cat].n
      : null;
  }

  // Group by sport
  const bySport: Record<
    string,
    { n: number; hits: number; accuracy: number | null }
  > = {};
  for (const e of selected) {
    const sport = e.sport ?? "unknown";
    if (!bySport[sport]) bySport[sport] = { n: 0, hits: 0, accuracy: null };
    bySport[sport].n++;
    bySport[sport].hits += Number(e.hit);
  }
  for (const sport of Object.keys(bySport)) {
    bySport[sport].accuracy = bySport[sport].n
      ? bySport[sport].hits / bySport[sport].n
      : null;
  }

  return {
    n: selected.length,
    hits,
    accuracy: selected.length ? hits / selected.length : null,
    meanConfidence,
    coverage: totalEvents ? selected.length / totalEvents : 0,
    byCategory,
    bySport,
  };
}

/**
 * Compute event-level coverage report.
 *
 * @param events - All event predictions across all matches
 * @param coverageLevels - Coverage fractions to evaluate (e.g. [0.7, 0.8, 0.85])
 * @returns Report with accuracy at each coverage level
 */
export function eventCoverageReport(
  events: EventPrediction[],
  coverageLevels: number[] = [0.7, 0.8, 0.85],
): EventCoverageReport {
  const normalized = events.map(normalizeEvent);
  const total = normalized.length;

  const atLevels = coverageLevels.map((level) => ({
    coverage: level,
    ...scoreEvents(normalized, total, level),
  }));

  // Also compute "all events" (100% coverage)
  const all = scoreEvents(normalized, total, 1.0);

  // Find the target: 95% accuracy at 85% coverage
  const target85 = atLevels.find((l) => Math.abs(l.coverage - 0.85) < 1e-9);

  return {
    total,
    atLevels,
    all,
    // The user's target: 95% accuracy at 85% coverage
    target: {
      accuracy: 0.95,
      coverage: 0.85,
      reached:
        target85 !== undefined &&
        target85.accuracy !== null &&
        target85.accuracy >= 0.95 &&
        target85.n >= Math.ceil(total * 0.85),
      shortfall:
        target85 && target85.accuracy !== null
          ? Math.max(0, Math.ceil(total * 0.85 * 0.95) - target85.hits)
          : null,
    },
  };
}

/**
 * Helper to create a winner event from match probabilities.
 * For football: [home, draw, away]
 * For NBA/Tennis: [player1, player2]
 */
export function winnerEvent(
  label: string,
  probabilities: number[],
  outcome: number,
  sport?: string,
): EventPrediction {
  return {
    label,
    probabilities,
    outcome,
    category: "winner",
    sport,
  };
}

/**
 * Helper to create an over/under event.
 * For example, "total goals over 2.5" would have:
 *   pOver = probability that total goals > 2.5
 *   actualOver = whether total goals actually > 2.5
 */
export function overUnderEvent(
  label: string,
  pOver: number,
  actualOver: boolean,
  sport?: string,
  category = "total",
): EventPrediction {
  return {
    label,
    probabilities: [1 - pOver, pOver],
    outcome: actualOver ? 1 : 0,
    category,
    sport,
  };
}

/**
 * Helper to create a binary event (yes/no prediction).
 * For example, "both teams to score" or "player X scores".
 */
export function binaryEvent(
  label: string,
  pYes: number,
  actualYes: boolean,
  sport?: string,
  category = "binary",
): EventPrediction {
  return {
    label,
    probabilities: [1 - pYes, pYes],
    outcome: actualYes ? 1 : 0,
    category,
    sport,
  };
}

/**
 * Helper to create a multi-class event (e.g., exact score, set score).
 */
export function multiClassEvent(
  label: string,
  probabilities: number[],
  outcome: number,
  sport?: string,
  category = "multi",
): EventPrediction {
  return {
    label,
    probabilities,
    outcome,
    category,
    sport,
  };
}
