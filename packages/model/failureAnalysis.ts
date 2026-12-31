// Failure analysis: identify patterns in prediction errors.
// After each match, determine which events were wrong and why.

import { confidence } from "../packages/model/events.ts";

export type FailureRecord = {
  tour: string;
  key: string;
  predicted: number;
  actual: number;
  line?: number;
  confidence: number;
  hit: boolean;
  season: number;
  history: number;
};

export type FailureAnalysis = {
  totalEvents: number;
  totalHits: number;
  accuracy: number;
  byConfidence: Record<string, { n: number; hits: number; accuracy: number }>;
  byEventType: Record<string, { n: number; hits: number; accuracy: number }>;
  bySeason: Record<string, { n: number; hits: number; accuracy: number }>;
  byHistory: Record<string, { n: number; hits: number; accuracy: number }>;
  worstEvents: { key: string; accuracy: number; n: number }[];
  bestEvents: { key: string; accuracy: number; n: number }[];
  calibrationBuckets: { range: string; n: number; avgConfidence: number; accuracy: number }[];
};

function bucketize(records: FailureRecord[]): FailureAnalysis {
  const byConfidence: Record<string, { n: number; hits: number }> = {};
  const byEventType: Record<string, { n: number; hits: number }> = {};
  const bySeason: Record<string, { n: number; hits: number }> = {};
  const byHistory: Record<string, { n: number; hits: number }> = {};
  const calibrationBuckets: Record<string, { n: number; confSum: number; hits: number }> = {};

  let totalHits = 0;

  for (const r of records) {
    totalHits += r.hit ? 1 : 0;

    // Confidence buckets
    const confBucket = r.confidence >= 0.9 ? "90-100" :
      r.confidence >= 0.8 ? "80-90" :
      r.confidence >= 0.7 ? "70-80" :
      r.confidence >= 0.6 ? "60-70" : "50-60";
    if (!byConfidence[confBucket]) byConfidence[confBucket] = { n: 0, hits: 0 };
    byConfidence[confBucket].n++;
    byConfidence[confBucket].hits += r.hit ? 1 : 0;

    // Event type
    if (!byEventType[r.key]) byEventType[r.key] = { n: 0, hits: 0 };
    byEventType[r.key].n++;
    byEventType[r.key].hits += r.hit ? 1 : 0;

    // Season
    const seasonKey = String(r.season);
    if (!bySeason[seasonKey]) bySeason[seasonKey] = { n: 0, hits: 0 };
    bySeason[seasonKey].n++;
    bySeason[seasonKey].hits += r.hit ? 1 : 0;

    // History (experience level)
    const histKey = r.history === 0 ? "debut" : r.history < 3 ? "1-2 matches" : r.history < 10 ? "3-9 matches" : "10+ matches";
    if (!byHistory[histKey]) byHistory[histKey] = { n: 0, hits: 0 };
    byHistory[histKey].n++;
    byHistory[histKey].hits += r.hit ? 1 : 0;

    // Calibration: does confidence match actual accuracy?
    const calBucket = `${Math.floor(r.confidence * 10) * 10}-${Math.floor(r.confidence * 10) * 10 + 10}`;
    if (!calibrationBuckets[calBucket]) calibrationBuckets[calBucket] = { n: 0, confSum: 0, hits: 0 };
    calibrationBuckets[calBucket].n++;
    calibrationBuckets[calBucket].confSum += r.confidence;
    calibrationBuckets[calBucket].hits += r.hit ? 1 : 0;
  }

  // Build event type rankings
  const eventStats = Object.entries(byEventType).map(([key, v]) => ({
    key,
    accuracy: v.hits / v.n,
    n: v.n,
  })).sort((a, b) => a.accuracy - b.accuracy);

  // Build calibration buckets
  const calBuckets = Object.entries(calibrationBuckets).map(([range, v]) => ({
    range,
    n: v.n,
    avgConfidence: v.confSum / v.n,
    accuracy: v.hits / v.n,
  })).sort((a, b) => a.avgConfidence - b.avgConfidence);

  const finalize = (obj: Record<string, { n: number; hits: number }>) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, { ...v, accuracy: v.hits / v.n }]));

  return {
    totalEvents: records.length,
    totalHits,
    accuracy: totalHits / records.length,
    byConfidence: finalize(byConfidence),
    byEventType: finalize(byEventType),
    bySeason: finalize(bySeason),
    byHistory: finalize(byHistory),
    worstEvents: eventStats.slice(0, 5),
    bestEvents: eventStats.slice(-5).reverse(),
    calibrationBuckets: calBuckets,
  };
}

/**
 * Analyze failure patterns from event predictions.
 * Input: array of { tour, events: [{key, p, actual, line?}] }
 * Output: FailureAnalysis with breakdowns by confidence, event type, season, history.
 */
export function analyzeFailures(
  fixtures: { tour: string; day: number; history: number; events: { key: string; p?: number | number[]; actual?: number; line?: number }[] }[],
): FailureAnalysis {
  const records: FailureRecord[] = [];

  for (const f of fixtures) {
    const season = new Date(f.day * 86400000).getUTCFullYear();
    for (const e of f.events) {
      if (e.actual == null || e.p == null) continue;
      const conf = confidence({ p: e.p, actual: e.actual, line: e.line });
      if (conf < 0) continue;

      const isArray = Array.isArray(e.p);
      const hit = isArray
        ? e.p.indexOf(conf) === e.actual
        : (e.p as number) >= 0.5 === (e.line == null ? e.actual === 1 : e.actual > e.line);

      records.push({
        tour: f.tour,
        key: e.key,
        predicted: isArray ? (e.p as number[])[e.actual] : (e.p as number),
        actual: e.actual,
        line: e.line,
        confidence: conf,
        hit,
        season,
        history: f.history,
      });
    }
  }

  return bucketize(records);
}
