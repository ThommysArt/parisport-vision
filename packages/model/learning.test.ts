import { test } from "node:test";
import assert from "node:assert/strict";
import data from "./snapshot.json" with { type: "json" };
import { fit, DAY, epoch, csvRows, windowStart } from "./fit.ts";
import { due, mergeRows, validate, retrain, type Results } from "./retrain.ts";
import { adjusted, projection, momentum } from "./context.ts";
import { commentary, availability, scoreboard, type Context } from "./feeds.ts";
const rows: Results = JSON.parse(data.training),
  cut = epoch(data.asOf);
const context: Context = JSON.parse(data.context);
test("Mobile retraining reproduces bundled ratings and excludes future outcomes", () => {
  for (const [code, model] of Object.entries(data.leagues)) {
    const sample = rows[code];
    assert.ok(sample.every((r) => r[0] >= windowStart(cut) && r[0] < cut));
    const res = retrain(
      [...sample, [cut, "Fake", "Future", 8, 7, 5, 4, 0, 0]],
      cut,
      model.name,
    );
    validate(res.league);
    assert.deepEqual(res.league, model);
    assert.ok(res.hits <= res.n && res.loss >= 0 && res.brier <= res.n);
  }
});
test("Scheduled training becomes due at seven days. No double-count on refresh.", () => {
  assert.equal(due(0, 7 * DAY - 1), false);
  assert.equal(due(0, 7 * DAY), true);
  assert.equal(mergeRows(rows.E0, rows.E0, cut).length, rows.E0.length);
  assert.equal(windowStart(epoch("2026-12-01")), epoch("2016-01-01"));
  assert.equal(windowStart(epoch("2027-07-01")), epoch("2016-01-01"));
  assert.throws(() => csvRows("<html/>", "E0"));
});
test("Pressure proxy responds to early match stats, not future stats", () => {
  const list = rows.E0,
    base = fit(list, cut, "Premier League");
  const changed = structuredClone(list);
  const last = changed.at(-1)!;
  if (last[10] !== undefined) last[10] += 6;
  else last[5] += 6;
  const revised = fit(changed, cut, "Premier League");
  assert.ok(revised.teams[list.at(-1)![1]][0] > base.teams[list.at(-1)![1]][0]);
});
test("Match-specific availability affects all markets and removes an absent scorer", () => {
  const fixture = {
    league: "SP1",
    home: "Real Madrid",
    away: "Barcelona",
    at: data.asOf + "T16:00Z",
  };
  const empty: Context = { ...context, squads: {}, games: [] };
  const f = (absent: boolean) =>
    adjusted(
      data.leagues.SP1,
      fixture,
      empty,
      data.players,
      absent
        ? [
            {
              team: fixture.home,
              name: "Mbappé",
              reason: "International duty",
              defender: false,
            },
          ]
        : [],
      cut * DAY,
    );
  const a = f(true),
    b = f(false);
  assert.ok(
    a.m.home < b.m.home &&
      a.m.result[0] < b.m.result[0] &&
      a.m.goals[2] < b.m.goals[2],
  );
  assert.ok(!a.sides[0].candidates.some((p) => p.name.includes("Mbappé")));
});
test("Profiles conserve scoring rates and 21-day fixtures resolve to real club IDs", () => {
  for (const f of data.fixtures) {
    assert.ok(epoch(f.at) >= cut && epoch(f.at) < cut + 21);
    assert.ok(f.id && f.homeId && f.awayId);
    projection(f, context, [1, 2]).forEach((bins, i) =>
      assert.ok(Math.abs(bins.reduce((a, b) => a + b, 0) - i - 1) < 1e-10),
    );
  }
  assert.ok(context.games.length > 0);
});
test("Live event weights decay, with no future minutes or duplicate plays", () => {
  const play = {
    id: "2",
    period: { number: 1 },
    team: { displayName: "Home" },
    clock: { value: 123 },
    type: { type: "shot-on-target" },
  };
  const feed = commentary({
    header: {
      competitions: [
        {
          status: { type: { state: "in" }, clock: 240 },
          competitors: [
            { homeAway: "home", team: { displayName: "Home" } },
            { homeAway: "away", team: { displayName: "Away" } },
          ],
        },
      ],
    },
    commentary: [{ play }, { play }],
  });
  assert.equal(feed.plays.length, 1);
  const m = momentum(feed.plays);
  assert.equal(m[2], 3);
  assert.ok(m[3] < 3);
  assert.equal(m[7], 0);
  assert.throws(() => scoreboard({}, {}));
});
test("Ignore yellow card watchlists and expired reports", () => {
  assert.deepEqual(
    availability(
      '<table class="items"><th>Yellow cards</th></tbody>',
      {},
      data.asOf,
    ),
    {},
  );
  const news: Context = {
    ...context,
    games: [],
    squads: {
      Liverpool: [
        {
          name: "Player",
          news: "Red card suspension",
          risk: 1,
          attack: true,
          impact: 0.05,
          form: 0,
          date: data.asOf,
          end: data.asOf,
        },
      ],
    },
  };
  const fixture = {
    league: "E0",
    home: "Liverpool",
    away: "Arsenal",
    at: data.asOf + "T13:00Z",
  };
  assert.equal(
    adjusted(data.leagues.E0, fixture, news, {}, [], cut * DAY).sides[0].signals
      .length,
    1,
  );
  assert.equal(
    adjusted(
      data.leagues.E0,
      { ...fixture, at: new Date((cut + 1) * DAY).toISOString() },
      news,
      {},
      [],
      cut * DAY,
    ).sides[0].signals.length,
    0,
  );
});
test("Live summaries can report the minute only in displayClock", () => {
  function minute(displayClock: string, period: number, name = "") {
    return commentary({
      header: {
        competitions: [
          {
            status: { type: { state: "in", name }, displayClock, period },
            competitors: ["home", "away"].map((homeAway) => ({
              homeAway,
              team: {},
            })),
          },
        ],
      },
    }).minute;
  }
  assert.equal(minute("17'", 1), 17);
  assert.equal(minute("HT", 1, "STATUS_HALFTIME"), 45);
  assert.equal(minute("90'+3'", 2), 90);
});
test("A European loss affects the next league forecast only after it happens", () => {
  const match = {
    home: "Liverpool",
    away: "Arsenal",
    league: "E0",
    at: new Date((cut + 1) * DAY).toISOString(),
  };
  const game = {
    ...match,
    league: "Champions League",
    away: "Porto",
    at: new Date((cut - 2) * DAY).toISOString(),
    id: "test",
    homeId: "a",
    awayId: "b",
    goals: [],
    reds: [],
    score: [1, 2],
    pressure: [2.3, 1.15],
  };
  const evaluate = (now: number) =>
    adjusted(
      data.leagues.E0,
      match,
      { ...context, squads: {}, games: [game] },
      {},
      [],
      now * DAY,
    );
  const recent = evaluate(cut),
    future = evaluate(cut - 3);
  assert.equal(future.m.home, future.base.home);
  assert.ok(recent.m.home < recent.base.home);
  assert.equal(recent.sides[0].signals[0].label, "Champions League");
});

import { track, report } from "./audit.ts";
test("Prospective comparison freezes both forecasts and never adds finished games", () => {
  const f = {
    ...data.fixtures[0],
    at: new Date(cut * DAY + 600000).toISOString(),
    goals: [],
    reds: [],
    pressure: [-1, -1],
  };
  const initial = { ...context, games: [f] };
  const start = cut * DAY;
  const before = track([], initial, data.leagues, data.players, start);
  assert.equal(before.length, 1);
  assert.equal(report(before).pending, 1);
  assert.equal(
    track(before, { ...initial, squads: {} }, data.leagues, {}, start + 1),
    before,
  );
  const completed = { ...initial, games: [{ ...f, score: [2, 1] }] };
  const now = start + DAY;
  const after = track(before, completed, data.leagues, {}, now);
  assert.equal(report(after).n, 1);
  assert.equal(report(after).context.loss, -Math.log(before[0].context[0]));
  assert.equal(track([], completed, data.leagues, {}, now).length, 0);
  assert.equal(
    track(after, completed, data.leagues, {}, now + 90 * DAY).length,
    0,
  );
});
test("Football keeps all eligible scorer choices and flags players outside the starting XI", () => {
  const fixture = {
    league: "SP1",
    home: "Real Madrid",
    away: "Barcelona",
    at: data.asOf + "T16:00Z",
    lineups: [["Player 6"], []],
  };
  const squad = Array.from({ length: 14 }, (_, i) => ({
    name: "Player " + i,
    share: 0.05,
    goals: 2,
    apps: 5,
  }));
  const r = adjusted(
    data.leagues.SP1,
    fixture,
    { ...context, squads: {}, games: [] },
    { "Real Madrid": squad },
    [{ team: fixture.home, name: "Player 3", reason: "Out", defender: false }],
    cut * DAY,
  );
  const p = r.sides[0].candidates;
  assert.equal(p.length, 13);
  assert.equal(p[0].name, "Player 6");
  assert.ok(!p[0].bench && p.slice(1).every((x) => x.bench));
  assert.ok(!p.some((x) => x.name === "Player 3"));
});
