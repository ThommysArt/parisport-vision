import { test } from "node:test";
import assert from "node:assert/strict";
import { criteria, quotes, rank, selection, type Quote } from "./slip.ts";
import { markets } from "./index.ts";
import type { Context, EventGame } from "./feeds.ts";
import { DAY } from "./fit.ts";
import snapshot from "./snapshot.json" with { type: "json" };

const now = Date.parse(snapshot.asOf);
const game: EventGame = {
  ...snapshot.fixtures[0],
  at: new Date(now + 3600000).toISOString(),
  goals: [],
  reds: [],
  pressure: [-1, -1],
};
const context: Context = {
  ...JSON.parse(snapshot.context),
  games: [],
  squads: {},
};
const filter = { min: 1.5, max: 2, count: 3 };
function build(games: EventGame[], stamp = now) {
  return rank(
    {
      context: { ...context, games },
      leagues: snapshot.leagues,
      checked: { [snapshot.asOf]: stamp },
    },
    {},
    {},
    filter,
    now,
  );
}
test("Decimal inputs allow comma separators and exact prices, reject invalid ranges", () => {
  assert.deepEqual(criteria("1,50", "2.00", 3), filter);
  assert.ok(criteria("1.01", "1.01", 10));
  for (const x of ["", "NaN", "-1", "1.00", "1.505", "1,5.0", "1e2", "3.0"])
    assert.equal(criteria(x, "2", 1), undefined);
  for (const n of [0, 11, 1.5])
    assert.equal(criteria("1.01", "3", n), undefined);
});
test("Use only supported latest prices and ignore missing, wrong book and push lines", () => {
  const book = {
    provider: { name: "DraftKings" },
    moneyline: {
      home: { close: { odds: "+150" } },
      draw: { open: { odds: "+110" } },
      away: { close: { odds: "-200" } },
    },
    total: {
      under: { close: { line: "u2.5", odds: "+100" } },
      over: { close: { line: "o3", odds: "+120" } },
    },
    pointSpread: {
      home: { close: { line: "-0.25", odds: "+110" } },
      away: { close: { line: "+1.5", odds: "-150" } },
    },
  };
  assert.deepEqual(
    quotes([null, { ...book, provider: { name: "unknown" } }]),
    [],
  );
  assert.deepEqual(quotes([book]), [
    { market: "result", side: "home", price: 2.5 },
    { market: "result", side: "away", price: 1.5 },
    { market: "total", side: "under", line: 2.5, price: 2 },
    { market: "handicap", side: "away", line: 1.5, price: 1.67 },
  ]);
});
test("Odds map to the right team and half-goal settlement", () => {
  const m = markets(2, 1);
  const p = (q: Quote) => selection(game, m, q).probability;
  assert.equal(p({ market: "result", side: "draw", price: 2 }), m.result[1]);
  assert.equal(
    p({ market: "total", side: "under", line: 2.5, price: 2 }),
    1 - m.goals[2],
  );
  assert.equal(
    p({ market: "handicap", side: "away", line: 1.5, price: 2 }),
    1 - m.margin[1],
  );
  assert.equal(
    p({ market: "handicap", side: "home", line: -1.5, price: 2 }),
    m.margin[1],
  );
});
test("One best qualifying selection per match, capped at ten and exactly the requested count", () => {
  const games: EventGame[] = Array.from({ length: 13 }, (_, i) => ({
    ...game,
    id: String(i),
    quotes: [
      { market: "total", line: 1.5, side: "over", price: 1.5 },
      { market: "total", line: 0.5, side: "over", price: 1.49 },
      { market: "total", line: 4.5, side: "over", price: 2 },
    ],
  }));
  const result = build([...games, games[0]]);
  assert.equal(result.eligible, 13);
  assert.equal(new Set(result.top.map((x) => x.game.id)).size, 10);
  assert.ok(
    result.top.every((x) => x.label === "Over 1.5 goals" && x.price === 1.5),
  );
  assert.deepEqual(result.selected, result.top.slice(0, 3));
  assert.equal(build(games.slice(0, 2)).selected.length, 0);
});
test("Never use kicked-off, finished, unpriced or stale fixtures", () => {
  const priced: EventGame = {
    ...game,
    quotes: [{ market: "result", side: "home", price: 2 }],
  };
  assert.equal(build([priced]).eligible, 1);
  assert.equal(
    build([
      game,
      { ...priced, at: new Date(now).toISOString() },
      { ...priced, score: [1, 0] },
    ]).eligible,
    0,
  );
  assert.equal(build([priced], now - 2 * DAY - 1).eligible, 0);
});
test("Release data yields ordered picks with real in-range prices", () => {
  const real: Context = JSON.parse(snapshot.context);
  const checked = Object.fromEntries(
    real.games.map((g) => [g.at.slice(0, 10), now]),
  );
  const result = rank(
    { context: real, leagues: snapshot.leagues, checked },
    snapshot.players,
    {},
    filter,
    now,
  );
  assert.equal(result.top.length, 10);
  assert.equal(result.selected.length, 3);
  assert.ok(
    result.top.every(
      (x, i) =>
        x.price >= filter.min &&
        x.price <= filter.max &&
        x.probability > 0 &&
        x.probability < 1 &&
        (!i || x.probability <= result.top[i - 1].probability),
    ),
  );
});
