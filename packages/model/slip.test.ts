import { adjusted } from "./context.ts";
import { bookMarkets } from "./book.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assess,
  bestMarket,
  shortlist,
  favoriteHandicap,
  eventChoices,
  withPrice,
  type Pick,
  criteria,
  isMajor,
  estimatedOdds,
  quotes,
  rank,
  selection,
  type Quote,
} from "./slip.ts";
import { markets } from "./index.ts";
import type { Context, EventGame } from "./feeds.ts";
import { DAY } from "./fit.ts";
import snapshot from "./snapshot.json" with { type: "json" };

const now = Date.parse(snapshot.asOf + "T08:00:00");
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
test("A high hit probability does not validate an estimated price", () => {
  const pick = { game, label: "Over 0.5 goals", probability: 0.8 };
  assert.equal(
    assess([{ ...pick, estimated: true }])?.verdict,
    "Check estimated prices",
  );
  assert.equal(
    assess([{ ...pick, estimated: true, decision: "Reconsider" }])?.verdict,
    "Review flagged matches",
  );
});
function build(games: EventGame[], stamp = now) {
  return rank(
    {
      context: { ...context, games },
      leagues: snapshot.leagues,
      checked: { [game.at.slice(0, 10)]: stamp },
    },
    {},
    {},
    filter,
    now,
  );
}
test("Decimal inputs allow comma separators and exact prices, reject invalid ranges", () => {
  assert.deepEqual(criteria("1,50", "2.00", 3), filter);
  assert.ok(criteria("1.01", "1.01", 25));
  for (const x of ["", "NaN", "-1", "1.00", "1.505", "1,5.0", "1e2", "3.0"])
    assert.equal(criteria(x, "2", 1), undefined);
  for (const n of [0, -1, 1.5])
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
test("One best qualifying selection per match, uncapped and exactly the requested count", () => {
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
  assert.equal(new Set(result.top.map((x) => x.game.id)).size, 13);
  assert.ok(
    result.top.every((x) => x.label === "Over 1.5 goals" && x.price === 1.5),
  );
  assert.deepEqual(result.draft, result.top.slice(0, 3));
  assert.equal(build(games.slice(0, 2)).draft.length, 2);
});
test("Estimate missing and stale prices only before kickoff", () => {
  const priced: EventGame = {
    ...game,
    quotes: [{ market: "result", side: "home", price: 2 }],
  };
  assert.equal(build([priced]).eligible, 1);
  assert.equal(
    build([
      { ...priced, at: new Date(now).toISOString() },
      { ...priced, score: [1, 0] },
    ]).eligible,
    0,
  );
  for (const result of [
    build([{ ...game, quotes: [] }]),
    build([priced], now - 2 * DAY - 1),
  ]) {
    const pick = result.top[0];
    assert.equal(pick.estimated, true);
    assert.equal(pick.price, estimatedOdds(pick.probability));
    assert.ok(pick.price >= filter.min && pick.price <= filter.max);
  }
  assert.equal(estimatedOdds(0.5), 1.9);
  assert.equal(estimatedOdds(NaN), 0);
  assert.equal(estimatedOdds(0), 0);
  assert.equal(estimatedOdds(1), 0);
});
test("Release data yields ordered picks with in-range prices", () => {
  const real: Context = JSON.parse(snapshot.context);
  const checked = Object.fromEntries(
    real.games.map((g) => [g.at.slice(0, 10), now]),
  );
  const result = rank(
    { context: real, leagues: snapshot.leagues, checked },
    snapshot.players,
    {},
    {
      ...filter,
      from: snapshot.asOf,
      through: new Date(now + 7 * DAY).toISOString().slice(0, 10),
    },
    now,
  );
  assert.ok(result.top.length > 10);
  assert.equal(result.draft.length, 3);
  assert.ok(
    result.top.every(
      (x, i) =>
        x.price >= filter.min &&
        x.price <= filter.max &&
        x.probability > 0 &&
        x.probability < 1 &&
        (!i ||
          (x.decision === "Reconsider" &&
            result.top[i - 1].decision !== "Reconsider") ||
          x.probability <= result.top[i - 1].probability),
    ),
  );
});

test("Local range is inclusive, pins bypass price filters and remain unique", () => {
  const later = {
    ...game,
    id: "later",
    at: new Date(now + DAY + 3600000).toISOString(),
    quotes: [{ market: "result", side: "home", price: 2 } as Quote],
  };
  const data = {
    context: { ...context, games: [later] },
    leagues: snapshot.leagues,
    checked: { [later.at.slice(0, 10)]: now },
  };
  assert.equal(rank(data, {}, {}, filter, now).eligible, 0);
  const d = new Date(later.at);
  const date = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
  const range = { ...filter, from: date, through: date };
  assert.equal(rank(data, {}, {}, range, now).eligible, 1);
  const result = rank(
    data,
    {},
    {},
    { ...range, pinned: { later: "Both to score · Yes" } },
    now,
  );
  assert.equal(result.eligible, 0);
  assert.equal(result.pins[0].estimated, true);
  assert.equal(result.pins[0].price, estimatedOdds(result.pins[0].probability));
  assert.ok(result.pins[0].probability > 0);
});
test("Slip review distinguishes shared exposure and model disagreement", () => {
  const p = {
    game,
    price: 2,
    probability: 0.6,
    alternative: 0.4,
    label: "Draw",
  };
  const result = assess([p, { ...p, probability: 0.5, alternative: 0.5 }])!;
  assert.equal(result.chance, 0.3);
  assert.equal(result.comparison, 0.2);
  assert.equal(result.disputed.length, 1);
  assert.equal(result.repeated.length, 2);
  assert.equal(result.weakest.probability, 0.5);
});
test("A competition name alone cannot qualify a major team", () => {
  for (const [home, away] of [
    ["RSB Berkane", "Simba SC"],
    ["Club Africain", "MC Alger"],
    ["Zamalek", "Young Africans"],
  ]) {
    assert.equal(
      isMajor({ ...game, home, away, tournament: "CAF Champions League" }),
      false,
    );
  }
  assert.ok(isMajor({ ...game, home: "Hull", away: "Man City" }));
});
test("Major teams only leaves a ten-event slip short instead of backfilling", () => {
  const ordinary = {
    ...game,
    home: "Fulham",
    away: "Brentford",
    id: "ordinary",
    tournament: "CAF Champions League",
    quotes: [
      { market: "total", side: "over", line: 0.5, price: 1.55 } as Quote,
    ],
  };
  const major = {
    ...game,
    id: "major",
    quotes: [{ market: "result", side: "home", price: 1.55 } as Quote],
  };
  const data = {
    context: { ...context, games: [ordinary, major] },
    leagues: snapshot.leagues,
    checked: { [game.at.slice(0, 10)]: now },
  };
  assert.equal(rank(data, {}, {}, filter, now).top[0].game.id, "ordinary");
  const strict = { ...filter, major: true, count: 10 };
  const ranked = rank(data, {}, {}, strict, now);
  assert.deepEqual(
    ranked.top.map((p) => p.game.id),
    ["major"],
  );
  assert.equal(ranked.eligible, 1);
  const pinned = rank(
    data,
    {},
    {},
    { ...strict, pinned: { ordinary: "Over 0.5 goals" } },
    now,
  );
  assert.deepEqual(
    pinned.pins.map((p) => p.game.id),
    ["ordinary"],
  );
});
test("After kickoff manual picks remain unpriced until the final", () => {
  const live: EventGame = {
    ...game,
    at: new Date(now - 60000).toISOString(),
    quotes: [{ market: "result", side: "home", price: 2 }],
  };
  const pins = (g: EventGame) =>
    rank(
      {
        context: { ...context, games: [g] },
        leagues: snapshot.leagues,
        checked: { [g.at.slice(0, 10)]: now },
      },
      {},
      {},
      { ...filter, pinned: { [g.id]: g.home + " to win" } },
      now,
    ).pins;
  assert.equal(pins(live)[0].price, 0);
  assert.deepEqual(pins({ ...live, ended: true }), []);
  assert.deepEqual(pins({ ...live, score: [2, 1] }), []);
});

test("Major team filter retains flagged games after unflagged choices", () => {
  const games = ["review1", "review2", "review3", "clear"].map((id) => ({
    ...game,
    id,
  }));
  const changes = Object.fromEntries(
    games.slice(0, 3).map((g) => [
      g.id,
      Array.from("ABCDEFGH", (name, i) => ({
        name: "Player " + name,
        team: i % 2 ? g.home : g.away,
        reason: "Injury",
        defender: i % 3 === 0,
      })),
    ]),
  );
  const criteria = { min: 1.3, max: 4, count: 3, major: true };
  const data = {
    context: { ...context, games },
    leagues: snapshot.leagues,
    checked: {},
  };
  const result = rank(data, {}, changes, criteria, now);
  assert.equal(result.top[0].game.id, "clear");
  assert.deepEqual(
    result.top.slice(1).map((p) => p.decision),
    ["Reconsider", "Reconsider", "Reconsider"],
  );
  const flagged = rank(
    { ...data, context: { ...context, games: games.slice(0, 3) } },
    {},
    changes,
    criteria,
    now,
  );
  assert.equal(flagged.selected.length, 0);
  assert.equal(flagged.draft.length, 3);
  assert.equal(assess(flagged.draft)?.risky.length, 3);
  const narrow = rank(
    data,
    {},
    changes,
    { ...criteria, min: 999, max: 999 },
    now,
  );
  assert.equal(narrow.excluded.odds, 4);
});
test("A quoted line wins a close call but not a materially weaker forecast", () => {
  const estimate = {
    game,
    label: "estimated",
    probability: 0.72,
    price: 1.32,
    estimated: true,
  };
  const quote = { game, label: "quoted", probability: 0.71, price: 1.69 };
  const range = { ...filter, min: 1.3, max: 4 };
  assert.equal(bestMarket([estimate, quote], range), quote);
  assert.equal(
    bestMarket([estimate, { ...quote, alternative: 0.55 }], range),
    estimate,
  );
  assert.equal(
    bestMarket([estimate, { ...quote, alternative: 0.83 }], range),
    estimate,
  );
  assert.equal(
    bestMarket([estimate, { ...quote, price: 1.29 }], range),
    estimate,
  );
});

test("Only a stronger, independent subset is selected automatically", () => {
  const option = (id: string, p: number): Pick => ({
    game: { ...game, id, home: id, away: id + " away" },
    label: "Draw",
    probability: p,
    alternative: p,
    price: 1.4,
    estimated: true,
  });
  const first = option("A", 0.8);
  const second = option("B", 0.72);
  const third = option("C", 0.71);
  const repeated = { ...second, game: { ...second.game, home: "A" } };
  assert.deepEqual(shortlist([first, repeated, second, third], 3), [
    first,
    second,
  ]);
  assert.deepEqual(shortlist([second, third], 3, [first]), [second]);
  assert.deepEqual(
    shortlist([first], 1, [{ ...third, decision: "Reconsider" }]),
    [],
  );
  assert.deepEqual(
    shortlist(
      [
        { ...first, alternative: 0.55 },
        { ...second, estimated: false, price: 1.3 },
        { ...third, decision: "Reconsider" },
      ],
      3,
    ),
    [],
  );
  assert.deepEqual(shortlist([first, second, third], 1), [first]);
});

const barcelonaLines: Quote[] = [
  { market: "result", side: "home", price: 1.13 },
  { market: "result", side: "draw", price: 10 },
  { market: "result", side: "away", price: 15 },
  { market: "total", side: "over", line: 4.5, price: 2 },
  { market: "total", side: "under", line: 4.5, price: 1.8 },
  { market: "handicap", side: "home", line: -2.5, price: 1.83 },
  { market: "handicap", side: "away", line: 2.5, price: 1.87 },
];
test("Reconstruct adjacent handicap prices symmetrically and reject incomplete books", () => {
  const book = bookMarkets(barcelonaLines)!;
  assert.equal(estimatedOdds(book.margin[1]), 1.38);
  const swapped = barcelonaLines.map((q) =>
    q.market === "total" || q.side === "draw"
      ? q
      : {
          ...q,
          side: q.side === "home" ? ("away" as const) : ("home" as const),
        },
  );
  assert.ok(
    Math.abs(1 - bookMarkets(swapped)!.margin[4] - book.margin[1]) < 1e-5,
  );
  assert.equal(bookMarkets(barcelonaLines.slice(1)), undefined);
  assert.equal(
    bookMarkets(barcelonaLines.filter((q) => q.side !== "under")),
    undefined,
  );
  assert.equal(
    bookMarkets(barcelonaLines.map((q) => ({ ...q, price: 1.01 }))),
    undefined,
  );
  const mirror = quotes([
    {
      provider: { name: "DraftKings" },
      pointSpread: { away: { close: { odds: -110, line: -2.5 } } },
    },
  ]);
  assert.equal(
    selection(game, book, mirror[0]).probability,
    1 - book.margin[5],
  );
});
test("A supported favorite handicap is visible without inventing a bookmaker quote", () => {
  const fixture = {
    ...game,
    home: "Barcelona",
    away: "Sociedad",
    quotes: barcelonaLines,
  };
  const report = {
    ...adjusted(
      snapshot.leagues[game.league as keyof typeof snapshot.leagues],
      game,
      context,
      {},
      [],
      now,
    ),
    m: markets(2.889, 1.011),
    challenger: markets(3.661, 0.907),
    decision: "Reconsider" as const,
  };
  const choices = eventChoices(fixture, report, true, true);
  const range = { min: 1.3, max: 4, count: 3 };
  const pick = favoriteHandicap(choices, range)!;
  assert.equal(pick.label, "Barcelona -1.5 handicap");
  assert.equal(pick.priceSource, "market");
  assert.equal(pick.estimated, true);
  assert.equal(pick.price, 1.38);
  assert.equal(bestMarket(choices, range), pick);
  assert.equal(shortlist([pick], 1).length, 0);
  assert.equal(favoriteHandicap(choices, { ...range, max: 1.35 }), undefined);
  const entered = withPrice(pick, "1,32")!;
  assert.equal(entered.priceSource, "entered");
  assert.equal(entered.price, 1.32);
  assert.equal(entered.estimated, false);
  assert.equal(entered.probability, pick.probability);
  assert.ok(entered.alternative! < 1 / entered.price);
  assert.equal(withPrice(pick, "NaN"), undefined);
  assert.equal(withPrice(pick, "0.95"), undefined);
  const stale = eventChoices(fixture, report, false, true).find(
    (p) => p.label === pick.label,
  )!;
  assert.equal(stale.priceSource, "forecast");
  assert.equal(stale.marketProbability, undefined);
  assert.equal(stale.price, 1.7);
  assert.ok(eventChoices(fixture, report, true, false).every((p) => !p.price));
});

test("Market reconstruction reconciles draws, goal totals and main spreads on one score grid", () => {
  const b = bookMarkets(barcelonaLines)!;
  const weight = [1 / 1.13, 1 / 10, 1 / 15],
    sum = weight.reduce((a, b) => a + b);
  const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-5);
  weight.forEach((v, i) => close(b.result[i], v / sum));
  close(b.goals[4], 1.8 / (1.8 + 2));
  close(b.margin[0], 1.87 / (1.87 + 1.83));
  close(b.margin[2], b.result[0]);
  close(b.margin[3], 1 - b.result[2]);
  assert.ok(b.margin.every((x, i) => !i || x >= b.margin[i - 1]));
  assert.ok(b.goals.every((x, i) => !i || x <= b.goals[i - 1]));
  // A 0.5-goal under implies a draw. Reject impossible combinations.
  assert.equal(
    bookMarkets(
      barcelonaLines.map((q) =>
        q.market === "total" ? { ...q, line: 0.5 } : q,
      ),
    ),
    undefined,
  );
});
