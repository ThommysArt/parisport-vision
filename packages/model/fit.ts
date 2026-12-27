import { priorSignal, type PriorSignal } from "./historicalStrength.ts";
import type { League } from "./index.ts";

// Day in UTC, teams, goals, pressure proxies, first-half goals.
export type Row = [
  number,
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number?, // neutral venue
  (number | null)?, // missing xG uses explicit null before optional history
  (number | null)?,
  PriorSignal?,
];
export const DAY = 86400000;
export const epoch = (iso: string) => Math.floor(Date.parse(iso) / DAY);
export function windowStart(day: number) {
  return epoch("2016-01-01");
}
export function csvRows(text: string, code: string): Row[] {
  const [header, ...lines] = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/);
  const names = header.split(",");
  const ix = (name: string) => names.indexOf(name);
  if (
    ["Div", "HomeTeam", "AwayTeam", "Date", "FTHG", "FTAG", "FTR"].some(
      (k) => ix(k) < 0,
    )
  )
    throw Error("Invalid results feed: " + code);
  const seen = new Set<string>(),
    out: Row[] = [];
  for (const line of lines) {
    const fields = line.split(",");
    const val = (k: string) => fields[ix(k)]?.trim();
    if (!val("Date") || (!val("FTHG") && !val("FTAG"))) continue;
    const [d, m, y] = val("Date").split("/").map(Number);
    const day = Date.UTC(y < 100 ? y + 2000 : y, m - 1, d) / DAY;
    const h = val("HomeTeam"),
      a = val("AwayTeam"),
      x = Number(val("FTHG")),
      z = Number(val("FTAG"));
    const key = day + h + "|" + a;
    if (
      !Number.isFinite(day) ||
      !h ||
      !a ||
      h === a ||
      seen.has(key) ||
      val("Div") !== code ||
      !val("FTHG") ||
      !val("FTAG") ||
      ![x, z].every((g) => Number.isInteger(g) && g >= 0 && g <= 30) ||
      val("FTR") !== (x > z ? "H" : x < z ? "A" : "D")
    )
      throw Error("Inconsistent match: " + key);
    seen.add(key);
    function pressure(side: string) {
      const stats = ["S", "ST", "C"].map((k) => val(side + k));
      if (stats.some((s) => !s || !Number.isFinite(+s) || +s < 0)) return -1;
      return +stats[0] * 0.035 + +stats[1] * 0.19 + +stats[2] * 0.03;
    }
    const xg = ["HxG", "AxG"].map(val);
    const known = xg.every(
      (v) => v && Number.isFinite(+v) && +v >= 0 && +v < 20,
    );
    const row: Row = [
      day,
      h,
      a,
      x,
      z,
      pressure("H"),
      pressure("A"),
      Number(val("HTHG") || -1),
      Number(val("HTAG") || -1),
    ];
    const signal = priorSignal(val);
    if (known || signal)
      row.push(0, known ? Number(xg[0]) : null, known ? Number(xg[1]) : null);
    if (signal) row.push(signal);
    out.push(row);
  }
  return out;
}

export function fit(
  rows: Row[],
  cut: number,
  name: string,
  signals = true,
): League {
  const start = windowStart(cut);
  const games = rows.filter((r) => r[0] >= start && r[0] < cut);
  if (!games.length) throw Error("No training results for " + name);
  const ids = new Map<string, number>(),
    base = [0, 0],
    teams: League["teams"] = {};
  const id = (t: string) => {
    if (!ids.has(t)) ids.set(t, ids.size);
    return ids.get(t)!;
  };
  const h: number[] = [],
    a: number[] = [],
    w: number[] = [],
    y: number[] = [];
  let last = 0,
    pressureTotal = 0,
    goalTotal = 0,
    first = 0,
    total = 0;
  for (const [day, home, away, x, z, ph, pa, h1, a1] of games) {
    last = Math.max(last, day);
    if (h1 >= 0 && a1 >= 0) {
      first += h1 + a1;
      total += x + z;
    }
    if (ph >= 0 && pa >= 0) {
      pressureTotal += ph + pa;
      goalTotal += x + z;
    }
  }
  const scale = goalTotal / Math.max(1, pressureTotal);
  const global = games.some((r) => r[9] === 1);
  for (const [day, home, away, x, z, ph, pa, , , , xh, xa] of games) {
    const age = cut - day;
    const weight =
      2 ** (-age / (global ? 730 : 210)) *
      (signals ? 1 + 0.7 * 2 ** (-age / 14) : 1);
    const hasXg = signals && xh != null && xa != null;
    const mix = hasXg ? 0.55 : signals && ph >= 0 && pa >= 0 ? 0.32 : 0;
    h.push(id(home), id(away));
    a.push(id(away), id(home));
    w.push(weight, weight);
    y.push(
      (1 - mix) * x + mix * (hasXg ? xh : scale * ph),
      (1 - mix) * z + mix * (hasXg ? xa : scale * pa),
    );
  }
  // Damped diagonal Newton updates on the penalized Poisson likelihood.
  const n = ids.size,
    dim = 2 + 2 * n,
    b = new Float64Array(dim),
    g = new Float64Array(dim),
    curv = new Float64Array(dim);
  for (let iter = 0; iter < 48; iter++) {
    g.fill(0);
    curv.fill(0);
    for (let i = 0; i < y.length; i++) {
      const j = i % 2,
        k = h[i] + 2,
        l = a[i] + n + 2;
      const neutral = global && games[i >> 1][9] === 1;
      const mean = Math.exp((neutral ? (b[0] + b[1]) / 2 : b[j]) + b[k] + b[l]),
        delta = w[i] * (y[i] - mean),
        f = w[i] * mean;
      if (neutral) {
        g[0] += delta / 2;
        g[1] += delta / 2;
        curv[0] += f / 2;
        curv[1] += f / 2;
      } else {
        g[j] += delta;
        curv[j] += f;
      }
      g[k] += delta;
      g[l] += delta;

      curv[k] += f;
      curv[l] += f;
    }
    for (let j = 0; j < dim; j++) {
      // Walk-forward replay on domestic and international results showed the
      // heavier penalties compressed predicted margins toward the mean without
      // improving accuracy or log loss. These values minimize both.
      const lambda = j < 2 ? 0 : global ? 1 : 3;
      b[j] += (0.45 * (g[j] - lambda * b[j])) / (curv[j] + lambda);
    }
    // Center each set of ratings without changing predicted goal rates.
    for (const offset of [2, n + 2]) {
      let avg = 0;
      for (let j = 0; j < n; j++) avg += b[offset + j] / n;
      for (let j = 0; j < n; j++) b[offset + j] -= avg;
      b[0] += avg;
      b[1] += avg;
    }
  }
  if (!b.every(Number.isFinite)) throw Error("Unstable fit for " + name);
  base[0] = b[0];
  base[1] = b[1];
  for (const [team, i] of ids) teams[team] = [b[2 + i], b[n + 2 + i]];
  return {
    name,
    count: games.length,
    base,
    teams,
    last: new Date(last * DAY).toISOString().slice(0, 10),
    firstHalf: (first + 9) / (total + 20),
  };
}
