import pack from "./snapshot.json" with { type: "json" };
const synthetic = "testOnly" in pack;
import { clearFeeds, configureFeeds, type Entry } from "./feedCache.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseBoard,
  reconcileGames,
  score,
  describe,
  pickWinner,
  emptyLibrary,
  toggleSaved,
  schedule,
  tennisRankLabel,
  dayRange,
  gameDay,
  upcoming,
} from "./courts.ts";

const now = Date.parse("2026-12-13T12:00Z");
const match = {
  id: "42",
  date: "2026-12-14T20:00Z",
  status: {
    type: {
      name: "STATUS_SCHEDULED",
      state: "pre",
      completed: false,
      description: "Scheduled",
      shortDetail: "Scheduled",
    },
  },
  competitors: ["A", "B"].map((displayName, i) => ({
    id: String(i + 1),
    team: { displayName },
    athlete: { displayName },
    homeAway: i ? "home" : "away",
    records: [{ type: "total", summary: i ? "12-3" : "4-8" }],
    score: i ? "100" : "90",
    linescores: [{ value: i ? 3 : 6 }, { value: i ? 4 : 6 }],
  })),
};
const [nba] = parseBoard("NBA", {
  events: [{ name: "Game", competitions: [match] }],
});
const draw = {
  events: [
    {
      name: "Open",
      groupings: ["mens-singles", "womens-singles", "mens-doubles"].map(
        (slug) => ({ grouping: { slug }, competitions: [match] }),
      ),
    },
  ],
};
const [tennis] = parseBoard("ATP", draw);

test("home first, normalized estimates until confirmed final", () => {
  assert.equal(nba.sides[0].name, "B");
  const p = describe(nba, [], now).percent!;
  assert.equal(p[0] + p[1], 100);
  assert.ok(p[0] > 50);
  assert.equal(score(nba, now), "Scheduled");
  assert.equal(
    score({ ...nba, state: "final", status: "Final" }, now),
    "Final · 100–90",
  );
  assert.deepEqual(describe(nba, [], Date.parse(nba.at)).percent, p);
  assert.deepEqual(describe({ ...nba, state: "live" }, [], now).percent, p);
  assert.equal(
    describe({ ...nba, state: "final" }, [], now).percent,
    undefined,
  );
});

test("singles only, tour isolation, tentative dates and set scores", () => {
  assert.equal(parseBoard("WTA", draw).length, 1);
  assert.equal(parseBoard("ATP", draw).length, 1);
  assert.equal(tennis.id, "ATP:42");
  assert.equal(
    score({ ...tennis, state: "final", status: "Final" }, now),
    "Final · 6–3  6–4",
  );
  assert.equal(describe(tennis, [], now).percent, undefined);
  const ranked = structuredClone(tennis);
  ranked.sides[0].rank = 3;
  ranked.sides[1].rank = 52;
  assert.ok(describe(ranked, [], now).percent![0] > 50);
  const tbc = { ...tennis, timed: false };
  assert.equal(gameDay(tbc), "2026-12-14");
  assert.equal(upcoming(tbc, Date.parse("2026-12-14T12:00Z")), false);
  assert.deepEqual(dayRange("2026-03-29").slice(6, 9), [
    "2026-03-28",
    "2026-03-29",
    "2026-03-30",
  ]);
});

test("form uses only earlier finals, newest first, and excludes other tours", () => {
  const previous = (id: string, winner: boolean, at: string) => ({
    ...structuredClone(tennis),
    state: "final" as const,
    id,
    at,
    sides: [
      { ...tennis.sides[0], winner },
      { ...tennis.sides[1], winner: !winner },
    ] as typeof tennis.sides,
  });
  const older = previous("a", false, "2026-12-10T12:00Z");
  const latest = previous("b", true, "2026-12-12T12:00Z");
  latest.sides[1].name = "Latest opponent";
  older.sides[1].name = "Earlier opponent";
  const info = describe(
    tennis,
    [older, latest, { ...older, tour: "WTA" }, previous("c", true, tennis.at)],
    now,
  );
  assert.deepEqual(info.stats[0].form, ["W", "L"]);
  assert.match(
    info.stats[0].notes,
    /W vs Latest opponent · L vs Earlier opponent/,
  );
  assert.match(info.explanation, /High uncertainty/);
});
test("saved and unpriced manual picks are independent, one per game", () => {
  const saved = toggleSaved(emptyLibrary, nba);
  const first = pickWinner(saved, nba, "A", now);
  const both = pickWinner(pickWinner(first, nba, "B", now), tennis, "A", now);
  assert.equal(Object.keys(both.picks).length, 2);
  assert.equal(both.picks[nba.id].winner, "B");
  assert.equal(first.picks[nba.id].winner, "A");
  assert.deepEqual(toggleSaved(both, nba).saved, {});
  assert.deepEqual(pickWinner(first, nba).picks, {});
  assert.deepEqual(
    pickWinner(saved, { ...nba, state: "final" }, "A", Date.parse(nba.at))
      .picks,
    {},
  );
});
test("partial and complete ESPN failures preserve usable fixtures and communicate gaps", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("/atp/scoreboard")) return Response.json(draw);
    throw Error("offline");
  });
  const signal = new AbortController().signal;
  const partial = await schedule("Tennis", "2026-12-13", signal);
  assert.equal(partial.games.length, 1);
  assert.equal(tennisRankLabel("ATP", partial.games[0].sides[0]), undefined);
  assert.match(partial.warning, /incomplete/);
  mock.mock.mockImplementation(async () =>
    Response.json({ error: "unavailable" }),
  );
  await clearFeeds();
  const failed = await schedule("Tennis", "2026-12-13", signal);
  assert.equal(failed.games.length, 0);
  assert.match(failed.warning, /schedule unavailable/);
});
test("ATP and WTA singles ranks stay separate from each other and from draw seeds", async (t) => {
  await clearFeeds();
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("/scoreboard")) {
      const seeded = {
        ...match,
        competitors: match.competitors.map((p) => ({
          ...p,
          curatedRank: { current: 3 },
        })),
      };
      return Response.json({
        events: [
          {
            ...draw.events[0],
            groupings: draw.events[0].groupings.map((g) => ({
              ...g,
              competitions: [seeded],
            })),
          },
        ],
      });
    }
    const type = url.includes("/atp/") ? "atp" : "wta";
    return Response.json({
      rankings: [
        {
          type,
          ranks: [{ current: type === "atp" ? 9 : 26, athlete: { id: "1" } }],
        },
      ],
    });
  });
  const { games } = await schedule(
    "Tennis",
    "2026-12-13",
    new AbortController().signal,
  );
  assert.deepEqual(
    Object.fromEntries(
      games.map((game) => [
        game.tour,
        game.sides.map((side) => tennisRankLabel(game.tour, side)),
      ]),
    ),
    { ATP: ["ATP #9", undefined], WTA: ["WTA #26", undefined] },
  );
  assert.ok(games.every((game) => game.sides.every((side) => side.seed === 3)));
  await clearFeeds();
});
test("NBA refresh keeps today's persisted fixtures through an ESPN failure", async (t) => {
  const disk = new Map<string, Entry>();
  const store = {
    read: async (url: string) => disk.get(url),
    write: async (entry: Entry) => {
      disk.set(entry.url, entry);
    },
    clear: async () => disk.clear(),
  };
  configureFeeds(store);
  t.after(clearFeeds);
  let time = Date.parse("2026-12-14T20:01Z");
  let broken = false;
  let cleared = false;
  const today = "2026-12-14";
  const liveBoard = {
    events: [
      {
        name: "Game",
        competitions: [
          {
            ...match,
            status: {
              type: {
                ...match.status.type,
                name: "STATUS_IN_PROGRESS",
                state: "in",
              },
            },
          },
        ],
      },
    ],
  };
  t.mock.method(Date, "now", () => time);
  const fetch = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (!url.includes("dates=20261214")) return Response.json({ events: [] });
    if (broken) return Response.json({ message: "Temporarily unavailable" });
    return Response.json(cleared ? { events: [] } : liveBoard);
  });
  const signal = new AbortController().signal;
  const initial = await schedule("Basketball", today, signal);
  assert.equal(initial.games[0].state, "live");
  assert.match(fetch.mock.calls[0].arguments[0], /dates=20261213/);
  assert.ok([...disk.values()].some((entry) => entry.until === time + 20000));

  // Reset the in-memory cache while leaving the stored entries for the next load.
  configureFeeds({ ...store, clear: async () => {} });
  await clearFeeds();
  configureFeeds(store);
  time += 30000;
  broken = true;
  const calls = fetch.mock.callCount();
  const cached = await schedule("Basketball", today, signal, true);
  assert.equal(fetch.mock.callCount(), calls);
  assert.deepEqual(cached.games, initial.games);
  const partial = await schedule("Basketball", today, signal);
  assert.deepEqual(partial.games, initial.games);
  assert.match(partial.warning, /cached fixtures/);

  broken = false;
  cleared = true;
  const recovered = await schedule("Basketball", today, signal);
  assert.deepEqual(recovered, { games: [], warning: "" });
});
import { courtReport, footballReport } from "./matchReport.ts";
test("Final basketball report keeps home ordering, lead reversals, overtime and incidents", () => {
  const data = {
    header: {
      id: "42",
      competitions: [{ status: { type: { completed: true } } }],
    },
    boxscore: {
      teams: [
        {
          team: { id: "1" },
          statistics: [{ name: "blocks", displayValue: "7" }],
        },
      ],
    },
    plays: [
      [2, 0],
      [2, 3],
      [2, 5],
      [5, 5],
      [7, 5],
    ].map(([homeScore, awayScore], i) => ({
      id: String(i),
      scoringPlay: true,
      homeScore,
      awayScore,
      period: { number: i < 4 ? 4 : 5 },
      clock: { displayValue: "01:45" },
      text: i === 4 ? "Game-winning shot" : "Basket " + i,
    })),
  };
  const r = courtReport(nba, data);
  assert.deepEqual(r.stats.find((x) => x.label === "Blocks")?.values, [
    "—",
    "7",
  ]);
  assert.match(r.notes[0], /2 lead changes.*A.*5–0/);
  assert.equal(r.flow.at(-1)?.label, "OT1");
  assert.equal(r.events.at(-1)?.time, "OT1 01:45");
  assert.throws(
    () => courtReport(nba, { header: { id: "wrong" } }),
    /confirmed final/,
  );
});
test("A tennis report joins historical rates in either draw order only for matching sets and dates", () => {
  const player = (name: string, periods: number[], winner: boolean) => ({
    name,
    id: name,
    periods,
    winner,
  });
  const g: typeof tennis = {
    ...tennis,
    at: "2026-07-12T13:00:00Z",
    state: "final",
    sides: [
      player("Alexander Zverev", [7, 6, 3, 4], false),
      player("Jannik Sinner", [6, 7, 6, 6], true),
    ],
  };
  const rates = (game: typeof g) =>
    courtReport(game).stats.find((s) => s.label === "Service points won")
      ?.values;
  const recap = courtReport(g);
  assert.equal(recap.rallies.length, 45);
  assert.ok(!recap.notes.some((n) => n.includes("GER,") || n.includes("ITA,")));
  assert.equal(
    recap.rallies.reduce((sum, g) => sum + g.points.length, 0),
    synthetic ? 186 : 275,
  );
  assert.match(recap.events.at(-1)!.text, /Sinner converted match point/);
  assert.ok(
    recap.boards.some(
      (b) => b.title === "Pressure by set" && b.metrics.length === 8,
    ),
  );
  assert.ok(recap.notes.some((n) => n.includes("totals differ")));
  assert.deepEqual(recap.stats.find((x) => x.label === "Points won")?.values, [
    synthetic ? "85" : "128",
    synthetic ? "100" : "140",
  ]);
  assert.deepEqual(
    recap.players.map((team) => team[0].cells.ACE),
    synthetic ? ["7", "8"] : ["17", "15"],
  );
  assert.equal(
    courtReport({ ...g, at: "2026-09-11T00:00:00Z" }).rallies.length,
    0,
  );
  const reverse = courtReport({ ...g, sides: [g.sides[1], g.sides[0]] });
  assert.deepEqual(
    reverse.rallies.map((x) => x.values),
    recap.rallies.map((x) => x.values.toReversed()),
  );
  const direct = rates(g);
  assert.ok(direct?.every((v) => v.endsWith("%")));
  assert.deepEqual(
    rates({ ...g, sides: [g.sides[1], g.sides[0]] }),
    direct?.toReversed(),
  );
  assert.equal(rates({ ...g, at: "2026-09-11T00:00:00Z" }), undefined);
  assert.equal(
    rates({
      ...g,
      sides: [g.sides[0], { ...g.sides[1], periods: [6, 7, 6, 7] }],
    }),
    undefined,
  );
});
test("Football report keeps incidents, normalized passing, pressure and player contributions", () => {
  const fixture = {
    id: "50",
    league: "E0",
    at: "2026-10-10",
    home: "North",
    away: "South",
    homeId: "100",
    awayId: "101",
    goals: [],
    reds: [],
    score: [1, 0],
    pressure: [0, 0],
  };
  const header = {
    id: "50",
    competitions: [
      {
        status: { type: { state: "post", completed: true } },
        competitors: [
          { team: { id: "100", displayName: "North" }, homeAway: "home" },
          { team: { id: "101", displayName: "South" }, homeAway: "away" },
        ],
      },
    ],
  };
  const team = { id: "100" };
  const play = {
    id: "p",
    team,
    clock: { value: 300, displayValue: "5'" },
    period: { number: 1 },
    type: { type: "goal" },
    text: "Opening goal",
  };
  const r = footballReport(fixture, {
    header,
    commentary: [{ play }],
    keyEvents: [
      play,
      { ...play, id: "q", text: "Injury delay", type: { type: "injury" } },
    ],
    boxscore: {
      teams: [
        {
          team,
          statistics: [
            { name: "accuratePasses", displayValue: "141" },
            { name: "totalPasses", displayValue: "150" },
            { name: "passPct", displayValue: "0.9" },
          ],
        },
      ],
    },
    rosters: [
      {
        team,
        roster: [
          {
            athlete: { displayName: "Sharp" },
            starter: true,
            stats: [{ name: "totalGoals", value: 1 }],
          },
        ],
      },
    ],
  });
  assert.deepEqual(r.flow[0].values, [5, 0]);
  assert.equal(r.events.length, 2);
  assert.equal(r.stats.find((x) => x.label === "Pass Pct")?.values[0], "94.0%");
  assert.equal(r.players[0][0].line, "1 G");
});

import { courtGroups, selectMode, slipReview, slipMode } from "./courtSlip.ts";
import { opponents, hypothetical } from "./courtDetail.ts";
import { playerTable } from "./playerTable.ts";
import supplements from "./result-supplements.json" with { type: "json" };
test("Mixed is opt-in and excludes finished and unpriced legacy probabilities", () => {
  const lib = pickWinner(
    pickWinner(emptyLibrary, nba, "A", now, 0.6),
    tennis,
    "B",
    now,
    0.75,
    true,
  );
  assert.equal(slipReview([], lib, now).all.length, 0);
  const mixed = selectMode(lib, 3);
  assert.equal(slipMode(mixed), 3);
  const review = slipReview([], mixed, now);
  assert.equal(review.all.length, 2);
  assert.equal(review.combined, 0);
  assert.equal(review.assessment?.risky.length, 1);
  assert.ok(Math.abs(review.assessment!.chance - 0.45) < 1e-10);
  assert.equal(courtGroups(lib, now, "Tennis").eligible.length, 1);
  assert.equal(courtGroups(lib, Date.parse(nba.at)).eligible.length, 2);
  lib.picks[nba.id].game = { ...nba, state: "final" };
  assert.equal(courtGroups(lib, Date.parse(nba.at)).eligible.length, 1);
  assert.equal(
    courtGroups(pickWinner(emptyLibrary, nba, "B", now), now).eligible.length,
    0,
  );
});
test("Each matchup pool has distinct opponents and validates the format", () => {
  for (const tour of ["NBA", "ATP", "WTA"] as const) {
    const pool = opponents(tour);
    assert.ok(pool.length >= 30);
    const match = hypothetical(tour, pool, 5, now);
    assert.equal(match.tour, tour);
    assert.equal(match.bestOf, tour === "ATP" ? 5 : 3);
    assert.throws(() => hypothetical(tour, [pool[0], pool[0]]));
  }
});
test("Supplementary data requires matching scores and preserves the whole scoring line", () => {
  const [id, entry] = Object.entries(
    JSON.parse(supplements.nba) as Record<
      string,
      { scores: number[]; periods: Record<string, number[]> }
    >,
  ).find(([, e]) => Object.keys(e.periods).length)!;
  const game = structuredClone(nba);
  game.state = "final";
  game.id = "NBA:" + id;
  game.sides.forEach((s, i) => (s.points = entry.scores[i]));
  const r = courtReport(game);
  assert.deepEqual(
    [0, 1].map((i) => r.flow.reduce((a, f) => a + f.values[i], 0)),
    entry.scores,
  );
  assert.ok(r.players.every((t) => t.length > 4));
  assert.ok(r.stats.some((s) => s.label === "Clutch points"));
  const table = playerTable(r.players[0], "PTS");
  assert.ok(
    Number(table.sorted[0].cells.PTS) >= Number(table.sorted[1].cells.PTS),
  );
  game.sides[0].points++;
  assert.equal(courtReport(game).players[0].length, 0);
  const [key, [at, score]] = Object.entries(
    JSON.parse(supplements.football) as Record<string, [string, number[]]>,
  )[0];
  const [league, home, away] = key.split("|");
  const soccer = {
    id: "1",
    homeId: "2",
    awayId: "3",
    league,
    home,
    away,
    at,
    score,
    goals: [],
    reds: [],
    pressure: [0, 0],
  };
  assert.ok(footballReport(soccer).stats.some((s) => s.label === "Half-time"));
  assert.equal(footballReport({ ...soccer, at: "2019-01-01" }).stats.length, 0);
});

import { tennisArchive } from "./matchReport.ts";
test("Tennis archive separates repeated draws even with the same players and scores", () => {
  const games = tennisArchive();
  assert.equal(games.length, new Set(games.map((g) => g.id)).size);
  const rematches = games.filter(
    (g) =>
      g.sides[0].name === "Rafael Jodar" &&
      g.sides[1].name === "Arthur Fils" &&
      g.sides[0].periods.join() === "7,6",
  );
  assert.equal(rematches.length, 2);
  for (const game of rematches) {
    const report = courtReport(game);
    assert.ok(report.rallies.length);
    assert.equal(report.players[0].length, 1);
    assert.ok(report.events.at(-1)?.text.includes("converted match point"));
  }
});
test("A feed refresh closes saved and pinned games without changing the selected probability", () => {
  const lib = pickWinner(toggleSaved(emptyLibrary, nba), nba, "B", now, 0.65);
  const live = reconcileGames(lib, [{ ...nba, state: "live" }]);
  assert.equal(live.picks[nba.id].probability, 0.65);
  assert.equal(courtGroups(live, now).eligible.length, 1);
  const final = reconcileGames(live, [{ ...nba, state: "final" }]);
  assert.equal(final.saved[nba.id].state, "final");
  assert.equal(courtGroups(final, now).eligible.length, 0);
  assert.equal(reconcileGames(final, [nba]), final);
});
