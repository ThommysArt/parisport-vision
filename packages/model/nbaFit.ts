import type { Game } from "./courts.ts";
import type { history } from "./courtSources.ts";
import fit from "./nba-fit.json" with { type: "json" };
import { features } from "./nbaFeatures.ts";
export { features };
type Rows = ReturnType<typeof history>;
export function predictScore(g: Game, rows: Rows, i: number) {
  const x = features(g, rows, i);
  return (
    fit.intercept +
    x.reduce((s, v, j) => s + (v - fit.mean[j]) * fit.weights[j], 0)
  );
}
