import test from "node:test";
import assert from "node:assert/strict";
import { careerEstimate, setForecast } from "./tennisForecast.ts";

const near = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 1e-10, a + " vs " + b);
for (const best of [3, 5])
  test(
    "Best of " + best + " conserves mass across set paths and form scenarios",
    () => {
      const even = setForecast(0.63, 0.63, best, true);
      near(even.win, 0.5);
      const a = setForecast(0.66, 0.62, best, true);
      const b = setForecast(0.62, 0.66, best, true);
      near(a.win + b.win, 1);
      assert.ok(a.win > 0.5 && a.win < 1);
      assert.equal(a.scores.size, best + 1);
      let total = 0,
        wins = 0,
        deciding = 0;
      for (const [key, p] of a.scores) {
        const [x, y] = key.split("–").map(Number);
        assert.ok(p > 0);
        near(b.scores.get(y + "–" + x)!, p);
        if (x > y) wins += p;
        if (x + y === best) deciding += p;
        total += p;
      }
      near(total, 1);
      near(wins, a.win);
      near(a.stages[0][0] + a.stages[0][1], 1);
      near(a.stages[best - 1][0] + a.stages[best - 1][1], deciding);
      assert.ok(setForecast(0.68, 0.62, best, true).win > a.win);
    },
  );
test("A longer match rewards a sustained edge and majors change only the deciding tie-break", () => {
  const a = setForecast(0.7, 0.67, 3, false),
    b = setForecast(0.7, 0.67, 3, true);
  assert.ok(setForecast(0.7, 0.67, 5, true).win > b.win);
  near(a.stages[0][0], b.stages[0][0]);
  near(a.scores.get("2–0")!, b.scores.get("2–0")!);
  assert.ok(b.win > a.win);
});

const player = {
  age: 26,
  n: 40,
  surface: 12,
  elo: 1520,
  ace: 0.06,
  rank: 12,
  all: [40, 26, 3000, 1950, 1420, 500, 180, 90, 2800, 1100, 90, 170],
  ratings: [0.015, 0.01, 0.03, -0.01, 0],
};
for (const tour of ["ATP", "WTA"])
  test(
    tour + " career estimates are symmetric and require two usable profiles",
    () => {
      const other = {
        ...player,
        rank: 71,
        age: 30,
        ratings: [0.005, 0.003, 0.004, 0.006, 0],
      };
      const gap = careerEstimate(tour, "Hard", player, other, 0.02)!.gap;
      assert.ok(gap > 0);
      near(gap, -careerEstimate(tour, "Hard", other, player, -0.02)!.gap);
      for (const missing of [
        { rank: 0 },
        { age: undefined },
        { n: 2 },
        { all: [1] },
      ])
        assert.equal(
          careerEstimate(tour, "Hard", player, { ...other, ...missing }, 0.02),
          undefined,
        );
      assert.equal(
        careerEstimate(tour, "All surfaces", player, other, 0.02),
        undefined,
      );
      assert.match(
        careerEstimate(
          tour,
          "Hard",
          player,
          { ...other, ratings: undefined },
          0.02,
        )!.source,
        /Elo/,
      );
    },
  );
test("WTA reverts to point ratings for an upset disputed by ranks", () => {
  const outsider = {
    ...player,
    rank: 13,
    ratings: [0.12, 0.08, 0.14, 0.08, 0],
  };
  assert.equal(
    careerEstimate("WTA", "Hard", player, outsider, -0.02),
    undefined,
  );
});
