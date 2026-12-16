// Regularization audit replay. Fits the shipped Poisson model at alternative
// ridge penalties and half-lives on public football-data CSVs and scores the
// following month walk-forward, so penalty choices stay measurable without the
// private pack. Run from the repository root after filling data/raw with
// <season>/<code>.csv files (ml/download.py layout) and, optionally,
// data/raw/international.csv in the martj42 column order.
//
//   node ml/regularization-replay.mjs                    # domestic sweep
//   node ml/regularization-replay.mjs --international    # shared pool sweep
import { readFileSync } from "node:fs";
import { csvRows, DAY, fit, windowStart } from "../packages/model/fit.ts";
import { markets } from "../packages/model/index.ts";

const international = process.argv.includes("--international");
const ROOT = new URL("..", import.meta.url).pathname;
const LEAGUES = [
  "E0",
  "SP1",
  "D1",
  "I1",
  "F1",
  "P1",
  "N1",
  "B1",
  "T1",
  "SC0",
  "E1",
];
const SEASONS = Array.from({ length: 12 }, (_, i) => `${15 + i}${16 + i}`);
const END = new Date().toISOString().slice(0, 10);

const byCode = {};
for (const season of SEASONS)
  for (const code of LEAGUES) {
    try {
      const text = readFileSync(
        `${ROOT}data/raw/${season}/${code}.csv`,
        "utf8",
      );
      (byCode[code] ??= []).push(...csvRows(text, code));
    } catch {
      /* Missing season or league: replay what is cached. */
    }
  }

const world = [];
try {
  for (const line of readFileSync(`${ROOT}data/raw/international.csv`, "utf8")
    .trim()
    .split("\n")
    .slice(1)) {
    const [date, h, a, x, y, , city, country, neutral] = line.split(",");
    const d = Math.floor(Date.parse(date + "T00:00:00Z") / DAY);
    if (!Number.isFinite(d) || d < windowStart(0)) continue;
    if (![x, y].every((g) => Number.isInteger(+g) && +g >= 0)) continue;
    world.push([
      d,
      h,
      a,
      +x,
      +y,
      -1,
      -1,
      -1,
      -1,
      neutral === "TRUE" || country !== city ? 1 : 0,
    ]);
  }
  world.sort((a, b) => a[0] - b[0]);
} catch {
  if (international)
    throw Error("data/raw/international.csv is required for --international");
}

const monthly = (from) => {
  const out = [];
  for (let t = Date.parse(from); t < Date.parse(END);)
    (out.push(Math.floor(t / DAY)),
      (t = new Date(t).setUTCMonth(new Date(t).getUTCMonth() + 1)));
  return out;
};

function slope(pred, act) {
  const n = pred.length;
  const mp = pred.reduce((a, b) => a + b, 0) / n,
    ma = act.reduce((a, b) => a + b, 0) / n;
  let num = 0,
    den = 0;
  for (let i = 0; i < n; i++) {
    num += (pred[i] - mp) * (act[i] - ma);
    den += (pred[i] - mp) ** 2;
  }
  return num / den;
}

// The shipped fit with an overridable penalty, mirroring fit.ts otherwise.
function tuned(rows, cut, { lambda, halfLife, global = false }) {
  const games = rows.filter((r) => r[0] < cut);
  const ids = new Map();
  const id = (t) => {
    if (!ids.has(t)) ids.set(t, ids.size);
    return ids.get(t);
  };
  const h = [],
    a = [],
    w = [],
    y = [];
  let pressureTotal = 0,
    goalTotal = 0;
  for (const [day, , , x, z, ph, pa] of games)
    if (ph >= 0 && pa >= 0) {
      pressureTotal += ph + pa;
      goalTotal += x + z;
    }
  const scale = goalTotal / Math.max(1, pressureTotal);
  for (const [day, home, away, x, z, ph, pa, , , , xh, xa] of games) {
    const age = cut - day;
    const weight = 2 ** (-age / halfLife) * (1 + 0.7 * 2 ** (-age / 14));
    const hasXg = xh !== undefined && xa !== undefined;
    const mix = hasXg ? 0.55 : ph >= 0 && pa >= 0 ? 0.32 : 0;
    h.push(id(home), id(away));
    a.push(id(away), id(home));
    w.push(weight, weight);
    y.push(
      (1 - mix) * x + mix * (hasXg ? xh : scale * ph),
      (1 - mix) * z + mix * (hasXg ? xa : scale * pa),
    );
  }
  const n = ids.size,
    dim = 2 + 2 * n;
  const beta = new Float64Array(dim),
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
      const mean = Math.exp(
        (neutral ? (beta[0] + beta[1]) / 2 : beta[j]) + beta[k] + beta[l],
      );
      const delta = w[i] * (y[i] - mean),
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
      const lam = j < 2 ? 0 : lambda;
      beta[j] += (0.45 * (g[j] - lam * beta[j])) / (curv[j] + lam);
    }
    for (const offset of [2, n + 2]) {
      let avg = 0;
      for (let j = 0; j < n; j++) avg += beta[offset + j] / n;
      for (let j = 0; j < n; j++) beta[offset + j] -= avg;
      beta[0] += avg;
      beta[1] += avg;
    }
  }
  if (!Array.from(beta).every(Number.isFinite)) throw Error("Unstable fit");
  const base = [beta[0], beta[1]];
  const teams = {};
  for (const [team, i] of ids) teams[team] = [beta[2 + i], beta[n + 2 + i]];
  return { base, teams };
}

const VARIANTS = international
  ? [6, 4, 3, 2, 1].map((lambda) => ({
      label: "lambda " + lambda,
      lambda,
      halfLife: 730,
      global: true,
    }))
  : [
      { label: "current", lambda: 10, halfLife: 210 },
      { label: "lambda 5", lambda: 5, halfLife: 210 },
      { label: "shipped", lambda: 3, halfLife: 210 },
      { label: "lambda 1", lambda: 1, halfLife: 210 },
      { label: "half-life 310", lambda: 3, halfLife: 310 },
    ];

const stats = VARIANTS.map(() => ({
  n: 0,
  hits: 0,
  loss: 0,
  brier: 0,
  mP: [],
  mA: [],
  tP: [],
  tA: [],
}));
const today = Math.floor(Date.parse(END) / DAY);
const cutoffs = monthly(international ? "2025-01-01" : "2025-02-01");
const pools = international
  ? [{ code: "INT", rows: world }]
  : Object.entries(byCode).map(([code, rows]) => ({ code, rows }));

for (const cut of cutoffs)
  for (const { code, rows } of pools) {
    if (rows.length < 400) continue;
    for (let v = 0; v < VARIANTS.length; v++) {
      let model;
      try {
        model = tuned(rows, cut, VARIANTS[v]);
      } catch {
        continue;
      }
      const shift = (model.base[0] - model.base[1]) / 2;
      for (const [d, h, a, x, y, , , , , neutral] of rows) {
        if (d < cut || d >= Math.min(today, cut + 31)) continue;
        const th = model.teams[h],
          ta = model.teams[a];
        if (!th || !ta) continue;
        let lam = Math.exp(model.base[0] + th[0] + ta[1]);
        let mu = Math.exp(model.base[1] + ta[0] + th[1]);
        if (neutral) {
          lam *= Math.exp(-shift);
          mu *= Math.exp(shift);
        }
        const m = markets(lam, mu);
        const s = stats[v];
        const answer = x > y ? 0 : x === y ? 1 : 2;
        s.n++;
        s.hits += Number(m.result.indexOf(Math.max(...m.result)) === answer);
        s.loss -= Math.log(Math.max(1e-12, m.result[answer]));
        s.brier += (m.goals[2] - Number(x + y > 2)) ** 2;
        s.mP.push(lam - mu);
        s.mA.push(x - y);
        s.tP.push(lam + mu);
        s.tA.push(x + y);
      }
    }
  }

console.log(
  "variant".padEnd(16),
  "n".padEnd(7),
  "accuracy".padEnd(10),
  "logloss".padEnd(9),
  "brier".padEnd(8),
  "marginSlope".padEnd(12),
  "totalPred".padEnd(10),
  "totalActual",
);
for (let v = 0; v < VARIANTS.length; v++) {
  const s = stats[v];
  if (!s.n) continue;
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  console.log(
    VARIANTS[v].label.padEnd(16),
    String(s.n).padEnd(7),
    (s.hits / s.n).toFixed(4).padEnd(10),
    (s.loss / s.n).toFixed(4).padEnd(9),
    (s.brier / s.n).toFixed(4).padEnd(8),
    slope(s.mP, s.mA).toFixed(3).padEnd(12),
    mean(s.tP).toFixed(3).padEnd(10),
    mean(s.tA).toFixed(3),
  );
}
