import { nationalForecast } from "./national.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { domesticRates, trainDomestic } from "./domestic.ts";
import { DAY, epoch, type Row } from "./fit.ts";
import { markets } from "./index.ts";
import { mergeRows, mergeScores } from "./retrain.ts";
import { adjusted } from "./context.ts";
import { attach } from "./specialists.ts";

const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-10);
const cut = epoch("2024-01-01");
const rows: Row[] = Array.from({ length: 400 }, (_, i) => [
  cut - 400 + i,
  "A",
  "B",
  i % 3,
  (i + 1) % 3,
  1.5,
  1.1,
  0,
  0,
]);

test("The chronological specialist respects date cutoffs, missing teams and stale data", () => {
  const model = trainDomestic(rows, cut)!;
  const future: Row = [cut, "Future", "B", 10, 0, 10, 0, 0, 0];
  assert.deepEqual(
    trainDomestic([future, ...rows.slice().reverse()], cut),
    model,
  );
  assert.equal(trainDomestic(rows.slice(-100), cut), undefined);
  assert.equal(
    domesticRates(model, ["B", "Future"], false, [1, 1], cut),
    undefined,
  );
  assert.equal(
    domesticRates(model, ["A", "B"], false, [1, 1], cut + 366),
    undefined,
  );
  const a = domesticRates(model, ["A", "B"], true, [1, 2], cut)!;
  const b = domesticRates(model, ["B", "A"], true, [2, 1], cut)!;
  near(a.rates[0], b.rates[1]);
  near(a.rates[1], b.rates[0]);
  assert.ok(Math.abs(a.dependence) <= 0.12);
});
test("A zero xG observation counts and both sides of a matchup update together", () => {
  const withChance = (xg: number) =>
    trainDomestic(
      [...rows, [cut, "A", "B", 1, 1, 1, 1, 0, 0, 0, xg, 1]],
      cut + 1,
    )!;
  const high = withChance(2),
    low = withChance(0);
  assert.ok(high.teams.get("A")!.attack > low.teams.get("A")!.attack);
  assert.ok(high.teams.get("B")!.weakness > low.teams.get("B")!.weakness);
  near(high.teams.get("B")!.attack, low.teams.get("B")!.attack);
});
test("Domestic and national review use their own calibration", () => {
  const date = new Date(cut * DAY).toISOString();
  const model = {
    name: "League",
    count: 400,
    last: date,
    base: [0, 0],
    teams: { A: [0, 0], B: [0, 0] },
  };
  attach(model, rows, cut);
  const predict = (league: string) =>
    adjusted(
      model,
      { home: "A", away: "B", at: date, league },
      {
        games: [],
        squads: {},
        profiles: {},
        newsDate: date,
        profileDate: date,
        samples: 0,
        validation: { validated: 0, goals: 0, loss: null, baseline: null },
      },
      {},
      [],
      cut * DAY,
    );
  const domestic = predict("E0");
  assert.notDeepEqual(
    domestic.m.result,
    markets(domestic.m.home, domestic.m.away).result,
  );
  const international = predict("INT");
  assert.deepEqual(
    international.m.result,
    nationalForecast(1, 1, [0, 0]).result,
  );
  assert.notDeepEqual(international.m.result, international.base.result);
  const a = nationalForecast(2, 0.6, [0.03, -0.07]);
  const b = nationalForecast(0.6, 2, [-0.07, 0.03]);
  near(a.result[0], b.result[2]);
  near(a.result[1], b.result[1]);
  near(a.home, Math.exp(0.03) * nationalForecast(2, 0.6, [0, 0]).home);
});
test("Low-score dependence moves probability consistently across all score markets", () => {
  const home = 1.5,
    away = 1.1,
    d = 0.07;
  const shift = Math.exp(-home - away) * home * away * d;
  const a = markets(home, away),
    b = markets(home, away, d);
  near(b.result[1] - a.result[1], 2 * shift);
  near(b.result[0], b.margin[2]);
  near(b.result[2], 1 - b.margin[3]);
  near(b.goals[0] - a.goals[0], -shift);
  near(b.goals[1] - a.goals[1], shift);
  near(b.goals[2], a.goals[2]);
  near(b.both - a.both, shift);
  near(
    b.scores.find((s) => s.x === 1 && s.y === 1)!.p,
    home * away * Math.exp(-home - away) + shift,
  );
  for (const dep of [-100, 100]) {
    const m = markets(6, 0.2, dep);
    near(
      m.result.reduce((s, p) => s + p, 0),
      1,
    );
    assert.ok(
      [...m.result, ...m.margin, ...m.goals, m.both].every(
        (p) => p >= 0 && p <= 1,
      ),
    );
  }
  assert.throws(() => markets(1, 1, NaN));
});
test("Scoreboard updates preserve measured matches and supply pressure for gaps", () => {
  const rich: Row = [cut - 1, "A", "B", 1, 2, 1.3, 1.5, 0, 1, 0, 0, 2];
  const sparse: Row = [cut - 1, "A", "B", 1, 2, -1, -1, -1, -1, 0];
  const game = {
    league: "E0",
    home: "A",
    away: "B",
    score: [1, 2],
    pressure: [2, 1],
    at: new Date((cut - 1) * DAY).toISOString(),
  };
  assert.deepEqual(mergeScores([rich], [game], "E0", cut), [rich]);
  assert.deepEqual(mergeRows([rich], [sparse], cut), [rich]);
  assert.deepEqual(mergeScores([], [game], "E0", cut)[0].slice(5, 7), [2, 1]);
  assert.deepEqual(mergeScores([], [game], "E0", cut - 1), []);
  // A corrected full-time result cannot inherit measurements from the old row.
  const corrected: Row = [cut - 1, "A", "B", 2, 2, -1, -1, -1, -1];
  assert.deepEqual(mergeRows([rich], [corrected], cut), [corrected]);
});
test("Balance ratings distinguish sustained pressure from noisy finishing", () => {
  const prior = rows.map(([d]): Row => [d, "A", "B", 1, 1, 1, 1, 0, 0, 1]);
  const match: Row = [cut, "A", "B", 1, 1, 2, 1, 1, 1, 1];
  const model = trainDomestic([...prior, match], cut + 1)!;
  const [fast, slow, conversion, record, form] = model.teams.get("A")!.signals;
  near(fast, 0.115);
  near(slow, 0.018);
  near(conversion, -0.008);
  near(record, 0);
  near(form, 0);
  const a = domesticRates(model, ["A", "B"], true, [1, 1], cut + 1, [1.4, 1])!;
  const b = domesticRates(model, ["B", "A"], true, [1, 1], cut + 1, [1, 1.4])!;
  const flat = domesticRates(model, ["A", "B"], true, [1, 1], cut + 1, [1, 1])!;
  near(a.rates[0], b.rates[1]);
  near(a.rates[1], b.rates[0]);
  near(a.rates[0] * a.rates[1], flat.rates[0] * flat.rates[1]);
  assert.ok(a.rates[0] > flat.rates[0]);
});

test("An unmeasured pool keeps the goal model and cannot amplify the direct rating", () => {
  const scores = rows.map(([d]): Row => [d, "A", "B", 2, 1, -1, -1, 1, 1]);
  const model = trainDomestic(scores, cut)!;
  assert.equal(model.teams.get("A")!.observations, 0);
  const predict = (primary: number[]) =>
    domesticRates(model, ["A", "B"], false, [1, 1], cut, primary);
  assert.deepEqual(predict([1, 2]), predict([2, 1]));
});
