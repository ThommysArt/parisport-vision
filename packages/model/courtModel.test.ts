import test from "node:test";
import assert from "node:assert/strict";
import { analyze, eventLines, pointGap } from "./courtModel.ts";
import { ratingDays, scheduleMargin } from "./nbaFeatures.ts";
import {
  availability,
  asOf,
  courtHistory,
  history,
  scout,
} from "./courtSources.ts";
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
  for (const stat of ["assists", "rebounds", "threes"])
    assert.ok(
      chosen.lines.some(
        (x) => x.label === "Bench guard " + stat + " if active",
      ),
    );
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

test("NBA ratings use earlier, unique finals and keep old results out of box averages", () => {
  const g = game("NBA");
  g.sides[0].id = "A";
  g.sides[1].id = "B";
  const tip = Date.parse(g.at);
  function final(id: string, days: number) {
    const m = structuredClone(g);
    m.id = id;
    m.at = new Date(tip - days * 86400000).toISOString();
    m.state = "final";
    m.sides[0].points = 111;
    m.sides[1].points = 90;
    return m;
  }
  const old = final("old", 180);
  const recent = final("recent", 2);
  const feed = [
    final(g.id, 9),
    final("not-yet-known", 0.5),
    final("invalid", 3),
    old,
    recent,
    recent,
    final("expired", ratingDays + 1),
  ];
  feed[2].at = "invalid";
  const { rows, schedule } = courtHistory(g, feed, now, ratingDays);
  assert.deepEqual(
    rows[0].map((r) => r.game.id),
    ["recent"],
  );
  assert.deepEqual(
    schedule.filter(({ game }) => game.sides[0].id === "A").map((x) => x.age),
    [2, 180],
  );
  assert.ok(Math.abs(scheduleMargin(g, schedule).weight - 0.08) < 1e-12);
  assert.equal(scheduleMargin(g, []).weight, 0);
});

test("NBA margin ratings discount older games, cap blowouts and respect strength of schedule", () => {
  const g = game("NBA");
  g.neutral = true;
  const result = (a: string, b: string, margin: number, age: number) => {
    const m = structuredClone(g);
    m.sides[0].id = a;
    m.sides[1].id = b;
    m.sides[0].points = 100 + margin;
    m.sides[1].points = 100;
    m.state = "final";
    return { game: m, age };
  };
  const rating = (...games: ReturnType<typeof result>[]) =>
    scheduleMargin(g, games).margin;
  const win = result("2", "17", 25, 4);
  assert.equal(rating(win), rating(result("2", "17", 60, 4)));
  assert.ok(rating(win) > rating({ ...win, age: 150 }));
  const common = result("2", "other", 5, 4);
  assert.ok(
    rating(common, result("other", "third", 20, 7)) >
      rating(common, result("other", "third", -20, 7)),
  );
  assert.equal(rating(win), -rating(result("17", "2", 25, 4)));
});

test("NBA quarter sampling preserves the requested scoring tempo", () => {
  const g = game("NBA");
  const total = (scenario: number) => {
    const line = analyze(g, [], now, scenario, undefined, 1200).lines[0];
    return line.values.reduce((a, b) => a + b, 0) / line.values.length;
  };
  // Two 6% scenarios should be about 12% apart. Centering historical
  // quarters on the new forecast used to attenuate that to about 7%.
  const relative = total(3) / total(4);
  assert.ok(relative > 1.1 && relative < 1.16);
});

for (const tour of ["ATP", "WTA"] as const) {
  test(
    tour +
      " treats paired rankings as separate evidence and ignores one-sided ranks or seeds",
    () => {
      const g = game(tour);
      const predict = () => analyze(g, [], now, 0, undefined, 600).wins[0];
      const unranked = predict();
      g.sides[0].rank = 1;
      g.sides[1].seed = 90;
      assert.equal(predict(), unranked);
      g.sides[1].rank = 0;
      assert.equal(predict(), unranked);
      g.sides[1].rank = 90;
      const favorite = predict();
      g.sides[0].rank = 90;
      g.sides[1].rank = 1;
      assert.ok(predict() < favorite);
    },
  );
}

test("Tennis retirements warn without moving form and short sets cannot produce regulation markets", () => {
  const g = game("ATP");
  const m = structuredClone(g);
  m.id = "prior";
  m.at = new Date(now - 86400000).toISOString();
  m.state = "final";
  m.status = "Retired";
  m.sides[0].periods = [0, 0];
  m.sides[1].periods = [6, 4];
  m.sides[0].winner = false;
  m.sides[1].winner = true;
  const a = analyze(g, [m], now, 0, undefined, 300);
  assert.ok(a.warnings.some((w) => w.includes("Retired")));
  assert.deepEqual(a.wins, analyze(g, [], now, 0, undefined, 300).wins);
  g.title = "Next Gen ATP Finals";
  assert.equal(analyze(g, [], now).lines.length, 0);
});

test("NBA pregame winner and six-point lines agree and do not depend on the simulation seed", () => {
  const g = game("NBA");
  const a = analyze(g, [], now, 0, undefined, 60);
  const b = analyze({ ...g, id: "another" }, [], now, 0, undefined, 400);
  assert.deepEqual(a.wins, b.wins);
  assert.equal(a.wins[0] + a.wins[1], 1);
  a.wins.forEach((p, i) => {
    const cover = (o: typeof a) =>
      o.markets.find((m) => m.label === g.sides[i].name + " by 6+")!.p;
    assert.ok(cover(a) < p);
    assert.equal(cover(a), cover(b));
  });
});

test("Opponents' shooting efficiency is discounted while their shot volume stays informative", () => {
  const g = game("NBA");
  const past = structuredClone(g);
  past.sides[1].id = "other";
  past.sides[0].points = 102;
  past.sides[1].points = 100;
  const score = (three: number, attempts: number) => {
    past.sides[1].box = {
      three,
      attempts,
      ast: 0,
      reb: 0,
      made: 0,
      shots: 0,
      ft: 0,
    };
    return scheduleMargin(g, [{ game: past, age: 5 }]).margin;
  };
  assert.ok(score(15, 30) > score(9, 30));
  assert.ok(score(15, 30) > score(15, 40));
});

test("Tennis point ratings respect player order, court, rank and optional pack fields", () => {
  const a = [0.02, 0.01, 0.03, -0.05, 0];
  const b = [0, 0, 0, 0, 0];
  for (const tour of ["ATP", "WTA"] as const) {
    const p = pointGap(tour, "Hard", a, b)!;
    assert.ok(p > 0);
    assert.equal(pointGap(tour, "Hard", b, a), -p);
    assert.ok(pointGap(tour, "Clay", a, b)! < 0);
    assert.ok(pointGap(tour, "Hard", a, b, Math.log(20))! > p);
    assert.equal(pointGap(tour, "Hard", undefined, b), undefined);
    assert.equal(pointGap(tour, "Hard", a, [0, 0]), undefined);
    assert.equal(pointGap(tour, "Hard", a, [0, 0, 0, NaN, 0]), undefined);
  }
});

test("Only a scheduled tennis match with two tour ranks can replace missing serve history", () => {
  const g = game("WTA");
  g.sides[1].name = "Unknown entrant";
  g.sides[0].rank = 2;
  g.sides[1].seed = 6;
  assert.deepEqual(analyze(g, [], now).wins, []);
  g.sides[1].rank = 47;
  const a = analyze(g, [], now);
  assert.ok(a.wins[0] > 0.5 && a.wins[0] < 0.95);
  assert.equal(a.wins[0] + a.wins[1], 1);
  const legacy = { before: now, profiles: new Map(), serve: { base: 0.58 } };
  const ranksOnly = analyze(g, [], now, 0, undefined, 200, legacy);
  assert.deepEqual(ranksOnly.lines, []);
  assert.ok(ranksOnly.wins[0] > 0.5);
  const snapshot = { ...legacy, serve: { base: 0.58, ace: 0.035, df: 0.05 } };
  const debut = analyze(g, [], now, 0, undefined, 200, snapshot);
  assert.ok(debut.warnings.some((w) => w.includes("Tour averages")));
  assert.ok(
    debut.lines.some(
      (l) => l.label === "Unknown entrant aces" && l.values.some((n) => n > 0),
    ),
  );
  assert.throws(
    () =>
      analyze(g, [], now, 0, undefined, 200, { ...snapshot, before: now + 1 }),
    /Future/,
  );
  assert.deepEqual(analyze(g, [], Date.parse(g.at)).wins, []);
  assert.deepEqual(analyze({ ...g, state: "live" }, [], now).wins, []);
  assert.deepEqual(analyze(g, [], now, 4).wins, []);
  g.sides[0].periods = [6];
  assert.deepEqual(analyze(g, [], now).wins, []);
});

test("WTA uses the set-length correction only before play with paired service evidence", () => {
  const g = game("WTA");
  const prematch = analyze(g, [], now, 0, undefined, 400);
  const probability = (label: string) =>
    prematch.markets.find((m) => m.label === label)!.p;
  assert.ok(prematch.context.some((s) => s.includes("WTA set length")));
  assert.ok(
    Math.abs(
      probability("Sets 2–1") +
        probability("Sets 1–2") -
        probability("Deciding set"),
    ) < 1e-10,
  );
  assert.ok(
    Math.abs(
      probability("Sets 2–1") + probability("Sets 2–0") - prematch.wins[0],
    ) < 1e-10,
  );
  const live = game("WTA");
  live.state = "live";
  live.sides[0].periods = [2];
  live.sides[1].periods = [1];
  for (const other of [live, game("ATP")]) {
    assert.ok(
      !analyze(other, [], now, 0, undefined, 400).context.some((s) =>
        s.includes("WTA set length"),
      ),
    );
  }
});
