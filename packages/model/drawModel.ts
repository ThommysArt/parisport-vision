import { DAY, type Row } from "./fit.ts";

type History = {
  last: number;
  n: number;
  change: number;
  halftime: number;
  pressure: number;
  margin: number;
};

// Keep decayed sums as of the most recent observation for each team.
// Only paired, completed observations contribute to this correction.
export function trainDrawModel(sorted: Row[]) {
  const teams = new Map<string, History>();
  let through = -Infinity;
  for (const [d, h, a, x, y, u, v, s, t] of sorted) {
    through = Math.max(through, d);
    if (
      ![u, v].every((n) => Number.isFinite(n) && n >= 0) ||
      ![s, t].every((n) => Number.isInteger(n) && n >= 0) ||
      s > x ||
      t > y
    )
      continue;
    const half = Math.sign(s - t);
    const change = Math.sign(x - y) - half;
    function observe(name: string, side: number) {
      const old = teams.get(name);
      const decay = old ? 2 ** ((old.last - d) / 150) : 0;
      teams.set(name, {
        last: d,
        n: 1 + decay * (old?.n ?? 0),
        change: side * change + decay * (old?.change ?? 0),
        halftime: side * half + decay * (old?.halftime ?? 0),
        pressure: u + v - 2.7 + decay * (old?.pressure ?? 0),
        margin: side * (u - v) + decay * (old?.margin ?? 0),
      });
    }
    observe(h, 1);
    observe(a, -1);
  }
  return { teams, through };
}

const bound = (v: number, limit: number) =>
  Math.min(limit, Math.max(-limit, v));

export function drawRates(
  model: ReturnType<typeof trainDrawModel>,
  names: string[],
  day: number,
  gap: number,
  pace: number,
  dependence: number,
) {
  const h = model.teams.get(names[0]),
    a = model.teams.get(names[1]);
  if (!h || !a || day <= model.through || day - Math.min(h.last, a.last) > 180)
    return;
  // Shrink short histories with two zero-residual pseudo-games.
  function average(t: History) {
    const n = t.n + 2 * 2 ** ((day - t.last) / 150);
    return {
      change: t.change / n,
      half: t.halftime / n,
      pressure: t.pressure / n,
      margin: t.margin / n,
      idle: Math.min(2, Math.max(-0.6, (day - t.last - 20) / 25)),
    };
  }
  const home = average(h),
    away = average(a);
  const month = new Date(day * DAY).getUTCMonth() + 1;
  const window = Number(month === 1 || month === 8 || month === 9);
  // Training games showed less home advantage during the two transfer
  // periods. Temper the contribution of second-half recoveries already
  // reflected in the result model. See docs/draw-model.md.
  const difference = bound(
    1.0593 * gap -
      0.0324 * window +
      0.0366 * (home.idle - away.idle) -
      0.0737 * (home.change - away.change),
    1.5,
  );
  const pressure = home.pressure + away.pressure;
  const margin = home.margin + away.margin;
  // cosh preserves the total while changing the balance. Only the
  // separate bounded pace correction can change expected total goals.
  const tempo =
    pace +
    Math.log(Math.cosh(gap) / Math.cosh(difference)) +
    bound(
      -0.004 -
        0.047 * (pace - 0.25) +
        0.015 * gap * gap +
        0.035 * pressure +
        0.011 * margin,
      0.12,
    );
  return {
    rates: [Math.exp(tempo + difference), Math.exp(tempo - difference)],
    dependence: bound(
      dependence +
        0.0226 +
        0.0455 * window -
        0.0437 * gap * gap -
        0.0709 * margin +
        0.0231 * home.half * away.half,
      0.2,
    ),
  };
}
