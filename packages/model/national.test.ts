import { test } from "node:test";
import assert from "node:assert/strict";
import { epoch, type Row } from "./fit.ts";
import { nationalForecast, nationalMargin, trainNational } from "./national.ts";

const cut = epoch("2024-01-01");
const row = (
  age: number,
  h: string,
  a: string,
  x: number,
  y: number,
  neutral = 1,
): Row => [cut - age, h, a, x, y, -1, -1, -1, -1, neutral];
const neutral = { home: "A", away: "B", neutral: true };
const near = (x: number, y: number) =>
  assert.ok(Math.abs(x - y) < 1e-10, `${x} vs ${y}`);

test("National ratings exclude same-day and future scores, and unseen teams fall back", () => {
  const past = [row(10, "A", "B", 2, 1)];
  const extra = [
    row(0, "B", "A", 10, 0),
    row(-7, "C", "D", 8, 0),
    row(4000, "C", "A", 4, 0),
  ];
  const model = trainNational([...past, ...extra], cut);
  assert.deepEqual(model, trainNational(past, cut));
  assert.equal(trainNational(extra, cut), undefined);
  assert.equal(nationalMargin({ ...neutral, away: "C" }, model), undefined);
  assert.deepEqual(
    nationalForecast(2, 1, [0, 0], { ...neutral, away: "C" }, model),
    nationalForecast(2, 1, [0, 0]),
  );
});

test("Opponents matter when the observed scorelines are identical", () => {
  const model = trainNational(
    [row(10, "A", "C", 2, 1), row(10, "B", "D", 2, 1), row(30, "C", "D", 3, 0)],
    cut,
  );
  assert.ok(nationalMargin(neutral, model)! > 0);
  const a = nationalForecast(1, 1, [0, 0], neutral, model);
  const b = nationalForecast(
    1,
    1,
    [0, 0],
    { home: "B", away: "A", neutral: true },
    model,
  );
  assert.ok(a.result[0] > a.result[2]);
  near(a.result[0], b.result[2]);
  near(a.result[1], b.result[1]);
});

test("More recent results carry more weight and a rout has diminishing influence", () => {
  const margin = (rows: Row[]) =>
    nationalMargin(neutral, trainNational(rows, cut))!;
  assert.ok(margin([row(1400, "B", "A", 2, 0), row(30, "A", "B", 2, 0)]) > 0);
  const narrow = margin([row(5, "A", "B", 1, 0)]);
  const rout = margin([row(5, "A", "B", 10, 0)]);
  assert.ok(rout > narrow && rout < 5 * narrow);
});

test("Learned venue edge vanishes on neutral ground and adjustments apply once", () => {
  const model = trainNational(
    [row(20, "A", "B", 1, 0, 0), row(20, "B", "A", 1, 0, 0)],
    cut,
  )!;
  assert.ok(model.venue > 0);
  near(nationalMargin(neutral, model)!, 0);
  near(nationalMargin({ ...neutral, neutral: false }, model)!, model.venue);
  const equal = nationalForecast(1, 1, [0, 0], neutral, model);
  near(equal.result[1], nationalForecast(1, 1, [0, 0]).result[1]);
  near(equal.result[0], equal.result[2]);
  near(
    equal.result.reduce((s, n) => s + n, 0),
    1,
  );
  const adjusted = nationalForecast(1, 1, [0.25, -0.25], neutral, model);
  assert.ok(adjusted.result[0] > adjusted.result[1]);
  near(adjusted.home / equal.home, Math.exp(0.25));
  near(adjusted.away / equal.away, Math.exp(-0.25));
});

test("Qualifier and friendly adjustments require opponent histories and known event labels", () => {
  const model = trainNational([row(8, "A", "B", 2, 1)], cut);
  function rates(tournament?: string) {
    const { home, away } = nationalForecast(
      1.7,
      1,
      [0, 0],
      { ...neutral, tournament },
      model,
    );
    return { home, away };
  }
  const ordinary = rates(),
    friendly = rates("Friendly"),
    qualifying = rates("FIFA World Cup qualification");
  assert.deepEqual(ordinary, rates("World Cup"));
  assert.deepEqual(ordinary, rates("UEFA Nations League"));
  assert.deepEqual(friendly, rates("International friendly"));
  assert.deepEqual(qualifying, rates("World Cup qualifying · UEFA"));
  assert.deepEqual(qualifying, rates("European qualifying"));
  near(friendly.home / ordinary.home, Math.exp(-0.05));
  near(friendly.away / ordinary.away, Math.exp(-0.05));
  assert.ok(qualifying.home / qualifying.away > ordinary.home / ordinary.away);
  assert.deepEqual(
    nationalForecast(2, 1, [0, 0], { ...neutral, tournament: "Friendly" }),
    nationalForecast(2, 1, [0, 0]),
  );
});
