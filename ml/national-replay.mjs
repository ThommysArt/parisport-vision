// Feed a JSON array of 2016+ national results in Row format via stdin.
// This replay uses no prices, scouting observations or production trees.
import { readFileSync } from "node:fs";
import { adjusted } from "../packages/model/context.ts";
import { attach } from "../packages/model/specialists.ts";
import { fit, DAY, epoch } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";

import { confidenceReport } from "../packages/model/confidence.ts";

const rows = JSON.parse(readFileSync(0, "utf8")).sort((a, b) => a[0] - b[0]);
const dev = process.argv.includes("--development");
const end = epoch(dev ? "2024-01-01" : "2026-12-01");
const comparisons = [];
let skipped = 0;
for (let start = epoch(dev ? "2020-01-01" : "2024-01-01"); start < end;) {
  const date = new Date(start * DAY),
    stop = date.setUTCMonth(date.getUTCMonth() + 1) / DAY;
  const history = rows.filter((r) => r[0] < start);
  const model = fit(history, start, "INT");
  attach(model, history, start);
  for (const [d, home, away, x, y, , , , , neutral] of rows.filter(
    (r) => r[0] >= start && r[0] < stop,
  )) {
    if (!model.teams[home] || !model.teams[away]) {
      skipped++;
      continue;
    }
    const f = adjusted(
      model,
      {
        home,
        away,
        neutral,
        league: "INT",
        at: new Date(d * DAY).toISOString(),
      },
      {
        games: [],
        squads: {},
        profiles: {},
        newsDate: new Date(start * DAY).toISOString(),
      },
      {},
      [],
      start * DAY,
    );
    const delta = f.sides.map((s, i) => s.attack + f.sides[1 - i].defence);
    const u = f.base.home,
      v = f.base.away;
    const previous = markets(u * Math.exp(delta[0]), v * Math.exp(delta[1]));
    const next = f.m;
    comparisons.push({
      previous,
      next,
      outcome: x > y ? 0 : x === y ? 1 : 2,
      x,
      y,
    });
  }
  start = stop;
}
console.log("Missing prior rating", skipped);
for (const key of ["previous", "next"]) {
  const avg = (fn) =>
    comparisons.reduce((s, row) => s + fn(row[key], row), 0) /
    comparisons.length;
  console.dir(
    {
      key,
      logLoss: avg((m, r) => -Math.log(Math.max(1e-12, m.result[r.outcome]))),
      brier: avg((m, r) =>
        m.result.reduce((s, p, i) => s + (p - Number(i === r.outcome)) ** 2, 0),
      ),
      over25: avg((m, r) => (m.goals[2] - Number(r.x + r.y > 2)) ** 2),
      both: avg((m, r) => (m.both - Number(r.x * r.y > 0)) ** 2),
      confidence: confidenceReport(
        comparisons.map((r) => ({
          probabilities: r[key].result,
          outcome: r.outcome,
        })),
      ),
    },
    { depth: null },
  );
}
