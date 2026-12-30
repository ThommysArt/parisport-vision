import { test } from "node:test";
import assert from "node:assert/strict";
import { markets, poisson } from "./index.ts";
import { halftimeForecast } from "./halftime.ts";
import { leadPaths } from "./leadPaths.ts";
const near = (x: number, y: number) =>
  assert.ok(Math.abs(x - y) < 1e-10, `${x} versus ${y}`);
const sum = (values: number[]) => values.reduce((s, x) => s + x, 0);

test("Halftime paths partition the match and distinguish joint and conditional lead risk", () => {
  for (const [home, away] of [
    [1.7, 1.1],
    [0.04, 0.2],
    [1, 1],
    [20, 20],
    [20, 0.05],
  ]) {
    const paths = leadPaths({ home, away });
    const reverse = leadPaths({ home: away, away: home });
    near(sum(paths.joint.flat()), 1);
    near(sum(paths.result), 1);
    for (const i of [0, 1, 2]) {
      for (const j of [0, 1, 2]) {
        assert.ok(paths.joint[i][j] >= 0);
        near(paths.joint[i][j], reverse.joint[2 - i][2 - j]);
      }
      near(paths.result[i], sum(paths.joint.map((row) => row[i])));
    }
    paths.sides.forEach(({ lead, drop, ifAhead }, side) => {
      near(lead, sum(paths.joint[side * 2]));
      near(lead - drop, paths.joint[side * 2][side * 2]);
      near(ifAhead * lead, drop);
      assert.ok(ifAhead >= 0 && ifAhead <= 1);
      near(ifAhead, reverse.sides[1 - side].ifAhead);
    });
  }
});
test("Pooling high halftime totals retains all score paths at ordinary scoring rates", () => {
  const rates = { home: 2.1, away: 1.6 };
  const paths = leadPaths(rates);
  const x = poisson(0.45 * rates.home),
    y = poisson(0.45 * rates.away);
  const exact = Array.from({ length: 3 }, () => [0, 0, 0]);
  for (let i = 0; i <= 20; i++)
    for (let j = 0; j <= 20; j++) {
      const q = halftimeForecast(rates, [i, j]).result;
      const row = exact[1 - Math.sign(i - j)];
      for (let k = 0; k < 3; k++) row[k] += q[k] * x[i] * y[j];
    }
  exact.flat().forEach((value, i) => near(value, paths.joint.flat()[i]));
});
test("Without calibration, independent halves reproduce the full-time Poisson result", () => {
  const rates = { home: 1.8, away: 1.1 };
  const raw = leadPaths(rates, false);
  const base = markets(rates.home, rates.away);
  base.result.forEach((value, i) => near(raw.result[i], value));
  assert.ok(raw.sides[0].ifAhead < leadPaths(rates).sides[0].ifAhead);
  for (const bad of [NaN, Infinity, -1, 0, 20.01]) {
    assert.throws(() => leadPaths({ ...rates, away: bad }), RangeError);
    assert.throws(() => leadPaths({ ...rates, home: bad }), RangeError);
  }
});

import { leadRiskNote } from "./leadPaths.ts";
test("Lead-risk explanation follows the favored side and skips draw favorites", () => {
  assert.match(
    leadRiskNote(markets(1, 2), ["A", "B"])!,
    /If B lead at halftime/,
  );
  assert.equal(leadRiskNote(markets(0.1, 0.1), ["A", "B"]), undefined);
});
