import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreboard } from "./feeds.ts";
import { DAY } from "./fit.ts";
import { matchResult } from "./priceModel.ts";
import { openingResult } from "./quotes.ts";

const now = Date.parse("2026-05-01T11:00Z");
const book = {
  provider: { id: "100", name: "DraftKings" },
  moneyline: {
    home: { open: { odds: "-200" }, close: { odds: "+400" } },
    draw: { open: { odds: "+300" }, close: { odds: "+250" } },
    away: { open: { odds: "+450" }, close: { odds: "-150" } },
  },
};
function fixture(id: string, state = "pre", timeValid = true) {
  const events = [
    {
      id: "1",
      uid: "s:600~l:" + id + "~e:1",
      date: "2026-05-01T12:00Z",
      status: { type: { state } },
      competitions: [
        {
          timeValid,
          neutralSite: true,
          competitors: ["A", "B"].map((displayName, i) => ({
            homeAway: i ? "away" : "home",
            team: { id: String(i), displayName },
          })),
          odds: [book],
        },
      ],
    },
  ];
  return scoreboard({ events }, { "0": "A", "1": "B" })[0];
}

test("International headlines use a single opening book while slips retain listed prices", () => {
  for (const id of ["606", "775"]) {
    const game = fixture(id);
    assert.deepEqual(
      game.openingResult?.map((q) => q.price),
      [1.5, 4, 5.5],
    );
    assert.deepEqual(
      game.quotes?.map((q) => q.price),
      [5, 3.5, 1.67],
    );
    const team = [0.24, 0.28, 0.48];
    const { result, price } = matchResult(game, team, now, now);
    assert.ok(price && result[0] > result[2]);
    assert.ok(Math.abs(result.reduce((s, p) => s + p, 0) - 1) < 1e-12);
    assert.notDeepEqual(result, price);
    const reverse = game.openingResult!.map(
      (q) =>
        ({
          ...q,
          side:
            q.side === "away" ? "home" : q.side === "home" ? "away" : "draw",
        }) as const,
    );
    const swapped = matchResult(
      { ...game, openingResult: reverse },
      team.toReversed(),
      now,
      now,
    );
    result.forEach((v, i) =>
      assert.ok(Math.abs(v - swapped.result[2 - i]) < 1e-12),
    );
    for (const patch of [
      { openingResult: undefined },
      { score: [0, 0] },
      { ended: true },
    ])
      assert.equal(
        matchResult({ ...game, ...patch }, team, now, now).result,
        team,
      );
    for (const checked of [undefined, now - 3 * DAY, now + 1])
      assert.equal(matchResult(game, team, checked, now).result, team);
    assert.equal(
      matchResult(game, team, now, Date.parse(game.at)).result,
      team,
    );
    assert.equal(matchResult(game, team, now, now, true).result, team);
  }
  assert.equal(fixture("700").openingResult, undefined);
  assert.equal(fixture("606", "in").openingResult, undefined);
  assert.equal(fixture("775", "pre", false).openingResult, undefined);
});

test("The opener cannot be assembled from separate providers or closing lines", () => {
  const { home, draw, away } = book.moneyline;
  const partial = {
    ...book,
    moneyline: { home, away, draw: { close: draw.close } },
  };
  const other = { provider: { id: "58" }, moneyline: { draw } };
  assert.equal(openingResult([partial, other]), undefined);
  assert.equal(
    openingResult([{ ...book, provider: { id: "999" } }]),
    undefined,
  );
  assert.deepEqual(
    openingResult([partial, { ...other, moneyline: book.moneyline }]),
    openingResult([book]),
  );
  for (const odds of ["1", "2.50", "-120x", "NaN", "-100000000", undefined]) {
    assert.equal(
      openingResult([
        { ...book, moneyline: { home, away, draw: { open: { odds } } } },
      ]),
      undefined,
    );
  }
});
