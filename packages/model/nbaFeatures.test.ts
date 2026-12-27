import test from "node:test";
import assert from "node:assert/strict";
import type { Game } from "./courts.ts";
import { matchStrength, scheduleMargin } from "./nbaFeatures.ts";

function matchup(a: string, b: string): Game {
  return {
    id: a + b,
    sport: "Basketball",
    tour: "NBA",
    title: "",
    venue: "",
    at: "2026-01-15T00:00:00Z",
    timed: true,
    state: "scheduled",
    status: "",
    neutral: true,
    sides: [
      { id: a, name: a, periods: [] },
      { id: b, name: b, periods: [] },
    ],
  };
}

function season(recent = 0) {
  // Both teams face the same pool. A wins most games by a small margin
  // before a run of heavy losses. B does the reverse.
  return Array.from({ length: 60 }, (_, j) => {
    const team = j % 2 ? "A" : "B";
    const game = matchup(team, "other" + (j % 9));
    const age = j + 2;
    const margin = (team === "A" ? 1 : -1) * (j < 2 * recent ? -24 : 5);
    game.sides[0].points = 100 + margin;
    game.sides[1].points = 100;
    game.state = "final";
    game.at = new Date(Date.parse(game.at) - age * 86400000).toISOString();
    return { game, age };
  });
}

test("NBA margin keeps the previous blend for sparse and narrow schedules", () => {
  const g = matchup("A", "B");
  const narrow = season().map(({ game, age }) => {
    game.sides[1].id = "common";
    return { game, age };
  });
  for (const schedule of [[], season().slice(0, 38), narrow]) {
    const previous = scheduleMargin(g, schedule);
    const out = matchStrength(g, schedule, 3);
    assert.equal(out.ensemble, false);
    assert.equal(out.margin, 3 + previous.weight * (previous.margin - 3));
    assert.equal(out.scale, 8.4);
  }
});

test("NBA ensemble reverses on a neutral court and discounts October certainty", () => {
  const g = matchup("A", "B");
  const schedule = season();
  const out = matchStrength(g, schedule, -7);
  const inverse = matchStrength(matchup("B", "A"), schedule, 7);
  assert.equal(out.ensemble, true);
  assert.ok(out.margin > 0);
  assert.ok(Math.abs(out.margin + inverse.margin) < 1e-10);
  assert.equal(out.disagreement, false);
  assert.equal(out.scale, 8.4);
  const early = matchStrength(
    { ...g, at: "2026-10-25T00:00:00Z" },
    schedule,
    -7,
  );
  assert.equal(early.margin, out.margin);
  assert.ok(early.scale > out.scale);
  // A full schedule supplies the margin independently of the ridge total.
  assert.equal(matchStrength(g, schedule, 30).margin, out.margin);
});

test("NBA warns when the recent margin and longer win record favor opposite sides", () => {
  const g = matchup("A", "B");
  const schedule = season(6);
  const out = matchStrength(g, schedule, 0);
  assert.equal(out.disagreement, true);
  assert.ok(Number.isFinite(out.margin));
  const incomplete = matchup("B", "A");
  incomplete.sides[0].points = 104;
  assert.deepEqual(
    matchStrength(g, [{ game: incomplete, age: 1 }, ...schedule], 0),
    out,
  );
});
