import { test } from "node:test";
import assert from "node:assert/strict";
import { coverageReport } from "./coverage.ts";
test("80% coverage includes missing forecasts in the denominator and never sorts ties by result", () => {
  const hit = { probabilities: [0.6, 0.4], outcome: 0 };
  const miss = { ...hit, outcome: 1 };
  const sample = [miss, hit, hit, hit, hit];
  const r = coverageReport(sample);
  assert.equal(r.required, 4);
  assert.equal(r.selected.hits, 3);
  assert.equal(r.bestPossibleHits, 4);
  assert.equal(r.reached, false);
  assert.equal(coverageReport([...sample, { outcome: 0 }]).required, 5);
  assert.equal(coverageReport([hit, { outcome: 0 }]).reached, false);
  assert.equal(coverageReport([]).selected.accuracy, null);
  assert.equal(coverageReport([]).reached, false);
  assert.throws(() =>
    coverageReport([{ probabilities: [0.8, 0.1], outcome: 0 }]),
  );
});
test("A correct 19 of 20 on 25 settled games meets both targets", () => {
  const r = coverageReport(
    Array.from({ length: 25 }, (_, i) => ({
      probabilities: i < 5 ? [0.55, 0.45] : [0.91, 0.09],
      outcome: i <= 5 ? 1 : 0,
    })),
  );
  assert.equal(r.reached, true);
  assert.equal(r.all.hits, 19);
  assert.equal(r.selected.n, 20);
  assert.equal(r.shortfall, 0);
});
test("Failure categories partition misses without treating away wins as draws in binary sports", () => {
  const r = coverageReport([
    { probabilities: [0.6, 0.3, 0.1], outcome: 1 },
    { probabilities: [0.23, 0.54, 0.23], outcome: 2 },
    { probabilities: [0.6, 0.4], outcome: 1 },
    { probabilities: [0.6, 0.2, 0.2], outcome: 2 },
  ]);
  assert.deepEqual(r.all.misses, {
    unexpectedDraw: 1,
    drawPick: 1,
    reversedWinner: 2,
  });
});

test("Coverage compares pre-match confidence and draws with what happened", () => {
  const games = [
    { probabilities: [0.6, 0.3, 0.1], outcome: 1 },
    { probabilities: [0.2, 0.7, 0.1], outcome: 1 },
    { probabilities: [0.25, 0.75], outcome: 1 },
    { probabilities: [0.8, 0.2], outcome: 0 },
    { probabilities: [0.4, 0.4, 0.2], outcome: 1 },
  ];
  const { selected, all } = coverageReport(games);
  assert.equal(selected.draws, 2);
  assert.equal(all.draws, 3);
  assert.equal(selected.expectedDraws, 1);
  assert.ok(Math.abs(selected.meanConfidence! - 2.85 / 4) < 1e-10);
  assert.ok(
    Math.abs(selected.pickBrier! - (0.36 + 0.09 + 0.0625 + 0.04) / 4) < 1e-10,
  );
  const empty = coverageReport([{ outcome: 0 }]).all;
  assert.equal(empty.meanConfidence, null);
  assert.equal(empty.pickBrier, null);
});

test("70% uses the entire schedule, including absent predictions, and rounds up", () => {
  const hit = { probabilities: [0.8, 0.2], outcome: 0 };
  const games = Array(19_865).fill(hit);
  const r = coverageReport(games, 70);
  assert.equal(r.required, 13_906);
  assert.equal(r.target, 13_211);
  assert.ok(r.reached);
  const sparse = coverageReport(
    [...Array(7).fill(hit), ...Array(4).fill({ outcome: 1 })],
    70,
  );
  assert.equal(sparse.required, 8);
  assert.equal(sparse.selected.accuracy, 1);
  assert.equal(sparse.longestAt95, 7);
  assert.equal(sparse.reached, false);
  for (const value of [0, -1, 0.7, NaN, 101])
    assert.throws(() => coverageReport([], value));
});

test("A longer confidence prefix can meet both minimums after the boundary fails", () => {
  const hit = { probabilities: [0.8, 0.2], outcome: 0 };
  const r = coverageReport(
    [
      { ...hit, outcome: 1 },
      ...Array(19).fill(hit),
      ...Array(7).fill({ outcome: 1 }),
    ],
    70,
  );
  assert.equal(r.required, 19);
  assert.equal(r.selected.hits, 18);
  assert.equal(r.longestAt95, 20);
  assert.equal(r.shortfall, 0);
  assert.equal(r.reached, true);
});
