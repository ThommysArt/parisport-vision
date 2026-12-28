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

test("Only a difference in the pre-match forecasts moves the halftime scenarios", () => {
  const rates = { home: 1.45, away: 1.3 };
  const team = [0.4, 0.28, 0.32],
    combined = [0.55, 0.25, 0.2];
  const base = halftimeForecast(rates, [0, 0]);
  assert.deepEqual(
    halftimeForecast(rates, [0, 0], { team, combined: team }),
    base,
  );
  const revised = halftimeForecast(rates, [0, 0], { team, combined });
  assert.deepEqual(revised.raw, base.raw);
  assert.ok(revised.result[0] > base.result[0]);
  assert.deepEqual(
    halftimeScenarios(rates, [0, 0], { team, combined })[0].p,
    revised.result,
  );
  const draw = halftimeForecast(rates, [0, 0], {
    team,
    combined: [0.35, 0.37, 0.28],
  });
  assert.ok(draw.result[1] > base.result[1]);
});
test("Market adjustments respect reversed teams, leads and tiny probabilities", () => {
  const team = [0.6, 0.4, 0],
    combined = [0.48, 0.29, 0.23];
  const f = halftimeForecast({ home: 2, away: 1 }, [1, 2], { team, combined });
  const r = halftimeForecast({ home: 1, away: 2 }, [2, 1], {
    team: team.toReversed(),
    combined: combined.toReversed(),
  });
  assert.ok(
    f.result.every((p, i) => p > 0 && Math.abs(p - r.result[2 - i]) < 1e-10),
  );
  assert.ok(Math.abs(f.result.reduce((a, b) => a + b) - 1) < 1e-10);
});
