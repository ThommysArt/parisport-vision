import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseBoard,
  score,
  describe,
  pickWinner,
  emptyLibrary,
  toggleSaved,
  schedule,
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

test("home first, normalized pre-match estimates and no estimates after tipoff", () => {
  assert.equal(nba.sides[0].name, "B");
  const p = describe(nba, [], now).percent!;
  assert.equal(p[0] + p[1], 100);
  assert.ok(p[0] > 50);
  assert.equal(score(nba, now), "Scheduled");
  assert.equal(
    score({ ...nba, state: "final", status: "Final" }, now),
    "Final · 100–90",
  );
  assert.equal(describe(nba, [], Date.parse(nba.at)).percent, undefined);
  assert.equal(describe({ ...nba, state: "live" }, [], now).percent, undefined);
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
  assert.match(info.stats[0].notes, /W vs Latest opponent · L vs Earlier opponent/);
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
  assert.deepEqual(pickWinner(saved, nba, "A", Date.parse(nba.at)).picks, {});
});
test("partial and complete ESPN failures preserve usable fixtures and communicate gaps", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("/atp/scoreboard")) return Response.json(draw);
    throw Error("offline");
  });
  const signal = new AbortController().signal;
  const partial = await schedule("Tennis", "2026-12-13", signal);
  assert.equal(partial.games.length, 1);
  assert.match(partial.warning, /incomplete/);
  mock.mock.mockImplementation(async () =>
    Response.json({ error: "unavailable" }),
  );
  const failed = await schedule("Tennis", "2026-12-13", signal);
  assert.equal(failed.games.length, 0);
  assert.match(failed.warning, /schedule unavailable/);
});
