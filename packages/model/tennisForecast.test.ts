import test from "node:test";
import assert from "node:assert/strict";
import {
  careerEstimate,
  completedResult,
  formAdjustment,
  formFeatures,
  rankOnlyWinner,
  reweightPaths,
  wtaLength,
  matchLength,
  setForecast,
} from "./tennisForecast.ts";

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

test("Form uses completed sets and respects major formats", () => {
  assert.equal(completedResult([7, 4, 6], [6, 6, 0], 3), 0.5);
  assert.equal(completedResult([4, 3, 6, 6, 9], [6, 6, 4, 4, 11], 5), -0.5);
  assert.equal(completedResult([6, 6, 6], [3, 4, 0], 5), 0.5);
  for (const [left, right] of [
    [[6], [1]],
    [
      [6, 3],
      [2, 6],
    ],
    [
      [6, 2, 10],
      [3, 6, 8],
    ],
    [
      [6, 6, 6],
      [3, 4, 0],
    ],
    [
      [6, 4],
      [2, 3],
    ],
    [
      [6, 6],
      [1, -1],
    ],
    [[6, 6], [4]],
  ])
    assert.equal(completedResult(left, right, 3), undefined);
});

for (const tour of ["ATP", "WTA"]) {
  test(
    tour + " form is symmetric and requires both ranks and point histories",
    () => {
      const a = {
        rank: 8,
        ratings: [0.07, 0, 0, 0, 0],
        balance: 0.5,
        opposition: 0.08,
      };
      const b = {
        rank: 124,
        ratings: [0.01, 0, 0, 0, 0],
        balance: -0.5,
        opposition: 0.01,
      };
      const move = formAdjustment(tour, formFeatures(tour, a, b, 0.035));
      near(move, -formAdjustment(tour, formFeatures(tour, b, a, -0.035)));
      for (const missing of [
        { rank: 0 },
        { ratings: undefined },
        { ratings: [NaN, 0, 0, 0, 0] },
      ]) {
        assert.equal(
          formAdjustment(
            tour,
            formFeatures(tour, a, { ...b, ...missing }, 0.035),
          ),
          0,
        );
      }
      assert.equal(formAdjustment(tour, formFeatures(tour, a, a, 0)), 0);
      const strong = { ...a, balance: 2.5, opposition: 2 };
      const weak = { ...b, balance: -2.5, opposition: -2 };
      assert.equal(
        formAdjustment(tour, formFeatures(tour, strong, weak, 0)),
        0.04,
      );
    },
  );
}

test("Rank-only projections are paired, bounded and require distinct valid ranks", () => {
  const f = rankOnlyWinner(2, 10)!;
  near(f[0], rankOnlyWinner(10, 2)![1]);
  near(f[0], 1 / (1 + 5 ** -0.81));
  near(rankOnlyWinner(1, 1000)![0], rankOnlyWinner(1, 100)![0]);
  for (const rank of [undefined, 0, 5, -4, 1.2, Infinity, NaN])
    assert.equal(rankOnlyWinner(rank, 5), undefined);
});

test("WTA path calibration preserves winner mass, symmetry, stage and set-score consistency", () => {
  for (const [left, right] of [
    [0.59, 0.59],
    [0.57, 0.65],
    [0.74, 0.5],
  ]) {
    const base = setForecast(left, right, 3, false);
    const m = wtaLength(base)!;
    const r = wtaLength(setForecast(right, left, 3, false))!;
    near(m.win, base.win);
    near(m.win + r.win, 1);
    near(m.scores.get("2–0")! + m.scores.get("2–1")!, base.win);
    near(m.scores.get("0–2")! + m.scores.get("1–2")!, 1 - base.win);
    near(m.stages[0][0] + m.stages[0][1], 1);
    near(m.stages[1][0] + m.stages[1][1], 1);
    near(m.stages[2][0], m.scores.get("2–1")!);
    near(m.stages[2][1], m.scores.get("1–2")!);
    assert.ok(
      m.stages[2][0] + m.stages[2][1] < base.stages[2][0] + base.stages[2][1],
    );
    for (const [key, p] of m.scores) {
      near(p, r.scores.get(key.split("–").reverse().join("–"))!);
    }
    for (let i = 0; i < 3; i++) near(m.stages[i][0], r.stages[i][1]);
  }
  assert.equal(wtaLength(setForecast(0.59, 0.62, 5, false)), undefined);
  const incomplete = setForecast(0.6, 0.58, 3, false);
  incomplete.scores.delete("1–2");
  assert.equal(wtaLength(incomplete), undefined);
});

test("Systematic length sampling keeps every simulated statistic on the same path", () => {
  const sets = [
    [2, 2, 0, 1],
    [0, 1, 2, 2],
  ];
  const games = [17, 31, 20, 29];
  const points = games.map((n) => n * 5);
  reweightPaths(
    sets,
    [
      [2, 0],
      [2, 0],
    ],
    [games, points],
  );
  assert.deepEqual(games, [17, 17, 20, 20]);
  assert.deepEqual(
    points,
    games.map((n) => n * 5),
  );
  reweightPaths(
    sets,
    [
      [0, 0],
      [0, 0],
    ],
    [games, points],
  );
  assert.deepEqual(games, [17, 17, 20, 20]);
});

test("ATP best-of-five length preserves winners and assigns each deciding set to its winner", () => {
  const base = setForecast(0.69, 0.61, 5, true);
  const m = matchLength(base, 0.63)!;
  near(m.win, base.win);
  near(
    m.scores.get("3–0")! + m.scores.get("3–1")! + m.scores.get("3–2")!,
    base.win,
  );
  for (const pair of m.stages.slice(0, 3)) near(pair[0] + pair[1], 1);
  near(m.stages[4][0], m.scores.get("3–2")!);
  near(m.stages[4][1], m.scores.get("2–3")!);
  near(
    m.stages[3][0] + m.stages[3][1],
    1 - m.scores.get("3–0")! - m.scores.get("0–3")!,
  );
  assert.ok(
    m.stages[4][0] + m.stages[4][1] < base.stages[4][0] + base.stages[4][1],
  );
});
