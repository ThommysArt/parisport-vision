import type { Row } from "./fit.ts";

// Only attached to completed result rows. Keep historical log ratios, never
// a price for the match being forecast. No closing (C) columns are used.
export type PriorSignal = [result: number, total?: number];
export function priorSignal(
  field: (key: string) => string | undefined,
): PriorSignal | undefined {
  function ratio(keys: string[], prefixes: string[]) {
    for (const prefix of prefixes) {
      const prices = keys.map((key) => Number(field(prefix + key)));
      if (!prices.every((p) => Number.isFinite(p) && p > 1 && p <= 1000))
        continue;
      const sum = prices.reduce((s, p) => s + 1 / p, 0);
      if (sum >= 0.99 && sum <= 1.25)
        return Math.log(prices[prices.length - 1] / prices[0]);
    }
  }
  const result = ratio(["H", "D", "A"], ["Avg", "BbAv", "B365", "PS"]);
  if (result === undefined) return;
  const total = ratio([">2.5", "<2.5"], ["Avg", "BbAv", "B365", "P"]);
  return total === undefined ? [result] : [result, total];
}

type Club = {
  strength: number;
  pace: number;
  n: number;
  totals: number;
  last: number;
  lastTotal: number;
};

// A residual measures how far an earlier consensus was from expectations
// given both opponents. A strength surprise moves clubs in opposite
// directions. A pace surprise updates both in the same direction.
export function trainHistory(sorted: Row[]) {
  let venue = 0.44,
    leaguePace = 0,
    first: number | undefined,
    through = -Infinity;
  const clubs = new Map<string, Club>();
  function club(name: string, d: number) {
    const old = clubs.get(name);
    if (old && d - old.last <= 365) return old;
    const strength = first !== undefined && d - first > 365 ? -0.48 : 0;
    const team = { strength, pace: 0, n: 0, totals: 0, last: d, lastTotal: 0 };
    clubs.set(name, team);
    return team;
  }
  for (const row of sorted) {
    const signal = row[12];
    if (!signal || row[9] || !Number.isFinite(signal[0])) continue;
    const [d, h, a] = row;
    first ??= d;
    through = d;
    const home = club(h, d),
      away = club(a, d);
    const [result, total] = signal;
    const step = 0.35 * (result - venue - home.strength + away.strength);
    home.strength += step;
    away.strength -= step;
    home.n++;
    away.n++;
    home.last = away.last = d;
    venue += 0.01 * (result - venue);
    if (total !== undefined && Number.isFinite(total)) {
      const change = 0.15 * (total - leaguePace - home.pace - away.pace);
      home.pace += change;
      away.pace += change;
      home.totals++;
      away.totals++;
      home.lastTotal = away.lastTotal = d;
      leaguePace += 0.01 * (total - leaguePace);
    }
  }
  return { clubs, venue, leaguePace, through };
}
export function historyInputs(
  model: ReturnType<typeof trainHistory>,
  names: string[],
  day: number,
  neutral: boolean,
) {
  // The fit can also be opened from a finished game's current analysis.
  // Never reuse a market observation from that date or a later date.
  if (!(day > model.through)) return;
  const home = model.clubs.get(names[0]),
    away = model.clubs.get(names[1]);
  if (!home || !away) return;
  function support(n: number, last: number) {
    return Math.max(0, Math.min(1, (n - 2) / 6, (180 - (day - last)) / 60));
  }
  const w = support(Math.min(home.n, away.n), Math.min(home.last, away.last));
  if (!w) return;
  const t = Math.min(
    w,
    support(
      Math.min(home.totals, away.totals),
      Math.min(home.lastTotal, away.lastTotal),
    ),
  );
  const pace = Math.max(
    -2,
    Math.min(2, model.leaguePace + home.pace + away.pace),
  );
  const strength = home.strength - away.strength + (neutral ? 0 : model.venue);
  return { weight: w, totalWeight: t, strength, pace };
}
export function historyRates(
  model: ReturnType<typeof trainHistory>,
  names: string[],
  day: number,
  neutral: boolean,
  gap: number,
  mean: number,
) {
  const inputs = historyInputs(model, names, day, neutral);
  if (!inputs) return;
  const { weight: w, totalWeight: t, pace, strength } = inputs;
  // A given log price ratio implies a smaller relative goal-rate difference
  // in high-scoring games. Fade that interaction if totals are missing.
  const balance =
    0.305 * gap +
    (0.217 + t * (0.016 - 0.063 * pace)) * strength -
    (neutral ? 0 : 0.006);
  const updated = gap + w * (Math.max(-1.5, Math.min(1.5, balance)) - gap);
  const tempo = 0.116 + 0.534 * mean - 0.123 * updated ** 2 + 0.161 * pace;
  return { gap: updated, mean: mean + t * (tempo - mean) };
}
