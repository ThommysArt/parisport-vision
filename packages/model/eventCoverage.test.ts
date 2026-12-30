import { describe, it } from "node:test";
import assert from "node:assert";
import {
  eventCoverageReport,
  winnerEvent,
  overUnderEvent,
  binaryEvent,
  multiClassEvent,
  type EventPrediction,
} from "./eventCoverage.ts";

describe("eventCoverageReport", () => {
  it("should measure winner-only accuracy correctly", () => {
    const events: EventPrediction[] = [
      winnerEvent("match1", [0.6, 0.3, 0.1], 0, "football"), // pick 0, actual 0 → hit
      winnerEvent("match2", [0.4, 0.35, 0.25], 2, "football"), // pick 0, actual 2 → miss
      winnerEvent("match3", [0.7, 0.2, 0.1], 0, "football"), // pick 0, actual 0 → hit
      winnerEvent("match4", [0.3, 0.5, 0.2], 1, "football"), // pick 1, actual 1 → hit
    ];

    const report = eventCoverageReport(events, [0.5, 0.75, 1.0]);

    assert.strictEqual(report.total, 4);
    assert.strictEqual(report.atLevels.length, 3);

    // At 50% coverage (top 2 events by confidence):
    // match3 (0.7) → hit, match1 (0.6) → hit → 2/2 = 100%
    const at50 = report.atLevels.find((l) => l.coverage === 0.5);
    assert.ok(at50);
    assert.strictEqual(at50.n, 2);
    assert.strictEqual(at50.hits, 2);
    assert.strictEqual(at50.accuracy, 1.0);

    // At 100% coverage (all 4 events):
    // 3 hits out of 4 → 75%
    const at100 = report.atLevels.find((l) => l.coverage === 1.0);
    assert.ok(at100);
    assert.strictEqual(at100.n, 4);
    assert.strictEqual(at100.hits, 3);
    assert.strictEqual(at100.accuracy, 0.75);
  });

  it("should handle multiple event types per match", () => {
    const events: EventPrediction[] = [
      // Match 1: football
      winnerEvent("match1 winner", [0.6, 0.3, 0.1], 0, "football"),
      overUnderEvent("match1 over 2.5 goals", 0.7, true, "football"),
      binaryEvent("match1 both teams score", 0.5, false, "football"),
      // Match 2: NBA
      winnerEvent("match2 winner", [0.65, 0.35], 0, "NBA"),
      overUnderEvent("match2 over 210.5 points", 0.6, true, "NBA"),
    ];

    const report = eventCoverageReport(events, [0.6, 1.0]);

    assert.strictEqual(report.total, 5);

    // At 100% coverage: all 5 events
    // match1 winner: pick 0, actual 0 → hit
    // match1 over 2.5: pick 1 (0.7), actual 1 → hit
    // match1 both teams: pick 0 (0.5), actual 0 → hit (tie, first index)
    // match2 winner: pick 0, actual 0 → hit
    // match2 over 210.5: pick 1 (0.6), actual 1 → hit
    // All 5 are hits → 100%
    const at100 = report.atLevels.find((l) => l.coverage === 1.0);
    assert.ok(at100);
    assert.strictEqual(at100.n, 5);
    assert.strictEqual(at100.hits, 5);
    assert.strictEqual(at100.accuracy, 1.0);

    // Check category breakdown
    assert.ok(at100.byCategory.winner);
    assert.strictEqual(at100.byCategory.winner.n, 2);
    assert.strictEqual(at100.byCategory.winner.hits, 2);

    assert.ok(at100.byCategory.total);
    assert.strictEqual(at100.byCategory.total.n, 2);
    assert.strictEqual(at100.byCategory.total.hits, 2);

    assert.ok(at100.byCategory.binary);
    assert.strictEqual(at100.byCategory.binary.n, 1);
    assert.strictEqual(at100.byCategory.binary.hits, 1);

    // Check sport breakdown
    assert.ok(at100.bySport.football);
    assert.strictEqual(at100.bySport.football.n, 3);
    assert.strictEqual(at100.bySport.football.hits, 3);

    assert.ok(at100.bySport.NBA);
    assert.strictEqual(at100.bySport.NBA.n, 2);
    assert.strictEqual(at100.bySport.NBA.hits, 2);
  });

  it("should compute target correctly", () => {
    // Create 100 events, 95 of which are hits at high confidence
    const events: EventPrediction[] = [];
    for (let i = 0; i < 95; i++) {
      events.push(
        winnerEvent(`match${i}`, [0.9, 0.1], 0, "football"), // high confidence, hit
      );
    }
    for (let i = 95; i < 100; i++) {
      events.push(
        winnerEvent(`match${i}`, [0.55, 0.45], 1, "football"), // lower confidence, miss
      );
    }

    const report = eventCoverageReport(events, [0.85]);

    assert.strictEqual(report.total, 100);
    assert.strictEqual(report.target.accuracy, 0.95);
    assert.strictEqual(report.target.coverage, 0.85);

    // At 85% coverage, we select top 85 events
    // The top 85 are all the 0.9-confidence ones (95 of them), but we only take 85
    // All 85 selected are hits → 100% accuracy
    // Target: 95% accuracy at 85% coverage → reached!
    assert.strictEqual(report.target.reached, true);
    assert.strictEqual(report.target.shortfall, 0);
  });

  it("should compute target shortfall correctly", () => {
    // Create 100 events, only 80 are hits
    const events: EventPrediction[] = [];
    for (let i = 0; i < 80; i++) {
      events.push(
        winnerEvent(`match${i}`, [0.9, 0.1], 0, "football"), // hit
      );
    }
    for (let i = 80; i < 100; i++) {
      events.push(
        winnerEvent(`match${i}`, [0.6, 0.4], 1, "football"), // miss
      );
    }

    const report = eventCoverageReport(events, [0.85]);

    // At 85% coverage, we select top 85 events
    // Top 80 are hits (0.9 confidence), next 5 are misses (0.6 confidence)
    // 80 hits out of 85 → 94.1% accuracy
    // Target: 95% accuracy → need ceil(100 * 0.85 * 0.95) = ceil(80.75) = 81 hits
    // We have 80 hits → shortfall of 1
    assert.strictEqual(report.target.reached, false);
    assert.strictEqual(report.target.shortfall, 1);
  });

  it("should handle multi-class events", () => {
    const events: EventPrediction[] = [
      // Exact score prediction: [0-0, 1-0, 0-1, 1-1, 2-0, 2-1, ...]
      multiClassEvent(
        "match1 exact score",
        [0.1, 0.3, 0.1, 0.2, 0.15, 0.15],
        1, // actual: 1-0
        "football",
        "exact score",
      ), // pick 1, actual 1 → hit
      multiClassEvent(
        "match2 exact score",
        [0.1, 0.3, 0.1, 0.2, 0.15, 0.15],
        3, // actual: 1-1
        "football",
        "exact score",
      ), // pick 1, actual 3 → miss
    ];

    const report = eventCoverageReport(events, [1.0]);

    const at100 = report.atLevels.find((l) => l.coverage === 1.0);
    assert.ok(at100);
    assert.strictEqual(at100.n, 2);
    assert.strictEqual(at100.hits, 1);
    assert.strictEqual(at100.accuracy, 0.5);

    assert.ok(at100.byCategory["exact score"]);
    assert.strictEqual(at100.byCategory["exact score"].n, 2);
    assert.strictEqual(at100.byCategory["exact score"].hits, 1);
  });

  it("should throw on invalid probabilities", () => {
    assert.throws(() => {
      eventCoverageReport([
        {
          label: "invalid",
          probabilities: [0.5, 0.6], // sums to 1.1
          outcome: 0,
        },
      ]);
    }, /sum to/);

    assert.throws(() => {
      eventCoverageReport([
        {
          label: "invalid",
          probabilities: [0.5, 0.5],
          outcome: 5, // out of bounds
        },
      ]);
    }, /invalid outcome/);
  });
});
