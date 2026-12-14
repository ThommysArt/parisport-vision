// Empty indexes explicitly signal unavailable coverage. Preserve any local inputs.
import { existsSync, writeFileSync } from "node:fs";

for (const [name, value] of Object.entries({
  "historical-crests": {},
  passing: { asOf: "", teams: {} },
  "chart-m": { tape: "{}" },
  "chart-w": { tape: "{}" },
  "result-supplements": { football: "{}", nba: "{}" },
})) {
  const file = "packages/model/" + name + ".json";
  if (!existsSync(file))
    writeFileSync(file, JSON.stringify(value) + "\n", { flag: "wx" });
}
