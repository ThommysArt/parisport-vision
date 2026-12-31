// Reconstruct earlier predictions before the fitted specialists' evaluation
// windows. Use the same monthly goal fit, without later specialist weights.
import snapshot from "../packages/model/snapshot.json" with { type: "json" };
import { fit, epoch, DAY } from "../packages/model/fit.ts";
import { forecast, markets } from "../packages/model/index.ts";
const games = [];
for (const [code, rows] of Object.entries({
  ...JSON.parse(snapshot.training),
  ...JSON.parse(snapshot.world),
})) {
  const end = epoch(
    code === "INT"
      ? "2024-01-01"
      : code === "CLUB"
        ? "2025-08-01"
        : "2024-08-01",
  );
  const history = [];
  let month, model;
  for (const row of rows.sort((a, b) => a[0] - b[0])) {
    const [day, home, away, x, y, , , , , neutral] = row;
    if (day >= end) break;
    const date = new Date(day * DAY);
    const start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / DAY;
    if (month !== start) {
      month = start;
      model = history.length >= 30 ? fit(history, start, code) : undefined;
    }
    const result = {
      code,
      day,
      home,
      away,
      score: [x, y],
      y: 1 - Math.sign(x - y),
      stage: "historical",
    };
    if (model) {
      model.teams[home] ??= [0, 0];
      model.teams[away] ??= [0, 0];
      const raw = forecast(model, home, away);
      const shift = neutral ? (model.base[0] - model.base[1]) / 2 : 0;
      const {
        home: h,
        away: a,
        goals,
        both,
        result: p,
      } = markets(raw.home * Math.exp(-shift), raw.away * Math.exp(shift));
      result.p = p;
      result.totals = { home: h, away: a, goals, both };
    }
    games.push(result);
    history.push(row);
  }
}
console.log(JSON.stringify(games));
