import { trainClub } from "./club.ts";
import { trainNational } from "./national.ts";
import { worldNames } from "./international.ts";
import { trainDomestic } from "./domestic.ts";
import timing from "./timing.json" with { type: "json" };
import { DAY, type Row } from "./fit.ts";
import type { League, Fixture } from "./index.ts";

export type Form = {
  elo: number;
  played: number;
  last: number;
  attack: number;
  against: number;
  form: number;
  points: number;
  season: number;
  recent: number[][];
  opponents: { name: string; venue: string }[];
  games: number;
};
const blank = (): Form => ({
  elo: 0,
  played: 0,
  last: 0,
  attack: 1.35,
  against: 1.35,
  form: 0,
  points: 0,
  season: 0,
  recent: [],
  opponents: [],
  games: 0,
});
type Analogue = {
  day: number;
  home: string;
  away: string;
  score: number[];
  vector: number[];
};
export type Specialist = {
  club?: ReturnType<typeof trainClub>;
  national?: ReturnType<typeof trainNational>;
  dynamic?: ReturnType<typeof trainDomestic>;
  teams: Record<string, Form>;
  weights: number[];
  review: number[];
  matches: Analogue[];
};
const trained = new WeakMap<League, Specialist>();
export const clamp = (n: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, n));
const dot = (x: number[], w: number[]) =>
  x.reduce((s, v, i) => s + v * w[i], 0);
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
function inputs(t: Form, o: Form, day: number, venue: number) {
  return [
    1,
    venue,
    clamp(t.elo - o.elo, -2.5, 2.5),
    t.attack - 1.35,
    o.against - 1.35,
    t.form - o.form,
    Number(day - t.last <= 3) - Number(day - o.last <= 3),
    t.against - 1.35,
    o.attack - 1.35,
  ];
}
function reviewInputs(a: Form, b: Form, u: number, v: number) {
  return [
    1,
    Math.abs(u - v),
    Math.abs(a.elo - b.elo),
    Math.abs(a.form - b.form),
    Number(Math.min(a.played, b.played) < 8),
    Number((a.elo - b.elo) * (u - v) < 0),
    Math.abs(a.against - b.against),
  ];
}
const predict = (x: number[], w: number[]) =>
  Math.exp(clamp(dot(x, w), -1.8, 1.65));
// One chronological pass. The reviewer sees each prediction *before* learning its outcome.
export function trainSpecialists(rows: Row[], cut: number): Specialist {
  const teams: Record<string, Form> = {},
    matches: Analogue[] = [];
  const weights = [0.25, 0.1, 0.4, 0.15, 0.15, 0, 0, 0, 0],
    review = [0.25, -0.5, -0.2, 0, 0, 0, 0];
  let step = 0;
  for (const [d, h, a, x, y, ph, pa, , , neutral, xh, xa] of rows) {
    if (d >= cut) continue;
    const t = (teams[h] ??= blank()),
      o = (teams[a] ??= blank());
    const venue = neutral ? 0 : 1;
    const vectors = [inputs(t, o, d, venue), inputs(o, t, d, -venue)];
    const [u, v] = vectors.map((z) => predict(z, weights));
    const r = reviewInputs(t, o, u, v);
    const miss = Number(u >= v ? x <= y : y <= x);
    const err = miss - sigmoid(dot(r, review));
    const lr = 0.012 / Math.sqrt(1 + step++ / 500);
    for (let i = 0; i < review.length; i++)
      review[i] += lr * (err * r[i] - 0.01 * review[i]);
    for (let i = 0; i < weights.length; i++) {
      const grad = (x - u) * vectors[0][i] + (y - v) * vectors[1][i];
      weights[i] += lr * (clamp(grad, -4, 4) - 0.025 * weights[i]);
    }
    const expected = sigmoid(1.45 * (t.elo - o.elo) + 0.3 * venue);
    const delta =
      0.1 *
      ((x > y ? 1 : x === y ? 0.5 : 0) - expected) *
      Math.min(2, 1 + Math.abs(x - y) * 0.2);
    t.elo += delta;
    o.elo -= delta;
    const quality = (g: number, p: number, xg?: number | null) =>
      xg != null ? xg : p >= 0 ? p : g;
    const q = [quality(x, ph, xh), quality(y, pa, xa)];
    const season = new Date(d * DAY - 181 * DAY).getUTCFullYear();
    for (let i = 0; i < 2; i++) {
      const f = i ? o : t,
        goals = i ? y : x,
        conceded = i ? x : y;
      if (f.season !== season) {
        f.season = season;
        f.points = 0;
        f.games = 0;
      }
      f.games++;
      f.played++;
      f.last = d;
      f.points += goals > conceded ? 3 : goals === conceded ? 1 : 0;
      f.attack =
        0.91 * f.attack + 0.09 * clamp(0.65 * q[i] + 0.35 * goals, 0, 5);
      f.against =
        0.91 * f.against +
        0.09 * clamp(0.65 * q[1 - i] + 0.35 * conceded, 0, 5);
      f.form = 0.8 * f.form + 0.2 * clamp((goals - conceded) / 2, -1, 1);
      f.recent.unshift([
        d,
        goals,
        conceded,
        q[i],
        q[1 - i],
        Number(xh != null),
        Number(ph >= 0 || xh != null),
      ]);
      f.opponents.unshift({
        name: i ? h : a,
        venue: neutral ? "N" : i ? "A" : "H",
      });
      if (f.recent.length > 10) {
        f.recent.pop();
        f.opponents.pop();
      }
    }
    matches.push({
      day: d,
      home: h,
      away: a,
      score: [x, y],
      vector: vectors[0],
    });
  }
  return { teams, weights, review, matches };
}
export function attach(
  model: League,
  rows: Row[],
  cut: number,
  pools?: Record<string, Row[]>,
) {
  const trainedLeague = trainSpecialists(rows, cut);
  if (
    !Object.hasOwn(worldNames, model.name) &&
    !Object.values(worldNames).includes(model.name)
  )
    trainedLeague.dynamic = trainDomestic(rows, cut);
  if (model.name === "INT" || model.name === worldNames.INT)
    trainedLeague.national = trainNational(rows, cut);
  if ((model.name === "CLUB" || model.name === worldNames.CLUB) && pools) {
    // Bridge domestic and cross-border opponents using canonical team names.
    const local = Object.entries(pools)
      .filter(([code]) => code !== "CLUB" && code !== "INT")
      .flatMap(([, games]) => games.filter(([day]) => day < cut));
    if (local.length) trainedLeague.club = trainClub([...rows, ...local], cut);
  }
  trained.set(model, trainedLeague);
}
export function specialist(model: League, match: Fixture, day: number) {
  const s = trained.get(model);
  if (!s) return;
  const a = s.teams[match.home],
    b = s.teams[match.away];
  if (!a || !b) return;
  const x = inputs(a, b, day, match.neutral ? 0 : 1),
    y = inputs(b, a, day, match.neutral ? 0 : -1);
  const u = predict(x, s.weights),
    v = predict(y, s.weights);
  const risk = sigmoid(dot(reviewInputs(a, b, u, v), s.review));
  return { teams: [a, b], rates: [u, v], risk, vector: x, league: s };
}
export function analogues(s: ReturnType<typeof specialist>, before: number) {
  if (!s) return [];
  return s.league.matches
    .filter((e) => e.day < before)
    .map((e) => ({
      ...e,
      distance: e.vector.reduce((sum, n, i) => sum + (n - s.vector[i]) ** 2, 0),
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5);
}

// Conditional 5-minute scoring process. Common random numbers make scenario changes comparable.
export function simulate(
  rates: number[],
  count: number,
  minute = 0,
  score = [0, 0],
  fatigue = [0, 0],
  pulse = 0,
  dismissals = [0, 0],
  seed = 71921,
  projected?: number[][],
) {
  if (
    !Number.isInteger(count) ||
    count <= 0 ||
    minute < 0 ||
    minute > 90 ||
    rates.length !== 2 ||
    rates.some((v) => !Number.isFinite(v) || v < 0 || v > 20)
  )
    throw Error("Invalid scenario");
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed + 0.5) / 4294967296;
  };
  // For each quarter hour count paths with goals by either side and quiet paths.
  const pressureByBin = Array<number>(18).fill(0);
  const windows = Array.from({ length: 6 }, () => [0, 0, 0]);
  const results = [0, 0, 0],
    first = [0, 0, 0],
    comeBack = [0, 0];
  let over = 0,
    both = 0;
  const poisson = (rate: number) => {
    let n = 0,
      p = random();
    const end = Math.exp(-rate);
    while (p > end) {
      n++;
      p *= random();
    }
    return n;
  };
  for (let i = 0; i < count; i++) {
    let h = score[0],
      a = score[1],
      opening = 1,
      trailedH = h < a,
      trailedA = a < h;
    let startH = h,
      startA = a;
    let balance = dismissals[1] - dismissals[0],
      freshHome = 0,
      freshAway = 0;
    for (let m = minute; m < 90; m = (Math.floor(m / 5) + 1) * 5) {
      const j = Math.floor(m / 5);
      const portion = ((j + 1) * 5 - m) / 5;
      const intensity = portion * timing.intervals[j];
      const strength = clamp(balance, -1, 1);
      const subs = portion * timing.substitutions[j];
      if (random() < subs) freshHome++;
      if (random() < subs) freshAway++;
      const pressure = 0.12 * pulse * 2 ** (-(m - minute) / 5);
      const state = clamp((a - h) * 0.05, -0.12, 0.12);
      const homeRate =
        (projected ? projected[0][j] * portion : rates[0] * intensity) *
        timing.strength[strength + 1] *
        Math.exp(
          state +
            pressure +
            (m >= 70 ? fatigue[1] / (1 + 0.25 * freshAway) : 0),
        );
      const awayRate =
        (projected ? projected[1][j] * portion : rates[1] * intensity) *
        timing.strength[1 - strength] *
        Math.exp(
          -state -
            pressure +
            (m >= 70 ? fatigue[0] / (1 + 0.25 * freshHome) : 0),
        );
      if (projected && homeRate + awayRate > 0)
        pressureByBin[j] += (homeRate - awayRate) / (homeRate + awayRate);
      const x = poisson(homeRate),
        y = poisson(awayRate);
      if (opening === 1 && x + y) opening = random() < x / (x + y) ? 0 : 2;

      const red = portion * timing.cards[j];
      balance += Number(random() < red) - Number(random() < red);
      h += x;
      a += y;
      if (projected && j % 3 === 2) {
        const w = windows[Math.floor(j / 3)];
        w[0] += Number(h > startH);
        w[1] += Number(h === startH && a === startA);
        w[2] += Number(a > startA);
        startH = h;
        startA = a;
      }
      trailedH ||= h < a;
      trailedA ||= a < h;
    }
    results[h > a ? 0 : h === a ? 1 : 2]++;
    first[opening]++;
    over += Number(h + a >= 3);
    both += Number(h > 0 && a > 0);
    comeBack[0] += Number(trailedH && h > a);
    comeBack[1] += Number(trailedA && a > h);
  }
  const normalized = (xs: number[]) => xs.map((n) => n / count);
  return {
    count,
    pressure: projected ? normalized(pressureByBin) : [],
    windows: projected ? windows.map(normalized) : [],
    results: normalized(results),
    first: normalized(first),
    comeBack: normalized(comeBack),
    over: over / count,
    both: both / count,
  };
}
