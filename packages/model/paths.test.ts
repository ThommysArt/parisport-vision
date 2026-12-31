import { test } from "node:test";
import assert from "node:assert/strict";
import { matchupAceRate } from "./courtModel.ts";
import { basketballPath, footballPath, scenarioRandom } from "./paths.ts";
import { basketballLinks, footballLinks } from "./playerScenarios.ts";
import type { Profile } from "./review.ts";

const football = {
  goals: 1.65,
  shots: 14,
  possession: 52,
  accuracy: 0.38,
  red: 0.06,
  player: { minutes: 72, goals: 0.55, assists: 0.15, shots: 3, target: 1.5 },
};
const nba = {
  points: 112,
  assists: 24,
  threes: 13,
  rest: 2,
  player: { minutes: 33, points: 25, assists: 6, rebounds: 5, threes: 4 },
};

test("A player's goals, assists and shots always belong to the same team path", () => {
  const rng = scenarioRandom("football");
  for (let i = 0; i < 500; i++) {
    for (const s of footballPath([football, football], rng)) {
      const [goals, assists, shots, target] = s.player;
      assert.ok(goals + assists <= s.goals);
      assert.ok(
        goals <= target &&
          target <= shots &&
          shots <= s.shots &&
          target <= s.onTarget,
      );
      assert.ok(s.goals <= s.onTarget && s.onTarget <= s.shots);
    }
  }
});

test("NBA possession paths include overtime and conserve player totals", () => {
  const rng = scenarioRandom("basketball");
  for (let i = 0; i < 500; i++) {
    const game = basketballPath([nba, nba], rng);
    assert.notEqual(game[0].points, game[1].points);
    for (const s of game) {
      const [points, assists, rebounds, threes] = s.player;
      assert.ok(points >= 3 * threes && points <= s.points);
      assert.ok(
        threes <= s.threes && rebounds <= s.rebounds && assists <= s.assists,
      );
      assert.ok(s.fouls <= 6);
    }
  }
  const plans = [
    nba,
    { ...nba, player: { ...nba.player, points: 0, threes: 0 } },
  ];
  const first = basketballLinks(plans, "id");
  assert.deepEqual(first, basketballLinks(plans, "id"));
  assert.equal(first[1], undefined);
  assert.ok(first[0]! > 0 && first[0]! < 1);
});

test("Win rate conditional on scoring needs player records and enough scoring paths", () => {
  const player = { name: "A", share: 0.4, apps: 5, goals: 4 };
  const profile = {
    roster: [
      {
        name: "A",
        games: 5,
        minutes: 432,
        goals: 4,
        assists: 1,
        shots: 22,
        onTarget: 12,
      },
    ],
  } as Profile;
  const a = { team: "A", profile, candidates: [player] },
    b = { team: "B", candidates: [] };
  const links = footballLinks([a, b], [2, 1], {});
  assert.ok(links.A > 0 && links.A < 1);
  assert.equal(links.B, undefined);
  assert.deepEqual(
    footballLinks([{ ...a, profile: undefined }, b], [2, 1], {}),
    {},
  );
});

test("Receiver history adjusts the ace rate and older packs preserve server priors", () => {
  assert.equal(matchupAceRate(0.09, 10, 0, 0, 0.08, "Hard"), 0.09);
  const rate = (conceded: number, surface: string) =>
    matchupAceRate(0.09, 900, conceded, 1000, 0.08, surface);
  assert.ok(rate(120, "Hard") > rate(50, "Hard"));
  assert.ok(rate(80, "Grass") > rate(80, "Clay"));
});
