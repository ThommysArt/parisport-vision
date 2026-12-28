import { test } from "node:test";
import assert from "node:assert/strict";
import { epoch, type Row } from "./fit.ts";
import { drawRates, trainDrawModel } from "./drawModel.ts";
import { markets } from "./index.ts";
import { domesticRates, trainDomestic } from "./domestic.ts";

const day = epoch("2026-01-20");
const row: Row = [day - 2, "A", "B", 1, 1, 1.3, 1.3, 0, 1];
const forecast = (rows: Row[], d = day) =>
  drawRates(trainDrawModel(rows), ["A", "B"], d, 0, 0.25, 0.05);
test("The draw correction needs earlier, complete scores and pressure from both teams", () => {
  assert.equal(forecast([row], day - 2), undefined);
  assert.equal(forecast([row], day + 180), undefined);
  assert.equal(forecast([[day - 2, "A", "C", 0, 0, 1, 1, 0, 0]]), undefined);
  for (const [index, value] of [
    [5, -1],
    [6, NaN],
    [7, 2],
    [8, NaN],
    [8, -1],
  ]) {
    const bad: Row = [...row];
    bad[index] = value;
    assert.equal(forecast([bad]), undefined);
  }
  const corrected = forecast([row])!;
  const reversed = forecast([[day - 2, "A", "B", 1, 1, 1.3, 1.3, 1, 0]])!;
  assert.ok(corrected.rates[0] < reversed.rates[0]);
});
test("A seasonal correction reallocates the same expected total and increases low-score draw mass", () => {
  const jan = forecast([row])!,
    feb = forecast([row], day + 13)!;
  // Same elapsed time eliminates changes from time decay.
  const later: Row = [...row];
  later[0] += 13;
  const shifted = forecast([later], day + 13)!;
  assert.ok(jan.dependence > feb.dependence);
  assert.ok(
    Math.abs(
      jan.rates[0] + jan.rates[1] - shifted.rates[0] - shifted.rates[1],
    ) < 1e-10,
  );
  const a = markets(jan.rates[0], jan.rates[1], jan.dependence);
  const b = markets(shifted.rates[0], shifted.rates[1], shifted.dependence);
  assert.ok(a.result[1] > b.result[1]);
  assert.ok(Math.abs(a.goals[2] - b.goals[2]) < 1e-10);
});
test("The domestic fit excludes future reversals and neutral forecasts keep the fitted dependence", () => {
  const games: Row[] = Array.from({ length: 400 }, (_, i) => [
    day - 400 + i,
    "A",
    "B",
    1,
    1,
    1,
    1,
    0,
    1,
  ]);
  const future: Row = [day, "A", "B", 7, 1, 3, 1, 0, 1];
  const baseline = trainDomestic(games, day)!;
  assert.deepEqual(
    trainDomestic([future, ...games].reverse(), day)!.draws,
    baseline.draws,
  );
  const neutral = domesticRates(baseline, ["A", "B"], true, [1, 1], day)!;
  assert.equal(neutral.dependence, baseline.dependence);
});
