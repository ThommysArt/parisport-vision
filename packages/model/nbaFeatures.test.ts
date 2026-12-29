import test from "node:test";
import assert from "node:assert/strict";
import type { Game } from "./courts.ts";
import {
  matchStrength,
  matchupCorrection,
  scheduleMargin,
} from "./nbaFeatures.ts";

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

test("NBA road load excludes neutral, older and future games", () => {
  const schedule = season();
  const g = matchup("A", "B");
  const trip = matchup("C", "A");
  trip.state = "final";
  trip.neutral = false;
  trip.sides[0].points = 115;
  trip.sides[1].points = 118;
  const withTrip = (age: number) => [{ game: trip, age }, ...schedule];
  assert.equal(matchupCorrection(g, withTrip(2)), -0.15);
  assert.equal(matchupCorrection(g, withTrip(10)), -0.15);
  assert.equal(matchupCorrection(g, withTrip(10.01)), 0);
  assert.equal(matchupCorrection(g, withTrip(-1)), 0);
  assert.equal(matchupCorrection(g, withTrip(0)), 0);
  assert.equal(matchupCorrection(g, withTrip(2).slice(0, 20)), 0);
  trip.neutral = true;
  assert.equal(matchupCorrection(g, withTrip(2)), 0);
});

test("Repeat wins shrink the duplicated matchup signal symmetrically", () => {
  const g = matchup("A", "B");
  const previous = matchup("A", "B");
  previous.id = "older";
  previous.state = "final";
  previous.sides[0].points = 100;
  previous.sides[1].points = 94;
  const schedule = [{ game: previous, age: 1 }, ...season()];
  const adjustment = matchupCorrection(g, schedule);
  assert.ok(Math.abs(adjustment + 14 / 31) < 1e-10);
  assert.equal(matchupCorrection(matchup("B", "A"), schedule), -adjustment);
  assert.equal(matchupCorrection({ ...g, id: "older" }, schedule), 0);
  assert.equal(matchupCorrection(g, Array(26).fill(schedule[0])), -3);
});

test("A two-point defense adjustment needs five complete boxes for both teams", () => {
  const g = matchup("A", "B");
  const schedule = season();
  for (const { game } of schedule) {
    game.sides[1].box = {
      made: game.sides[0].id === "A" ? 39 : 34,
      three: 9,
      shots: 75,
      attempts: 25,
      ast: 20,
      reb: 40,
      ft: 12,
    };
  }
  const adjustment = matchupCorrection(g, schedule);
  assert.equal(adjustment, -0.5);
  const base = matchStrength(g, schedule, 0);
  assert.equal(base.correction, adjustment);
  delete schedule[0].game.sides[1].box;
  assert.equal(matchupCorrection(g, schedule), 0);
  assert.ok(
    Math.abs(matchStrength(g, schedule, 0).margin - base.margin + adjustment) <
      1e-10,
  );
});

import { nbaOpening, nbaOpeningShift } from "./nbaFeatures.ts";
import { parseBoard } from "./courts.ts";
import { analyze } from "./courtModel.ts";
import { courtHistory } from "./courtSources.ts";

const quote = {
  provider: { id: "100" },
  homeTeamOdds: { team: { id: "A" } },
  awayTeamOdds: { team: { id: "B" } },
  moneyline: {
    home: { open: { odds: "-200" }, close: { odds: "+400" } },
    away: { open: { odds: "+170" }, close: { odds: "-550" } },
  },
  pointSpread: {
    home: { open: { line: "-5.5" } },
    away: { open: { line: "+5.5" } },
  },
};
test("Pregame odds use matched home and away opening prices, never closing lines", () => {
  const line = nbaOpening([quote], "A", "B")!;
  assert.ok(Math.abs(line.logit - Math.log((2 / 3) * 2.7)) < 1e-10);
  assert.equal(line.source, "moneyline");
  assert.equal(nbaOpening([quote], "B", "A"), undefined);
  assert.equal(
    nbaOpening([{ ...quote, provider: { id: "59" } }], "A", "B"),
    undefined,
  );
  const incomplete = { ...quote, moneyline: undefined };
  assert.deepEqual(nbaOpening([incomplete], "A", "B"), {
    source: "spread",
    logit: 5.5 / 8.4,
  });
  assert.equal(
    nbaOpening(
      [{ ...incomplete, pointSpread: { home: { open: { line: "-3" } } } }],
      "A",
      "B",
    ),
    undefined,
  );
  const g = matchup("A", "B");
  const [parsed] = parseBoard("NBA", {
    events: [
      {
        name: "League",
        competitions: [
          {
            id: g.id,
            date: g.at,
            competitors: ["B", "A"].map((id, i) => ({
              id,
              homeAway: i ? "home" : "away",
              team: { displayName: id },
              score: "0",
            })),
            odds: [quote],
            status: {
              type: {
                name: "STATUS_SCHEDULED",
                state: "pre",
                shortDetail: "",
                description: "",
                completed: false,
              },
            },
          },
        ],
      },
    ],
  });
  assert.deepEqual(parsed.nbaOpening, line);
  const at = Date.parse(g.at);
  assert.ok(nbaOpeningShift(parsed, at - 1, 0, -1, 8.4)! > 1);
  assert.equal(nbaOpeningShift(parsed, at, 0, 0, 8.4), undefined);
  assert.equal(nbaOpeningShift(parsed, at - 1, 1, 0, 8.4), undefined);
  assert.equal(
    nbaOpeningShift({ ...parsed, state: "live" }, at - 1, 0, 0, 8.4),
    undefined,
  );
  parsed.sides[1].points = 1;
  assert.equal(nbaOpeningShift(parsed, at - 1, 0, 0, 8.4), undefined);
});
test("NBA winner-only projections extend opening week while preserving the total gate", () => {
  const g = matchup("A", "B"),
    now = Date.parse(g.at) - 1;
  const history = season().map(({ game, age }, j) => ({
    ...game,
    id: "old" + j,
    at: new Date(now - (age + 150) * 86400000).toISOString(),
  }));
  const r = analyze(g, history, now);
  assert.equal(r.wins.length, 2);
  assert.ok(r.wins[0] > r.wins[1]);
  assert.equal(r.ranges.length, 0);
  assert.equal(analyze(g, history, now, 1).wins.length, 0);
  assert.equal(analyze(g, history, now + 1).wins.length, 0);
  assert.equal(analyze(g, history.slice(0, 12), now).wins.length, 0);
});
test("NBA schedule excludes other games that could still be running at tipoff", () => {
  const g = matchup("A", "B");
  const test = season()
    .slice(0, 2)
    .map(({ game }, j) => ({
      ...game,
      at: new Date(Date.parse(g.at) - (j + 5) * 3600000).toISOString(),
    }));
  const { schedule } = courtHistory(g, test, Date.parse(g.at));
  assert.deepEqual(
    schedule
      .filter((r) => r.game.sides[0].id === "A" || r.game.sides[0].id === "B")
      .map((r) => r.age),
    [0.25],
  );
});
test("The November venue correction leaves neutral games unchanged", () => {
  const g = { ...matchup("A", "B"), at: "2025-11-18T00:00Z" };
  assert.equal(matchStrength(g, season(), 0).recalibration, 0);
  assert.ok(
    matchStrength({ ...g, neutral: false }, season(), 0).recalibration > 0,
  );
});
