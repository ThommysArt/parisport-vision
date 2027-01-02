import { test } from "node:test";
import assert from "node:assert/strict";
import { eventReport, goalEvents, playerEvents } from "./events.ts";
import { report, track, type RecordEntry } from "./audit.ts";
import { markets } from "./index.ts";
import { playerSampler } from "./nbaFeatures.ts";
import { generator } from "./courtModel.ts";
import type { Context } from "./feeds.ts";

test("95% on 85% needs verified predictions across all scheduled tests", () => {
  const hit = { key: "winner", p: 0.91, actual: 1 };
  const voided = { key: "winner", p: 0.97 };
  const missing = { key: "winner", actual: 1 };
  const short = eventReport([
    voided,
    ...Array(16).fill(hit),
    ...Array(3).fill(missing),
  ]);
  assert.equal(short.required, 17);
  assert.equal(short.selectedSettled, 16);
  assert.equal(short.verified, null);
  assert.equal(short.reached, false);
  const extended = eventReport([
    voided,
    ...Array(17).fill(hit),
    missing,
    missing,
  ]);
  assert.equal(extended.selectedSettled, 16);
  assert.deepEqual(extended.verified, { prefix: 18, hits: 17, accuracy: 1 });
  assert.equal(extended.reached, true);
  assert.equal(eventReport([]).reached, false);
  assert.equal(
    eventReport([{ ...hit, actual: 0 }, ...Array(19).fill(hit)]).longestAt95,
    20,
  );
  assert.equal(
    eventReport([{ ...hit, actual: 0 }, ...Array(18).fill(hit)]).reached,
    false,
  );
});

test("Binary lines, draws and count errors are different observations", () => {
  const draw = { key: "winner", p: [0.2, 0.6, 0.2], actual: 1 };
  const line = { key: "goals", p: 0.8, mean: 3.4, line: 2.5, actual: 3 };
  const r = eventReport([draw, line, { ...line, actual: 2 }]);
  assert.equal(r.hits, 2);
  assert.equal(r.mae, null);
  assert.ok(Math.abs(eventReport([line]).mae! - 0.4) < 1e-9);
  assert.throws(() => eventReport([{ ...draw, p: [0.5, 0.6] }]));
  assert.throws(() => eventReport([{ ...line, line: 2 }]));
  assert.throws(() => eventReport([{ ...line, actual: -1 }]));
  assert.equal(goalEvents(markets(1, 1), [3, 0])[5].actual, 0);
  assert.equal(
    playerEvents({ games: 4, goals: 2, assists: 1 }, 1)[2].p,
    undefined,
  );
});

test("Assist probabilities account for variation in finishing at a fixed mean", () => {
  const [goal, assist] = playerEvents({ games: 12, goals: 4, assists: 3 }, 1.4);
  assert.equal(assist.mean, (3 + 8 * 0.12) / 20);
  assert.equal(assist.p, 1 - (1 + assist.mean! / 3) ** -3);
  assert.ok(assist.p! < 1 - Math.exp(-assist.mean!));
  assert.equal(goal.p, 1 - Math.exp(-goal.mean!));
  assert.equal(playerEvents(undefined, 1.4)[1].p, undefined);
});

test("Full-time score corrections and delayed player sheets preserve the pre-match estimates", () => {
  const kickoff = "2026-04-04T16:00:00Z",
    now = Date.parse(kickoff) + 7200000;
  const item: RecordEntry = {
    id: "a",
    kickoff,
    recorded: now - 86400000,
    base: [0.6, 0.2, 0.2],
    context: [0.6, 0.2, 0.2],
    events: [
      ...goalEvents(markets(2, 1)),
      ...playerEvents(
        { games: 5, goals: 3, assists: 2, shots: 12, onTarget: 5 },
        2,
      ),
    ],
    leaders: [{ team: "A", name: "Selected" }],
  };
  const context = {
    games: [{ id: "a", at: kickoff, score: [1, 0] }],
  } as Context;
  const first = track([item], context, {}, {}, now);
  assert.equal(first[0].events![6].actual, undefined);
  assert.equal(first[0].events![2].actual, 1);
  context.games[0].score = [3, 1];
  context.updates = {
    A: [
      {
        at: kickoff,
        formation: "",
        stats: [],
        players: [["Selected", "F", 90, 1, 1, 4, true, 2, true]],
      },
    ],
  };
  const second = track(first, context, {}, {}, now);
  assert.deepEqual(
    second[0].events!.slice(6).map((x) => x.actual),
    [1, 1, 4, 2],
  );
  assert.equal(second[0].events![2].actual, 4);
  assert.equal(second[0].events![2].p, item.events![2].p);
  assert.equal(report(second).eventRows.length, 10);
  assert.equal(track(second, context, {}, {}, now), second);
  assert.equal(
    report([{ ...item, events: undefined, outcome: 0 }]).eventRows.length,
    0,
  );
});

test("Player draws retain count constraints and repeat with the same seed", () => {
  const sample = () =>
    playerSampler(
      [{ pts: 24, minutes: 32, ast: 8, reb: 4, three: 5 }],
      generator("seed"),
    );
  const first = sample(),
    second = sample();
  for (let i = 0; i < 100; i++) {
    const values = first(1);
    assert.deepEqual(values, second(1));
    assert.ok(values.every((x) => Number.isInteger(x) && x >= 0));
    assert.ok(values[0] >= 3 * values[3]);
  }
});

test("Even odds settle on one side only and preserve the signed error", () => {
  const tie = { key: "winner", p: [0.5, 0.5] };
  assert.equal(
    eventReport([
      { ...tie, actual: 0 },
      { ...tie, actual: 1 },
    ]).hits,
    1,
  );
  const row = eventReport([
    { key: "games", line: 21.5, mean: 24, p: 0.96, actual: 19 },
  ]);
  assert.equal(row.falsePositive, 1);
  assert.equal(row.bias, 5);
  assert.equal(row.roundedHits, 0);
  assert.equal(row.confident, 1);
  assert.equal(row.confidentHits, 0);
});

test("A common negative pick can have high accuracy with no events detected", () => {
  const under = { key: "assists", line: 0.5, p: 0.1, actual: 0 };
  const events = [
    ...Array(9).fill(under),
    { ...under, actual: 1 },
    { ...under, actual: undefined },
  ];
  const r = eventReport(events);
  assert.equal(r.hits, 9);
  assert.deepEqual(r.binary, {
    positives: 1,
    negatives: 9,
    detected: 0,
    recall: 0,
    specificity: 1,
    majorityHits: 9,
  });
  assert.equal(eventReport([under]).binary?.recall, null);
  assert.equal(
    eventReport([{ key: "winner", p: [0.6, 0.4], actual: 0 }]).binary,
    undefined,
  );
});
