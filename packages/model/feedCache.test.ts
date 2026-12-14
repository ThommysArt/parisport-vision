import { test } from "node:test";
import assert from "node:assert/strict";
import { clearFeeds, feedJson, lifetime } from "./feedCache.ts";
const board = "https://feed.test/scoreboard?dates=20261214";
const summary = "https://feed.test/summary?event=1";
test("Fixture cache shares concurrent reads, isolates cancellations and expires after one hour", async (t) => {
  await clearFeeds();
  let now = Date.now(),
    calls = 0;
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ events: [], calls: ++calls }),
  );
  const controller = new AbortController();
  const a = feedJson(board, controller.signal),
    b = feedJson(board);
  controller.abort();
  await assert.rejects(a, /Canceled/);
  assert.equal((await b).calls, 1);
  now += 3599999;
  assert.equal((await feedJson(board)).calls, 1);
  now++;
  assert.equal((await feedJson(board)).calls, 2);
  await clearFeeds();
  assert.equal((await feedJson(board)).calls, 3);
});
test("Kickoff, live tennis draws and confirmed finals have separate lifetimes", () => {
  const now = Date.now();
  const scheduled = {
    date: new Date(now + 123000).toISOString(),
    status: { type: { state: "pre" } },
  };
  const live = { status: { type: { state: "in" } } };
  assert.equal(
    lifetime(board, { events: [{ competitions: [scheduled] }] }, now),
    123000,
  );
  assert.equal(
    lifetime(
      board,
      { events: [{ groupings: [{ competitions: [scheduled, live] }] }] },
      now,
    ),
    20000,
  );
  assert.equal(lifetime(summary, { header: { competitions: [live] } }, now), 0);
  assert.equal(
    lifetime(
      summary,
      { header: { competitions: [{ status: { type: { completed: true } } }] } },
      now,
    ),
    604800000,
  );
});
test("429 backoff applies across the host and never caches the error", async (t) => {
  await clearFeeds();
  let calls = 0,
    now = Date.now();
  t.mock.method(Date, "now", () => now);
  t.mock.method(globalThis, "fetch", async () =>
    ++calls === 1
      ? new Response("", { status: 429, headers: { "retry-after": "202" } })
      : Response.json({ events: [] }),
  );
  await assert.rejects(feedJson(board), /429/);
  now += 201000;
  await assert.rejects(feedJson(summary), /temporarily/);
  assert.equal(calls, 1);
  now += 1000;
  await feedJson(board);
  assert.equal(calls, 2);
});
