import type { Game } from "./courts.ts";
import type { history } from "./courtSources.ts";
import fit from "./nba-fit.json" with { type: "json" };
import { features } from "./nbaFeatures.ts";
export { features };
type Rows = ReturnType<typeof history>;
export function predictScore(g: Game, rows: Rows, i: number) {
  const x = features(g, rows, i);
  // fit.drift is the mean scoring residual of the last shipped training
  // games; removing half of it per side keeps predicted totals level with
  // the current scoring environment.
  const drift = (fit as { drift?: number }).drift ?? 0;
  return (
    fit.intercept -
    drift / 2 +
    x.reduce((s, v, j) => s + (v - fit.mean[j]) * fit.weights[j], 0)
  );
}
