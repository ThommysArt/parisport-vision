import { test } from "node:test";
import assert from "node:assert/strict";
import { priceForecast, priceCheck } from "./priceModel.ts";
import { DAY } from "./fit.ts";
import { report, track } from "./audit.ts";
import data from "./snapshot.json" with { type: "json" };
import type { EventGame } from "./feeds.ts";
import type { Quote } from "./quotes.ts";

const quotes: Quote[] = [
  { market: "result", side: "away", price: 4 },
  { market: "result", side: "home", price: 2 },
  { market: "result", side: "draw", price: 3.5 },
];
const now = Date.parse(data.asOf);
const game: EventGame = {
  ...data.fixtures[0],
  league: "E0",
  at: new Date(now + 3600000).toISOString(),
  id: "match",
  homeId: "a",
  awayId: "b",
  goals: [],
  reds: [],
  pressure: [],
  quotes,
};

test("Calibrated result forecast normalizes prices in outcome order and rejects invalid books", () => {
  const { result, share } = priceForecast(quotes)!;
  assert.ok(Math.abs(result.reduce((s, p) => s + p, 0) - 1) < 1e-12);
  assert.ok(result[0] > result[1] && result[1] > result[2]);
  assert.ok(Math.abs(share[0] - 0.5 / (0.75 + 1 / 3.5)) < 1e-10);
  assert.notDeepEqual(share, result);
  for (const invalid of [
    quotes.slice(1),
    [...quotes, quotes[1]],
    quotes.map((q) => ({ ...q, price: NaN })),
    quotes.map((q) => ({ ...q, price: 1.2 })),
  ])
    assert.equal(priceForecast(invalid), undefined);
});

test("Price forecasts require fresh, dated pre-match quotes from a supported domestic fixture", () => {
  assert.ok(priceCheck(game, now, now));
  for (const stamp of [undefined, now + 1, now - 2 * DAY - 1])
    assert.equal(priceCheck(game, stamp, now), undefined);
  assert.equal(priceCheck(game, now, Date.parse(game.at)), undefined);
  for (const patch of [
    { neutral: true },
    { score: [0, 0] },
    { ended: true },
    { league: "INT" },
    { quotes: [] },
  ]) {
    assert.equal(priceCheck({ ...game, ...patch }, now, now), undefined);
  }
});

test("A price forecast freezes with its team estimate and is only evaluated on matched games", () => {
  const fixture = data.fixtures.find((f) => f.league === "E0")!;
  const g = { ...game, home: fixture.home, away: fixture.away };
  const context = { ...JSON.parse(data.context), games: [g] };
  const first = track([], context, data.leagues, {}, now, { [data.asOf]: now });
  assert.deepEqual(first[0].price, priceCheck(g, now, now));
  const settled = track(
    first,
    { ...context, games: [{ ...g, quotes: [], score: [1, 0] }] },
    data.leagues,
    {},
    now + DAY,
  );
  const old = { ...settled[0], id: "old", price: undefined, outcome: 2 };
  const summary = report([...settled, old]);
  assert.equal(summary.n, 2);
  assert.equal(summary.paired.n, 1);
  assert.equal(summary.paired.price.accuracy, 1);
  assert.equal(summary.paired.team.loss, -Math.log(first[0].context[0]));
});

import { matchResult, combinedResult } from "./priceModel.ts";

test("Headline uses provider and team probabilities without modifying the independent simulation", () => {
  const team = Object.freeze([0.24, 0.28, 0.48]) as unknown as number[];
  const result = matchResult(game, team, now, now);
  assert.deepEqual(result.combined, result.result);
  assert.deepEqual(result.price, priceCheck(game, now, now));
  assert.ok(result.result[0] > result.result[2]);
  assert.ok(Math.abs(result.result.reduce((s, n) => s + n, 0) - 1) < 1e-12);
  assert.notDeepEqual(result.result, result.price);
  assert.deepEqual(matchResult(game, team, now, now, true).result, team);
  for (const [fixture, checked] of [
    [game, undefined],
    [game, now - 3 * DAY],
    [{ ...game, ended: true }, now],
    [{ ...game, quotes: quotes.slice(1) }, now],
    [{ ...game, league: "CLUB" }, now],
  ] as const) {
    assert.equal(matchResult(fixture, team, checked, now).result, team);
  }
  assert.equal(matchResult(game, team, now, Date.parse(game.at)).result, team);
  assert.ok(
    combinedResult([0, 0, 1], result.price!, now / DAY).every(
      (x) => Number.isFinite(x) && x >= 0,
    ),
  );
});

test("Journal keeps the actual first headline, including when a later lineup changes the result odds", () => {
  const f = data.fixtures.find((g) => g.league === "E0")!;
  const g = { ...game, home: f.home, away: f.away };
  const context = { ...JSON.parse(data.context), games: [g] };
  const checked = { [data.asOf]: now };
  const [first] = track([], context, data.leagues, {}, now, checked);
  assert.deepEqual(
    first.headline,
    matchResult(g, first.context, now, now).result,
  );
  assert.deepEqual(first.updates?.[0].result, first.headline);
  const [second] = track(
    [first],
    { ...context, games: [{ ...g, lineups: [[], []], quotes: [] }] },
    data.leagues,
    {},
    now + 1,
    checked,
  );
  assert.deepEqual(second.headline, first.headline);
  assert.deepEqual(second.price, first.price);
  assert.equal(second.updates?.length, 2);
  const summary = report([
    { ...first, outcome: 0 },
    {
      ...first,
      id: "legacy",
      headline: undefined,
      context: [0.1, 0.2, 0.7],
      outcome: 2,
    },
  ]);
  assert.equal(summary.headline.accuracy, 1);
  assert.equal(summary.confidence[0].accuracy, 1);
});
