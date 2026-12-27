import { test } from "node:test";
import assert from "node:assert/strict";
import { halftimeForecast, halftimeScenarios } from "./halftime.ts";

test("At halftime the actual lead changes the outlook, including when a favorite trails", () => {
  const rates = { home: 2, away: 1 };
  const level = halftimeForecast(rates, [0, 0]).result;
  const behind = halftimeForecast(rates, [0, 1]).result;
  assert.ok(level[0] > level[2]);
  assert.ok(behind[0] < behind[2]);
  assert.ok(halftimeForecast(rates, [2, 0]).result[0] > level[0]);
  assert.throws(() => halftimeForecast(rates, [0, -1]));
  assert.throws(() => halftimeForecast(rates, [1.5, 2]));
  assert.throws(() => halftimeForecast(rates, [1]));
  const cases = halftimeScenarios(rates, [0, 1]);
  assert.equal(cases[0].label, "0–1");
  assert.equal(cases.length, 6);
  assert.equal(halftimeScenarios(rates, [2, 2]).length, 7);
});
test("Conditional forecasts keep all three results and are symmetric at every lead", () => {
  for (const [h, a] of [
    [0, 0],
    [1, 1],
    [1, 0],
    [2, 1],
    [0, 4],
    [10, 0],
    [5, 6],
  ]) {
    const f = halftimeForecast({ home: 0.6, away: 2.1 }, [h, a]);
    const r = halftimeForecast({ home: 2.1, away: 0.6 }, [a, h]);
    for (const k of ["raw", "result"] as const) {
      assert.ok(Math.abs(f[k].reduce((x, y) => x + y, 0) - 1) < 1e-10);
      assert.ok(
        f[k].every((p, i) => p > 0 && Math.abs(p - r[k][2 - i]) < 1e-10),
      );
    }
  }
});
