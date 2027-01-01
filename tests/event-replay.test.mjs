import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setCount, tennisEvents } from "../ml/tennis-events.mjs";
import { eventReport } from "../packages/model/events.ts";

test("best-of-five distinguishes three and four sets and combines either winner", () => {
  const markets = ["3–0", "0–3", "3–1", "1–3", "3–2", "2–3"].map(
    (score, i) => ({
      label: "Sets " + score,
      p: [0.2, 0.12, 0.25, 0.23, 0.1, 0.1][i],
    }),
  );
  const counts = setCount({ markets }, 5, Array(4));
  assert.deepEqual(
    counts.p.map((p) => Math.round(p * 100)),
    [32, 48, 20],
  );
  assert.equal(eventReport([counts]).hits, 1);
  assert.throws(
    () => setCount({ markets: markets.slice(1) }, 5, Array(4)),
    /Incomplete/,
  );
});

test("players sorted independently of the result keep the right aces and breaks", () => {
  const stats = [
    { svpt: 55, ace: 5, df: 1, bpSaved: 3, bpFaced: 4 },
    { svpt: 64, ace: 0, df: null, bpSaved: 1, bpFaced: 6 },
  ];
  const model = { wins: [0.4, 0.6], markets: [], lines: [] };
  const rows = tennisEvents(
    model,
    ["Alice", "Beth"],
    {
      stats,
      sets: [
        [6, 2],
        [6, 2],
      ],
    },
    3,
    1,
  );
  const values = (key) =>
    rows.filter((r) => r.key === key).map((r) => r.actual);
  assert.equal(rows.length, 13);
  assert.equal(eventReport(rows).hits, 1);
  assert.deepEqual(values("player games"), [4, 12]);
  assert.deepEqual(values("player aces"), [0, 5]);
  assert.deepEqual(values("player breaks"), [1, 5]);
  assert.deepEqual(values("player double faults"), [null, 1]);
  assert.deepEqual(values("total points"), [119]);
});

test("event accuracy bands exclude winners and incomplete fixtures", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "event-bands-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, "games.jsonl");
  const games = [1, 0, undefined].map((actual, i) => ({
    tour: "ATP",
    day: 20400,
    id: String(i),
    events: [
      { key: "winner", p: 0.5, actual: 0 },
      { key: "deciding set", p: 0.8, actual },
    ],
  }));
  writeFileSync(file, games.map((g) => JSON.stringify(g)).join("\n"));
  const script = fileURLToPath(
    new URL("../ml/event-diagnostics.mjs", import.meta.url),
  );
  const result = JSON.parse(execFileSync(process.execPath, [script, file]));
  assert.deepEqual(result.winnerByEventAccuracy.all, {
    perfect: { fixtures: 1, winnersCorrect: 0 },
    "under 60": { fixtures: 1, winnersCorrect: 0 },
  });
  assert.equal(result.winners.tests, 3);
});

test("football components use earlier boxes and never swap in a different scorer", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "forecast-players-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (name, data) => {
    const path = join(dir, name);
    writeFileSync(path, JSON.stringify(data));
    return path;
  };
  const boxes = file("boxes.json", { summaries: [], appearances: [] });
  const fixtures = file("fixtures.json", [
    { code: "E0", day: 19010, home: "A", away: "B", score: [1, 0] },
  ]);
  const script = fileURLToPath(
    new URL("../ml/football-events.mjs", import.meta.url),
  );
  const run = (id) => {
    const detail = file("detail.json", [
      [19005, "A", "B", [["1", 1, 0, 85, 3, 2]], [["2", 0, 0, 75, 1, 1]]],
      [19010, "A", "B", [[id, 1, 1, 90, 4, 2]], [["2", 0, 0, 60, 1, 1]]],
    ]);
    return JSON.parse(
      execFileSync(process.execPath, [script, boxes, fixtures], {
        env: {
          ...process.env,
          FOOTBALL_DETAIL: detail,
          FOOTBALL_ROLE: "rotation",
          FOOTBALL_SHEETS: "",
        },
      }),
    );
  };
  const same = run("1"),
    other = run("3");
  assert.deepEqual(same.phases, other.phases);
  assert.equal(same.phases.length, 72);
  assert.ok(same.events[7].p > 0);
  assert.equal(same.events[7].p, other.events[7].p);
  assert.equal(same.events[7].actual, 1);
  assert.equal(other.events[7].actual, undefined);
});

test("rare events report positive recall separately from overall accuracy", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "forecast-recall-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const script = fileURLToPath(
    new URL("../ml/event-coverage.mjs", import.meta.url),
  );
  const file = join(dir, "games.jsonl");
  const games = [1, 0, 0, undefined].map((actual, i) => {
    const events = tennisEvents(
      { wins: [0.6, 0.4], markets: [], lines: [] },
      ["Alice", "Beth"],
      undefined,
      3,
      0,
    );
    events[1] = { key: "deciding set", p: 0.1, actual, fallback: "cohort" };
    events[2] = { key: "tie-break", p: i === 1 ? 0.1 : 0.2, actual };
    return { tour: "ATP", id: String(i), day: 19000 + i, events };
  });
  writeFileSync(file, games.map((g) => JSON.stringify(g)).join("\n"));
  const result = JSON.parse(execFileSync(process.execPath, [script, file]));
  const row = result.types["ATP deciding set"];
  assert.equal(row.hits, 2);
  assert.equal(row.binary.recall, 0);
  assert.equal(row.binary.specificity, 1);
  assert.equal(row.binary.majorityHits, 2);
  assert.equal(row.binary.auc, 0.5);
  assert.equal(result.types["ATP tie-break"].binary.auc, 0.75);
  assert.equal(result.types["ATP winner"].binary.auc, undefined);
  assert.equal(result.fallbacks["ATP deciding set"].settled, 3);
});
