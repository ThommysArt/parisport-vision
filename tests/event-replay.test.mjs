import test from "node:test";
import assert from "node:assert/strict";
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
