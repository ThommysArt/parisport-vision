import { readFileSync } from "node:fs";
import { csvRows, fit, epoch, windowStart } from "../packages/model/fit.ts";
const { seasons, leagues, dates } = JSON.parse(readFileSync(0, "utf8"));
const models = {},
  history = {};
for (const [code, name] of Object.entries(leagues)) {
  const rows = seasons.flatMap((year) =>
    csvRows(
      readFileSync("data/raw/" + year + "/" + code + ".csv", "utf8"),
      code,
    ),
  );
  rows.sort((a, b) => a[0] - b[0]);
  const cut = epoch(dates.at(-1));
  history[code] = rows.filter((r) => r[0] >= windowStart(cut) && r[0] < cut);
  for (const date of dates) {
    const out = (models[date] ??= {});
    out[code] = [
      fit(rows, epoch(date), name),
      fit(rows, epoch(date), name, false),
    ];
  }
}
process.stdout.write(JSON.stringify({ models, history }));
