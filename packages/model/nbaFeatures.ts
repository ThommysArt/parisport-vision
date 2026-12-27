import type { Game } from "./courts.ts";
import type { history } from "./courtSources.ts";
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

// A margin rating in points, updated by each result relative to the opponent
// at tip-off. The archive has at most ~340 days. Keep the same bounded
// lookback in evaluation even if a longer archive is available.
export const ratingDays = 330;
export function scheduleMargin(
  g: Game,
  schedule: { game: Game; age: number }[], // newest finals first
) {
  const teams = new Map<string, { rating: number; age: number; n: number }>();
  const state = (id: string, age: number) => {
    const prior = teams.get(id);
    if (!prior) return { rating: 0, rest: 0, n: 0 };
    const gap = prior.age - age;
    return {
      rating: prior.rating * 2 ** (-gap / 360),
      rest: gap < 1.5 ? -2 : 0,
      n: prior.n,
    };
  };
  const expected = (game: Game, age: number) => {
    const a = state(game.sides[0].id, age);
    const b = state(game.sides[1].id, age);
    const margin =
      (game.neutral ? 0 : 2.2) + a.rating - b.rating + a.rest - b.rest;
    return { a, b, margin };
  };
  for (let i = schedule.length - 1; i >= 0; i--) {
    const { game, age } = schedule[i];
    const [home, away] = game.sides;
    if (
      !Number.isFinite(home.points) ||
      !Number.isFinite(away.points) ||
      home.points === away.points
    )
      continue;
    const { a, b, margin } = expected(game, age);
    // A team's defensive rating should respond less to its opponent's
    // unusually hot or cold shooting. Retain the full effect of shot volume.
    const extra = (side: Game["sides"][number]) => {
      const box = side.box;
      return box && box.attempts >= box.three && box.three >= 0
        ? 3 * (box.three - 0.36 * box.attempts)
        : 0;
    };
    const delta = (error: number) => 0.05 * Math.max(-25, Math.min(25, error));
    const error = home.points! - away.points! - margin;
    teams.set(home.id, {
      rating: a.rating + delta(error + 0.7 * extra(away)),
      age,
      n: a.n + 1,
    });
    teams.set(away.id, {
      rating: b.rating + delta(-error + 0.7 * extra(home)),
      age,
      n: b.n + 1,
    });
  }
  const { a, b, margin } = expected(g, 0);
  // A sparse local feed cannot establish schedule strength on its own.
  const weight = 0.8 * Math.min(1, a.n / 20, b.n / 20);
  return { margin, weight };
}
