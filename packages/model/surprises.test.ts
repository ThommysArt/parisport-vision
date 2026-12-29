import { test } from "node:test";
import assert from "node:assert/strict";
import { recentSurprises, trainSurprises, surpriseShift } from "./surprises.ts";
import { combinedResult } from "./priceModel.ts";
import type { Row } from "./fit.ts";
const row: Row = [10, "a", "b", 3, 0, 1.2, 1.2, 1, 0, 0, null, null, [0, 0]];
test("Surprise corrections use earlier games only, shrink stale history and swap the balance", () => {
  const model = trainSurprises([row]);
  assert.equal(recentSurprises(model, "a", "b", 10), undefined);
  assert.equal(recentSurprises(model, "a", "other", 12), undefined);
  const a = recentSurprises(model, "a", "b", 11)!;
  const b = recentSurprises(model, "b", "a", 11)!;
  assert.equal(a.margin, -b.margin);
  assert.equal(a.finishing, -b.finishing);
  assert.equal(a.goals, b.goals);
  assert.ok(recentSurprises(model, "a", "b", 200)!.margin < a.margin);
  assert.equal(trainSurprises([row.slice(0, 9) as Row]).teams.size, 0);
  const neutral: Row = [...row];
  neutral[9] = 1;
  assert.equal(trainSurprises([neutral]).teams.size, 0);
});
test("A finishing streak corrects an overheated favorite only in the priced forecast", () => {
  const p = [0.58, 0.22, 0.2],
    unadjusted = combinedResult(p, p, 20000);
  const updated = combinedResult(p, p, 20000, {
    margin: 0.6,
    finishing: 0.7,
    goals: 0,
  });
  assert.ok(updated[0] < unadjusted[0]);
  assert.ok(Math.abs(updated.reduce((a, b) => a + b) - 1) < 1e-10);
  assert.deepEqual(surpriseShift({ margin: 100, finishing: 2, goals: 100 }), {
    balance: -0.15,
    draw: 0.15,
  });
  assert.deepEqual(p, [0.58, 0.22, 0.2]);
});
