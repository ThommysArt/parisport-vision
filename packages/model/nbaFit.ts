import type { Game } from "./courts.ts";
import type { history } from "./courtSources.ts";
import fit from "./nba-fit.json" with { type: "json" };
type Rows = ReturnType<typeof history>;
export function features(g: Game, rows: Rows, i: number) {
  function team(r: Rows[number]) {
    const mean = (get: (x: Rows[number][number]) => number, sample = r) =>
      sample.reduce((s, x) => s + get(x), 0) / sample.length;
    const margin = (x: Rows[number][number]) => x.side.points! - x.opp.points!;
    return [
      mean((x) => x.side.points!),
      mean((x) => x.opp.points!),
      mean((x) => x.side.box!.ast),
      mean((x) => x.side.box!.reb),
      mean((x) => x.side.box!.three),
      mean((x) => x.side.box!.attempts),
      mean((x) => x.side.box!.shots + 0.44 * x.side.box!.ft),
      mean((x) => x.side.box!.ast / Math.max(1, x.side.box!.made)),
      mean(margin, r.slice(0, 5)) - mean(margin),
      mean((x) => Number(x.side.winner)),
      Number(Date.parse(g.at) - Date.parse(r[0].game.at) < 36 * 3600000),
    ];
  }
  return [g.neutral ? 0 : i ? -1 : 1, ...team(rows[i]), ...team(rows[1 - i])];
}
export function predictScore(g: Game, rows: Rows, i: number) {
  const x = features(g, rows, i);
  return (
    fit.intercept +
    x.reduce((s, v, j) => s + (v - fit.mean[j]) * fit.weights[j], 0)
  );
}
