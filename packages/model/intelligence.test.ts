import { test } from "node:test";
import assert from "node:assert/strict";
import snapshot from "./snapshot.json" with { type: "json" };
import scouting from "./scouting.json" with { type: "json" };
import { adjusted } from "./context.ts";
import { fit, DAY, epoch, csvRows, type Row } from "./fit.ts";
import {
  attach,
  trainSpecialists,
  simulate,
  analogues,
} from "./specialists.ts";
import { type Context, teamSheet, scoreboard } from "./feeds.ts";
import { type Results, validate, retrain } from "./retrain.ts";
import { track } from "./audit.ts";
import { conditions } from "./conditions.ts";
const cut = epoch(snapshot.asOf),
  now = cut * DAY;
const context: Context = {
  ...JSON.parse(snapshot.context),
  scouting: JSON.parse(scouting.pack),
};
const domestic: Results = JSON.parse(snapshot.training);
const world: Results = JSON.parse(snapshot.world);
test("Coverage reaches January 2016, chronologically, without duplicate training fixtures", () => {
  for (const rows of Object.values({ ...world, ...domestic })) {
    assert.ok(
      rows[0][0] >= epoch("2016-01-01") && rows[0][0] < epoch("2016-04-01"),
    );
    assert.ok(
      rows.every((r, i) => r[0] < cut && (!i || r[0] >= rows[i - 1][0])),
    );
    assert.equal(
      new Set(rows.map((r) => JSON.stringify(r.slice(0, 3)))).size,
      rows.length,
    );
  }
});
test("Actual xG accepts zero, distinguishes missing values and never uses halftime scores", () => {
  const text =
    "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HxG,AxG\nE0,01/10/26,A,B,1,1,D,1,0,0,3.8";
  const sample = csvRows(text, "E0");
  assert.deepEqual(sample[0].slice(9), [0, 0, 3.8]);
  const model = fit(sample, cut, "League");
  sample[0][7] = 0;
  sample[0][8] = 1;
  assert.deepEqual(fit(sample, cut, "League").base, model.base);
  assert.equal(csvRows(text.replace(",0,3.8", ",,3.8"), "E0")[0].length, 9);
});
test("Global pools fit, validate, and produce finite neutral-site predictions", () => {
  for (const [code, rows] of Object.entries(world)) {
    const { league, n, loss } = retrain(rows, cut, code);
    validate(league);
    assert.ok(n && Number.isFinite(loss));
    attach(league, rows, cut);
    const games = context.games.filter(
      (g) => g.league === code && Date.parse(g.at) >= now,
    );
    assert.ok(games.length);
    for (const g of games) {
      const predict = (home: string, away: string) =>
        adjusted(
          league,
          { ...g, home, away, neutral: true },
          { ...context, games: [], squads: {} },
          {},
          [],
          now,
        );
      const r = predict(g.home, g.away),
        reverse = predict(g.away, g.home);
      assert.ok(Math.abs(r.m.home - reverse.m.away) < 1e-10);
      assert.ok(r.risk !== undefined && r.risk > 0 && r.risk < 1);
      assert.ok(analogues(r.expert, cut).every((x) => x.day < cut));
    }
  }
});
test("The online specialist and reviewer cannot see future goals", () => {
  const future: Row = [cut, "Future", "Arsenal", 19, 0, -1, -1, 0, 0];
  const sample = domestic.E0.slice(-200);
  assert.deepEqual(
    trainSpecialists([...sample, future], cut),
    trainSpecialists(sample, cut),
  );
});
test("Both teams need 11 unique starters before kickoff and revisions preserve earlier forecasts", () => {
  const g = context.games.find(
    (g) => g.league === "E0" && Date.parse(g.at) > now,
  )!;
  const kick = Date.parse(g.at);
  const payload = {
    header: {
      id: g.id,
      competitions: [{ date: g.at, status: { type: { state: "pre" } } }],
    },
    rosters: [g.homeId, g.awayId].map((id) => ({
      team: { id },
      roster: Array.from({ length: 11 }, (_, i) => ({
        starter: true,
        athlete: { displayName: id + "-" + i },
      })),
    })),
  };
  const sheet = teamSheet(payload, g, kick - 60000);
  assert.equal(sheet?.length, 2);
  assert.equal(teamSheet(payload, g, kick), undefined);
  payload.rosters[1].roster.pop();
  assert.equal(teamSheet(payload, g, kick - 60000), undefined);
  const first = track(
    [],
    { ...context, games: [g] },
    snapshot.leagues,
    snapshot.players,
    kick - 3600000,
  );
  const next = track(
    first,
    { ...context, games: [{ ...g, lineups: sheet }] },
    snapshot.leagues,
    snapshot.players,
    kick - 60000,
  );
  assert.equal(next[0].updates?.length, 2);
  assert.deepEqual(next[0].context, first[0].context);
  assert.ok(next[0].updates?.every((u) => u.at < kick));
});
test("International schedule aliases, tournament and neutral venue survive ingestion", () => {
  const events = [
    {
      uid: "s:600~l:606~e:4",
      id: "4",
      date: "2026-06-15T12:00Z",
      status: { type: { state: "pre" } },
      competitions: [
        {
          neutralSite: true,
          competitors: ["Türkiye", "Czechia"].map((displayName, i) => ({
            homeAway: i ? "away" : "home",
            team: { id: String(i), displayName },
          })),
        },
      ],
    },
  ];
  const [g] = scoreboard({ events }, {});
  assert.deepEqual(
    [g.home, g.away, g.league, g.tournament, g.neutral],
    ["Turkey", "Czech Republic", "INT", "World Cup", true],
  );
  const weather = {
    hourly: {
      time: ["2026-06-15T12:00"],
      temperature_2m: [29],
      precipitation: [0],
      wind_speed_10m: [null],
    },
  };
  assert.equal(conditions(weather, g), undefined);
});
test("Simulation respects full time, game state, deterministic seeds and probability mass", () => {
  assert.deepEqual(simulate([2, 1], 100, 90, [0, 1]).results, [0, 0, 1]);
  const r = simulate([1.7, 1.3], 2000);
  assert.deepEqual(r, simulate([1.7, 1.3], 2000));
  assert.ok(simulate([1.7, 1.3], 2000, 75, [0, 2]).results[0] < r.results[0]);
  for (const p of [r.results, r.first])
    assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-10);
});

import { recentProfile, completedSheets } from "./recent.ts";
test("Recent team sheets cannot enter a profile before their match and stale inputs expire", () => {
  const game = context.games.find((g) => g.score)!;
  const roster = Array.from({ length: 11 }, (_, i) => ({
    starter: true,
    athlete: { displayName: "Player " + i, id: String(i) },
  }));
  const data = {
    header: {
      id: game.id,
      competitions: [{ status: { type: { completed: true } } }],
    },
    rosters: [{ team: { id: game.homeId }, roster }],
  };
  const sheet = completedSheets(data, game)[game.home];
  const kick = Date.parse(sheet.at);
  assert.equal(recentProfile([sheet], undefined, kick), undefined);
  assert.equal(
    recentProfile([sheet], undefined, kick + DAY)!.roster.length,
    11,
  );
  assert.equal(recentProfile([sheet], undefined, kick + 43 * DAY), undefined);
});
test("A red card reduces the shorthanded side's simulated win probability", () => {
  const score = [0, 0],
    load = [0, 0];
  const full = simulate([1.5, 1.5], 10000, 45);
  const card = simulate([1.5, 1.5], 10000, 45, score, load, 0, [1, 0]);
  assert.ok(card.results[0] < full.results[0]);
  assert.ok(card.results[2] > full.results[2]);
  assert.throws(() => simulate([Infinity, 1], 2));
});
test("Combined absences are graded once and ordinary absences are informational", () => {
  const match = snapshot.fixtures[0];
  const rows = domestic.E0.slice(-200);
  const model = fit(rows, cut, "League");
  attach(model, rows, cut);
  const edits = [match.home, match.away].flatMap((team) =>
    ["One", "Two", "Three"].map((name) => ({
      team,
      name,
      reason: "Injury",
      defender: false,
    })),
  );
  const r = adjusted(model, match, { ...context, squads: {} }, {}, edits, now);
  assert.notEqual(r.decision, "Abstain");
  assert.deepEqual(
    r.warnings
      .filter((w) => w.title === "Squad disruption")
      .map((w) => w.level),
    ["Watch"],
  );
  const routine = adjusted(
    model,
    match,
    { ...context, squads: {} },
    {},
    edits.filter((e) => e.name !== "Three"),
    now,
  );
  assert.equal(
    routine.warnings.find((w) => w.title === "Routine absences")?.level,
    "Info",
  );
  assert.notEqual(routine.decision, "Abstain");
});

import { reviewReport } from "./audit.ts";
import { news } from "./news.ts";
test("Warning evaluation includes abstentions and compares each stage on the same games", () => {
  const entry = {
    id: "1",
    kickoff: new Date(now + 7200000).toISOString(),
    recorded: now,
    base: [0.5, 0.2, 0.3],
    context: [0.6, 0.2, 0.2],
    decision: "Abstain",
    outcome: 2,
    updates: [
      {
        at: now + 3600000,
        stage: "Lineups",
        decision: "Qualify",
        result: [0.2, 0.2, 0.6],
      },
    ],
  };
  const a = reviewReport([
    entry,
    { ...entry, id: "2", outcome: 0, decision: "Publish", updates: [] },
    { ...entry, id: "3", outcome: undefined },
  ]);
  assert.deepEqual(
    [a.n, a.alerts, a.missed, a.caught, a.keptAccuracy],
    [2, 1, 1, 1, 1],
  );
  assert.deepEqual(
    a.stages.map((v) => [v.stage, v.n, v.accuracy, v.initial]),
    [["Lineups", 1, 1, 0]],
  );
});
test("News requires a current dated, team-tagged source on the provider's domain", () => {
  const a = {
    id: 1,
    headline: "New manager appointed",
    links: { web: { href: "https://www.espn.com/soccer/1" } },
    categories: [{ type: "team", teamId: 29 }],
    published: new Date(now - 86400000).toISOString(),
  };
  const reports = news(
    {
      articles: [
        a,
        { ...a, published: new Date(now + 1).toISOString() },
        { ...a, categories: [] },
        { ...a, links: { web: { href: "https://espn.com.invalid/" } } },
        { ...a, published: "2019-10-10" },
      ],
    },
    now,
  );
  assert.equal(reports.length, 1);
  assert.equal(reports[0].topic, "Coach change");
  assert.deepEqual(reports[0].teams, ["29"]);
});

import { perspectives, treeForecast } from "./tree.ts";
import forest from "./trees.json" with { type: "json" };
test("Shared trees respect the training date and the direction of neutral matchups", () => {
  const vector = [1, 0, 0.6, 0.13, -0.27, 0.2, 1, -0.16, 0.2];
  const away = perspectives(vector, "INT")[1].slice(0, 9);
  const a = treeForecast(forest, vector, "INT", now)!;
  const b = treeForecast(forest, away, "INT", now)!;
  assert.equal(
    forest.count,
    Object.values({ ...world, ...domestic }).reduce((n, r) => n + r.length, 0),
  );
  assert.equal(treeForecast(forest, vector, "INT", now - 1), undefined);
  assert.deepEqual([a.home, a.away], [b.away, b.home]);
  assert.ok(
    a.home > 0 &&
      a.away > 0 &&
      Math.abs(a.result.reduce((s, n) => s + n, 0) - 1) < 1e-10,
  );
});

test("Scoring windows respect time left, scoreless paths and team timing", () => {
  const rates = [Array(18).fill(0), Array(18).fill(0)];
  rates[1][17] = 1;
  const r = simulate([1, 1], 2000, 45, [0, 0], [0, 0], 0, [0, 0], 71921, rates);
  assert.deepEqual(r.windows[2], [0, 0, 0]);
  assert.deepEqual(r.windows[3], [0, 1, 0]);
  assert.ok(r.windows[5][2] > 0.5 && r.windows[5][0] === 0);
});
test("Persistent chance deficits adjust rates and preserve opponent identities", () => {
  const match = snapshot.fixtures[0];
  const model = { ...snapshot.leagues.E0 };
  const rows: Row[] = Array.from({ length: 10 }, (_, i) => [
    cut - 30 + i * 3,
    match.home,
    match.away,
    0,
    2,
    0.25,
    2.4,
    0,
    1,
  ]);
  attach(model, rows, cut);
  const r = adjusted(
    model,
    match,
    { ...context, squads: {}, games: [] },
    {},
    [],
    now,
  );
  assert.equal(
    r.warnings.find((w) => w.title === "Sustained slump")?.level,
    "Info",
  );
  assert.ok(r.sides[0].attack < 0);
  assert.equal(r.expert?.teams[0].opponents[0].name, match.away);
  assert.equal(r.expert?.teams[1].opponents[0].venue, "A");
});
test("A substitute keeps minutes and finishing stats without becoming a starter", () => {
  const game = context.games.find((g) => g.score)!;
  const roster = Array.from({ length: 13 }, (_, i) => ({
    starter: i < 11,
    athlete: { displayName: "Player " + i, id: String(i) },
    stats:
      i === 11
        ? [
            { name: "subIns", value: 1 },
            { name: "totalGoals", value: 1 },
          ]
        : [],
  }));
  const summary = {
    header: {
      id: game.id,
      competitions: [{ status: { type: { completed: true } } }],
    },
    rosters: [{ team: { id: game.homeId }, roster }],
    keyEvents: [
      {
        type: { type: "substitution" },
        participants: [roster[0], roster[11]],
        clock: { value: 3600 },
      },
    ],
  };
  const sheet = completedSheets(summary, game)[game.home];
  const players = recentProfile(
    [sheet],
    undefined,
    Date.parse(sheet.at) + DAY,
  )!.roster;
  assert.equal(players.length, 12);
  const sub = players.find((p) => p.name === "Player 11")!;
  assert.equal(sub.minutes, 30);
  assert.equal(sub.goals, 1);
  assert.equal(sub.starts, 0);
  assert.equal(players.find((p) => p.name === "Player 0")?.minutes, 60);
});
