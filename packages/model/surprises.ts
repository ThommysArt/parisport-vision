import type { Row } from "./fit.ts";

type History = {
  last: number;
  count: number;
  margin: number;
  finishing: number;
  goals: number;
};

export type Surprise = { margin: number; finishing: number; goals: number };

// Short-lived deviations from the strength and scoring pace expected before
// each earlier match. Unlike a streak, the same result against a different
// opponent has a different residual. Inputs must be in chronological order.
export function trainSurprises(games: Row[]) {
  const teams = new Map<string, History>();
  let through = -Infinity;
  for (const [d, home, away, x, y, u, v, , , neutral, , , prior] of games) {
    through = Math.max(through, d);
    if (!prior || neutral || !Number.isFinite(prior[0])) continue;
    const expected = 0.56 * prior[0];
    const margin = x - y - expected;
    // Without shots, use the pre-match margin as the pressure baseline.
    const finishing = x - y - (u >= 0 && v >= 0 ? u - v : expected);
    const goals = x + y - 2.7 - (prior[1] ?? 0);
    if (![margin, finishing, goals].every(Number.isFinite)) continue;
    for (const [name, sign] of [
      [home, 1],
      [away, -1],
    ] as const) {
      const old = teams.get(name);
      const decay = old ? 2 ** ((old.last - d) / 36) : 0;
      teams.set(name, {
        last: d,
        count: 1 + (old?.count ?? 0) * decay,
        margin: sign * margin + (old?.margin ?? 0) * decay,
        finishing: sign * finishing + (old?.finishing ?? 0) * decay,
        goals: goals + (old?.goals ?? 0) * decay,
      });
    }
  }
  return { teams, through };
}

export function recentSurprises(
  history: ReturnType<typeof trainSurprises> | undefined,
  home: string,
  away: string,
  day: number,
): Surprise | undefined {
  if (!history || !(day > history.through)) return;
  const h = history.teams.get(home),
    a = history.teams.get(away);
  if (!h || !a) return;
  // Five neutral observations shrink noisy starts and stale records.
  const scale = (side: History) =>
    1 / (side.count + 5 * 2 ** ((day - side.last) / 36));
  const l = scale(h),
    r = scale(a);
  return {
    margin: l * h.margin - r * a.margin,
    finishing: l * h.finishing - r * a.finishing,
    goals: l * h.goals + r * a.goals,
  };
}

export function surpriseShift(s: Surprise) {
  // Fitted only against forecasts with a complete pre-match book. Applying
  // the same corrections to unpriced team forecasts hurt validation.
  const cap = (n: number) => Math.max(-0.15, Math.min(0.15, n));
  return {
    balance: cap(-0.0262 * s.margin - 0.0563 * s.finishing),
    draw: cap(0.0472 * s.goals),
  };
}
