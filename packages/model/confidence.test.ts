import { test } from "node:test";
import assert from "node:assert/strict";
import { confidenceReport } from "./confidence.ts";
import { report } from "./audit.ts";

test("Confidence thresholds use the frozen prediction, include misses and report coverage", () => {
  const entry = {
    id: "1",
    kickoff: "2026-03-20T12:00Z",
    recorded: 1,
    base: [0.5, 0.3, 0.2],
    context: [0.05, 0, 0.95],
    updates: [
      { at: 2, stage: "Lineups", result: [1, 0, 0], decision: "Publish" },
    ],
  };
  const r = report([
    { ...entry, outcome: 0 },
    { ...entry, id: "2", outcome: 2 },
    { ...entry, id: "3", outcome: 0, context: entry.base },
    { ...entry, id: "4" },
  ]);
  const all = r.confidence[0],
    top = r.confidence.at(-1)!;
  assert.equal(r.pending, 1);
  assert.equal(all.accuracy, r.context.accuracy);
  assert.equal(top.threshold, 0.95);
  assert.equal(top.n, 2);
  assert.equal(top.coverage, 2 / 3);
  assert.equal(top.mean, 0.95);
  assert.equal(top.accuracy, 0.5);
  assert.ok(top.interval95![0] < 0.1 && top.interval95![1] > 0.9);
});
test("Empty high-confidence samples have no accuracy or interval", () => {
  const last = confidenceReport([
    { probabilities: [0.65, 0.35], outcome: 1 },
  ]).at(-1)!;
  assert.deepEqual(last, {
    threshold: 0.95,
    n: 0,
    coverage: 0,
    accuracy: null,
    mean: null,
    interval95: null,
  });
  assert.throws(() =>
    confidenceReport([{ probabilities: [0.5, 0.4], outcome: 1 }]),
  );
});
