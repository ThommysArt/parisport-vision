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
