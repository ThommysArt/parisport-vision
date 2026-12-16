import { test } from "node:test";
import assert from "node:assert/strict";
import data from "./snapshot.json" with { type: "json" };
import { DAY, epoch, type Row } from "./fit.ts";
import { retrainPools, due, type Results, type ScoreGame } from "./retrain.ts";
import { worldNames } from "./international.ts";

const rows = JSON.parse(data.training) as Results;
const world = JSON.parse(data.world) as Results;
const archive: Results = { ...rows, ...world };

test("Offline retraining refits every pool and records holdout metrics", async () => {
  const now = epoch(data.asOf) * DAY + 12 * 3600000;
  const codes = Object.keys(data.leagues).filter((c) => !worldNames[c]);
  const { leagues, run, downloaded } = await retrainPools(
    data.leagues,
    archive,
    [],
    "Test",
    codes,
    async () => {
      throw Error("offline");
    },
    0,
    now,
  );
  assert.ok(!run.failed, run.note);
  assert.equal(downloaded, false);
  assert.ok(run.note.includes("used stored results"), run.note);
  assert.ok(run.accuracy >= 0 && run.accuracy <= 1);
  assert.ok(run.loss >= 0 && run.brier >= 0);
  for (const [code, model] of Object.entries(leagues)) {
    assert.equal(model.name, data.leagues[code].name);
    assert.deepEqual(
      Object.keys(model.teams).sort(),
      Object.keys(data.leagues[code].teams).sort(),
    );
  }
});

test("Finished schedule games join their pool before refitting", async () => {
  const now = epoch(data.asOf) * DAY + 12 * 3600000;
  const pool = Object.keys(world)[0];
  const before = archive[pool].length;
  const first = archive[pool][0] as Row;
  const game: ScoreGame = {
    league: pool,
    home: first[2] as string,
    away: first[1] as string,
    // Inside the merge window with a fixture key no archived row shares.
    at: new Date((epoch(data.asOf) - 1) * DAY).toISOString(),
    score: [2, 1],
  };
  const { results, run } = await retrainPools(
    data.leagues,
    archive,
    [game],
    "Test",
    [],
    async () => {
      throw Error("offline");
    },
    0,
    now,
  );
  assert.ok(!run.failed, run.note);
  assert.ok(results[pool].length > before);
  // The inserted row stays inside the training window and deduplicates on refetch.
  const again = await retrainPools(
    data.leagues,
    results,
    [game],
    "Test",
    [],
    async () => {
      throw Error("offline");
    },
    0,
    now,
  );
  assert.ok(!again.run.failed, again.run.note);
  assert.equal(again.results[pool].length, results[pool].length);
});

test("A pool without usable results fails the whole pass and keeps ratings", async () => {
  const now = epoch(data.asOf) * DAY + 12 * 3600000;
  const broken = {
    ...data.leagues,
    EMPTY: { ...data.leagues.E0, name: "Empty" },
  };
  const { run, leagues } = await retrainPools(
    broken,
    archive,
    [],
    "Test",
    [],
    async () => {
      throw Error("offline");
    },
    0,
    now,
  );
  assert.ok(run.failed);
  assert.equal(leagues, broken);
});

test("Weekly schedule becomes due after seven days", () => {
  assert.equal(due(0, 6 * DAY), false);
  assert.equal(due(0, 7 * DAY), true);
});
