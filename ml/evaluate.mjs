import frozen from "./trees-replay.json" with { type: "json" };
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";
import { attach } from "../packages/model/specialists.ts";
import { adjusted } from "../packages/model/context.ts";
import { writeFileSync } from "node:fs";
const rows = {
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
};
const end = epoch(snapshot.asOf),
  groups = {};
for (const [code, data] of Object.entries(rows)) {
  const group = code === "INT" || code === "CLUB" ? code : "domestic";
  const out = (groups[group] ??= {});
  for (let start = epoch("2016-06-01"); start < end;) {
    const d = new Date(start * DAY);
    const stop = Math.min(
      end,
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY,
    );
    const test = data.filter((m) => m[0] >= start && m[0] < stop);
    if (test.length) {
      const model = fit(data, start, code);
      attach(model, data, start, rows);
      const context = {
        games: [],
        squads: {},
        profiles: {},
        newsDate: d.toISOString().slice(0, 10),
      };
      for (const [t, h, a, x, y, , , , , neutral] of test) {
        const f = {
          home: h,
          away: a,
          league: code,
          at: new Date(t * DAY).toISOString(),
          neutral: !!neutral,
        };

        model.teams[h] ??= [0, 0];
        model.teams[a] ??= [0, 0];
        const { base, m, candidate, challenger, risk, trees, expert, sides } =
          adjusted(model, f, context, {}, [], start * DAY, frozen);
        const truth = x > y ? 0 : x === y ? 1 : 2;
        for (const [name, q] of Object.entries({
          base,
          // The domestic candidate includes the deployed calibration.
          // Rebuild the original 72/28 blend for a distinct comparison.
          blend:
            group === "domestic" && expert
              ? markets(
                  base.home ** 0.72 *
                    expert.rates[0] ** 0.28 *
                    Math.exp(sides[0].attack + sides[1].defence),
                  base.away ** 0.72 *
                    expert.rates[1] ** 0.28 *
                    Math.exp(sides[1].attack + sides[0].defence),
                )
              : candidate,
          deployed: m,
          trees: trees ?? base,
          form: challenger ?? base,
          ...(risk !== undefined && risk < 0.4 ? { selected: m } : {}),
        })) {
          const part = (out[name] ??= { n: 0, hits: 0, loss: 0, brier: 0 });
          part.n++;
          part.hits += Number(
            q.result.indexOf(Math.max(...q.result)) === truth,
          );
          part.loss -= Math.log(Math.max(1e-12, q.result[truth]));
          part.brier += (q.goals[2] - Number(x + y > 2)) ** 2;
        }
      }
    }
    start = stop;
  }
}
for (const scores of Object.values(groups))
  for (const [k, v] of Object.entries(scores)) {
    scores[k] = {
      n: v.n,
      accuracy: v.hits / v.n,
      logLoss: v.loss / v.n,
      brier: v.brier / v.n,
    };
  }
console.log(groups);
writeFileSync(
  "packages/model/benchmark.json",
  JSON.stringify(groups, null, 2) + "\n",
);
