import { fit, DAY, windowStart, type Row } from "./fit.ts";
import { markets, forecast, type League } from "./index.ts";
export type Results = Record<string, Row[]>;
export function due(last: number, now: number) {
  return now - last >= 7 * DAY;
}
export function mergeRows(old: Row[], incoming: Row[], day: number) {
  const rows = new Map<string, Row>();
  for (const r of [...old, ...incoming])
    if (r[0] < day && r[0] >= windowStart(day))
      rows.set(JSON.stringify(r.slice(0, 3)), r);
  return [...rows.values()].sort((a, b) => a[0] - b[0]);
}
// Hold out four weeks, including all matches on each cutoff day.
export function retrain(rows: Row[], cut: number, name: string) {
  const league = fit(rows, cut, name),
    before = fit(rows, cut - 28, name);
  let n = 0,
    hits = 0,
    loss = 0,
    brier = 0;
  for (const [d, h, a, x, y, , , , , neutral] of rows) {
    if (d < cut - 28 || d >= cut) continue;
    before.teams[h] ??= [0, 0];
    before.teams[a] ??= [0, 0];
    const raw = forecast(before, h, a);
    const shift = (before.base[0] - before.base[1]) / 2;
    const m = neutral
      ? markets(raw.home * Math.exp(-shift), raw.away * Math.exp(shift))
      : raw;
    const answer = x > y ? 0 : x === y ? 1 : 2;
    hits += Number(m.result.indexOf(Math.max(...m.result)) === answer);
    loss -= Math.log(Math.max(1e-12, m.result[answer]));
    brier += (m.goals[2] - Number(x + y > 2)) ** 2;
    n++;
  }
  return { league, n, hits, loss, brier };
}
export function validate(league: League) {
  if (
    league.count < 100 ||
    Object.keys(league.teams).length < 10 ||
    [...league.base, ...Object.values(league.teams).flat()].some(
      (n) => !Number.isFinite(n) || Math.abs(n) > 3,
    )
  )
    throw Error("Invalid fit: " + league.name);
}
