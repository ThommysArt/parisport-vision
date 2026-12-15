import test from "node:test";
import assert from "node:assert/strict";
import { analyze, eventLines } from "./courtModel.ts";
import { availability, asOf, history, scout } from "./courtSources.ts";
import { type Game, emptyLibrary, pickEvent, pickWinner } from "./courts.ts";
const now = Date.parse(asOf) + 3600000;
function game(tour: Game["tour"]): Game {
  const names =
    tour === "NBA"
      ? ["Boston Celtics", "Brooklyn Nets"]
      : tour === "ATP"
        ? ["Carlos Alcaraz", "Jannik Sinner"]
        : ["Iga Swiatek", "Aryna Sabalenka"];
  return {
    id: tour + ":next",
    tour,
    sport: tour === "NBA" ? "Basketball" : "Tennis",
    at: new Date(now + 86400000).toISOString(),
    timed: true,
    title: "Wimbledon · Final",
    state: "scheduled",
    status: "Scheduled",
    venue: "",
    sides: [
      { id: "2", name: names[0], periods: [] },
      { id: "17", name: names[1], periods: [] },
    ],
  };
}
test("NBA combines team histories, rotation minutes, availability and adjustable lines", async (t) => {
  const g = game("NBA");
  const rows = history(g, [], now);
  assert.equal(rows[0].length, 15);
  t.mock.method(globalThis, "fetch", async (url: string) =>
    Response.json(
      url.endsWith("injuries")
        ? {
            injuries: [
              {
                id: "2",
                injuries: [
                  {
                    athlete: { id: "9", displayName: "Player Nine" },
                    status: "Out",
                    date: asOf,
                  },
                ],
              },
            ],
          }
        : {
            boxscore: {
              players: [
                {
                  team: { id: "2" },
                  statistics: [
                    {
                      names: ["MIN", "PTS", "3PT", "REB", "AST"],
                      athletes: [
                        {
                          athlete: { id: "9", displayName: "Player Nine" },
                          stats: ["34", "28", "4-10", "8", "7"],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          },
    ),
  );
  const report = await scout(g, rows, new AbortController().signal);
  const missing = analyze(g, [], now, 0, report, 400);
  const healthy = analyze(
    g,
    [],
    now,
    0,
    { ...report, injuries: [[], []] },
    400,
  );
  assert.ok(missing.wins[0] < healthy.wins[0]);
  assert.ok(healthy.metrics.some((m) => m.label === "Passes / game"));
  assert.ok(healthy.ranges.some((m) => m.label === "Player Nine pts"));
  assert.ok(!missing.ranges.some((m) => m.label === "Player Nine pts"));
  assert.equal(missing.periods.length, 4);
  assert.ok(
    analyze(g, [], now, 3, report, 400).ranges[0].band[1] >
      analyze(g, [], now, 4, report, 400).ranges[0].band[1],
  );
  const l = eventLines(missing, {})[0],
    raised = eventLines(missing, { [l.label]: l.at + 10 })[0];
  assert.ok(l.options[0].percent > raised.options[0].percent);
  assert.equal(l.options[0].percent + l.options[1].percent, 100);
  const slip = pickEvent(
    pickWinner(emptyLibrary, g, g.sides[0].name, now),
    g,
    l.options[0].label,
    now,
  );
  assert.equal(slip.picks[g.id].market, true);
  assert.deepEqual(pickEvent(slip, g, l.options[0].label, now), emptyLibrary);
  assert.deepEqual(
    pickEvent(
      emptyLibrary,
      { ...g, state: "final" },
      l.options[0].label,
      now + 86400000,
    ),
    emptyLibrary,
  );
});
for (const tour of ["ATP", "WTA"] as const)
  test(
    tour +
      " simulates valid sets, return points, aces, limited fitness and sparse histories",
    () => {
      const g = game(tour),
        a = analyze(g, [], now, 0, undefined, 400);
      assert.equal(a.periods.length, tour === "ATP" ? 5 : 3);
      assert.ok(a.context[0].includes("title match"));
      assert.ok(a.wins[0] > analyze(g, [], now, 4, undefined, 400).wins[0]);
      assert.ok(a.lines.some((l) => l.label.includes("aces")));
      assert.ok(a.metrics.some((m) => m.label === "Return points won"));
      assert.ok(
        Math.abs(
          a.markets
            .filter((m) => m.label.startsWith("Sets "))
            .reduce((x, m) => x + m.p, 0) - 1,
        ) < 1e-8,
      );
      assert.ok(
        a.ranges.every((r) => r.band[0] <= r.band[1] && r.band[1] <= r.band[2]),
      );
      assert.deepEqual(analyze(g, [], now, 0, undefined, 400).wins, a.wins);
      assert.ok(analyze(g, [], now + 86400000).markets.length);
      assert.equal(
        analyze({ ...g, state: "final" }, [], now).markets.length,
        0,
      );
      const story = {
        headline: g.sides[0].name + " withdraws with injury",
        published: asOf,
      };
      assert.equal(
        availability(
          [
            story,
            { ...story, published: g.at },
            { ...story, headline: "Other player withdraws" },
          ],
          g,
          now,
        ).length,
        1,
      );
      g.sides[1].name = "Unknown entrant";
      assert.equal(analyze(g, [], now).lines.length, 0);
    },
  );
test("Selecting a reserve changes player lines without moving team probabilities", () => {
  const g = game("NBA");
  const p = {
    name: "Bench guard",
    id: "42",
    pts: 15,
    ast: 5,
    reb: 4,
    three: 2,
    minutes: 23,
  };
  const report = {
    rosters: [[], []],
    sample: [0, 0],
    injuries: [[], []],
    logs: { "42": [p, p, p] },
  };
  const baseline = analyze(g, [], now, 0, report, 400);
  const chosen = analyze(
    g,
    [],
    now,
    0,
    { ...report, selected: ["42", ""] },
    400,
  );
  assert.deepEqual(chosen.wins, baseline.wins);
  assert.ok(chosen.ranges.some((x) => x.label === "Bench guard pts"));
  assert.ok(!baseline.ranges.some((x) => x.label === "Bench guard pts"));
  const absent = analyze(
    g,
    [],
    now,
    0,
    {
      ...report,
      selected: ["42", ""],
      injuries: [[{ ...p, status: "Out", date: asOf }], []],
    },
    400,
  );
  assert.ok(!absent.ranges.some((x) => x.label === "Bench guard pts"));
});
test("Age, height and observed career are reported for known tour players", () => {
  for (const tour of ["ATP", "WTA"] as const) {
    const a = analyze(game(tour), [], now, 0, undefined, 100);
    for (const label of [
      "Age at match",
      "Height",
      "Years observed",
      "Matches since 2016",
    ]) {
      const values = a.metrics.find((m) => m.label === label)?.values;
      assert.ok(
        values?.some((v) => v !== "—"),
        tour + " " + label,
      );
    }
  }
});
test("NBA live simulations respect points, clock, overtime and missing splits", () => {
  const g = game("NBA");
  g.state = "live";
  g.period = 4;
  g.clock = 30;
  g.sides[0].points = 122;
  g.sides[1].points = 92;
  const late = analyze(g, [], now);
  assert.ok(late.live);
  assert.equal(late.wins[0], 1);
  assert.ok(late.lines[0].values.every((x) => x >= 214));
  assert.ok(!late.lines.some((l) => l.label === "First half"));
  g.period = 5;
  g.sides[1].points = 127;
  assert.ok(analyze(g, [], now).wins[1] > 0.95);
  delete g.clock;
  assert.deepEqual(
    analyze(g, [], now).wins,
    analyze(game("NBA"), [], now).wins,
  );
});
test("Tennis resumes a partial set after a tie-break and preserves observed games", () => {
  const g = game("WTA");
  g.state = "live";
  g.sides[0].periods = [7, 5];
  g.sides[1].periods = [6, 0];
  const a = analyze(g, [], now);
  assert.equal(a.flow[0].left, 1);
  assert.ok(a.wins[0] > 0.95);
  assert.ok(a.lines[0].values.every((x) => x >= 19));
  assert.equal(a.markets.find((m) => m.label === "Any tie-break")?.p, 1);
  assert.ok(a.lines.some((l) => l.label === "Remaining points"));
  assert.ok(
    pickEvent(emptyLibrary, g, "Total games over 20.5", now, 0.6).picks[g.id],
  );
  g.sides[1].periods = [];
  assert.equal(analyze(g, [], now).live, undefined);
});
