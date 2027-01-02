const sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
type Career = {
  age?: number;
  n: number;
  surface: number;
  elo: number;
  ace: number;
  all?: number[];
  ratings?: number[];
  rank?: number;
};

// Logistic specialists fitted on earlier tournament dates. Piecewise slopes
// separate rank differences inside the top 20 and outside the top 100.
// All features are paired differences, so player order has no intercept.
function careerGap(
  tour: string,
  surface: string,
  a: Career,
  b: Career,
  points: boolean,
) {
  const idx = ["Hard", "Clay", "Grass"].indexOf(surface);
  if (
    idx < 0 ||
    !a.age ||
    !b.age ||
    !a.rank ||
    !b.rank ||
    ![a, b].every(
      (p) => Number.isFinite(p.age) && p.n >= 3 && p.all?.length === 12,
    )
  )
    return;
  const atp = tour === "ATP";

  function features(p: Career) {
    const age = p.age!,
      r = p.rank!;
    const shared = [
      -Math.log(r),
      (age - 26) / 5,
      Math.log(p.n),
      Math.log(Math.max(1, 20 / r)),
      Math.log(Math.min(1, 100 / r)),
      Math.max(0, 23 - age) / 4,
      Math.max(0, age - 30) / 5,
      (p.elo - 1500) * 0.00575,
      Math.log(p.n + p.surface),
      18 * p.ace,
    ];
    if (points)
      return [...shared, 18 * p.ratings![0], 18 * p.ratings![2 + idx]];
    const s = p.all!,
      base = atp ? 0.64 : 0.58;
    const net =
      (s[4] + s[5] + base * 350) / (s[2] + 350) +
      (s[9] + (1 - base) * 350) / (s[8] + 350) -
      1;
    return [...shared, 18 * net, Math.log((s[1] + 4) / (s[0] - s[1] + 4))];
  }
  const weights = points
    ? atp
      ? [
          -0.007, -0.136, -0.508, 0.22, 0.212, 0.189, 0.065, 0.127, 0.62, 0.037,
          0.275, 0.324,
        ]
      : [
          0.071, -0.116, -0.306, -0.005, 0.176, 0.164, 0.122, 0.103, 0.457,
          0.133, 0.314, 0.222,
        ]
    : atp
      ? [
          -0.025, -0.16, -0.875, 0.207, 0.281, 0.172, 0.085, 0.748, 1.026, 0.04,
          0.693, -0.562,
        ]
      : [
          0.028, -0.134, -0.521, -0.009, 0.266, 0.163, 0.138, 0.803, 0.73,
          0.126, 0.652, -0.559,
        ];
  const x = features(a),
    y = features(b);
  const gap = weights.reduce((sum, w, i) => sum + w * (x[i] - y[i]), 0) / 18;
  return Number.isFinite(gap)
    ? Math.max(-0.12, Math.min(0.12, gap))
    : undefined;
}
// Build the matched experts only from paired, pre-match evidence. The
// record model remains available when a pack lacks point ratings.
export function careerEstimate(
  tour: string,
  surface: string,
  a: Career,
  b: Career,
  serviceGap: number,
) {
  if (![a, b].every((p) => Number.isInteger(p.rank) && p.rank! > 0)) return;
  const record = careerGap(tour, surface, a, b, false);
  if (record === undefined) return;
  if (
    ![a, b].every(
      (p) => p.ratings?.length === 5 && p.ratings.every(Number.isFinite),
    )
  )
    return { gap: record, source: "historical point totals and Elo" };
  const points = careerGap(tour, surface, a, b, true);
  if (points === undefined) return;
  if (tour === "ATP")
    return {
      gap: (record + points) / 2,
      source: "opponent-adjusted points and historical point totals",
    };
  // In WTA replays the record model lost to the point model. Retain the
  // original rating blend for upsets disputed by the paired tour ranks.
  if ((0.85 * points + 0.15 * serviceGap) * (b.rank! - a.rank!) <= 0) return;
  return { gap: points, source: "opponent-adjusted points" };
}

// Trained only on scheduled singles with no service profile for at
// least one side. Extreme rank ratios have little historical support.
export function rankOnlyWinner(left?: number, right?: number) {
  if (
    ![left, right].every((r) => Number.isSafeInteger(r) && r! > 0) ||
    left === right
  )
    return;
  const gap = Math.max(-3, Math.min(3, Math.log(right! / left!)));
  const win = 1 / (1 + Math.exp(-0.81 * gap));
  return [win, 1 - win];
}

type FormSide = {
  rank?: number;
  ratings?: number[];
  balance: number;
  opposition: number;
};

// A valid result is worth +1/2 for the winner and -1/2 for the loser.
// A 7–6 tie-break counts as one set. Walkovers, partial scores and match
// tie-break formats provide no observations for this specialist.
export function completedResult(
  left: number[],
  right: number[],
  bestOf?: number,
) {
  if (left.length !== right.length || left.length < 2 || left.length > 5)
    return;
  let a = 0,
    b = 0;
  const need =
    bestOf === 5 || (bestOf === undefined && left.length > 3) ? 3 : 2;
  for (let i = 0; i < left.length; i++) {
    const x = left[i],
      y = right[i];
    const hi = Math.max(x, y),
      lo = Math.min(x, y);
    if (
      Math.max(a, b) >= need ||
      ![x, y].every(Number.isInteger) ||
      lo < 0 ||
      !(
        (hi === 6 && lo <= 4) ||
        (hi === 7 && (lo === 5 || lo === 6)) ||
        (need === 3 && i === 2 * need - 2 && hi >= 8 && hi - lo === 2)
      )
    )
      return;
    if (x > y) a++;
    else b++;
  }
  if (Math.max(a, b) === need) return a > b ? 0.5 : -0.5;
}

// Residuals fitted on October–December 2019–23. A player outside the
// top 100 changes the reliability of the base gap on both tours. For
// WTA, differences farther down the ranking carry separate information.
export function formFeatures(
  tour: string,
  a: FormSide,
  b: FormSide,
  gap: number,
) {
  if (
    ![a, b].every(
      (p) =>
        Number.isSafeInteger(p.rank) &&
        p.rank! > 0 &&
        p.ratings?.length === 5 &&
        p.ratings.every(Number.isFinite) &&
        Number.isFinite(p.balance) &&
        Number.isFinite(p.opposition),
    )
  )
    return;
  const uncertain = Math.max(a.rank!, b.rank!) > 100 ? 18 * gap : 0;
  const tail = (r: number) => Math.log(Math.min(1, 100 / r));
  return tour === "ATP"
    ? [a.balance - b.balance, 18 * (a.ratings![0] - b.ratings![0]), uncertain]
    : [
        18 * (a.opposition - b.opposition),
        uncertain,
        tail(a.rank!) - tail(b.rank!),
      ];
}

export function formAdjustment(tour: string, features?: number[]) {
  if (!features) return 0;
  const weights =
    tour === "ATP" ? [0.154, 0.029, -0.214] : [0.039, -0.349, 0.345];
  const move = weights.reduce((sum, w, i) => sum + w * features[i], 0) / 18;
  // Limit extrapolation for unusual rankings or a one-sided recent feed.
  return Math.max(-0.04, Math.min(0.04, move));
}

// A service game ends in four to six points or reaches deuce. Each pair
// after deuce has the same chance to split, extending the game once more.
function hold(p: number) {
  const q = 1 - p;
  const deuce = (p * p) / (p * p + q * q);
  return p ** 4 * (1 + 4 * q + 10 * q * q) + 20 * (p * q) ** 3 * deuce;
}

// A set has five service games apiece up to 5–5. Completing hypothetical
// remaining games after an early win cannot change who got to six first.
// An equal split leads to two more games and, if split, a tie-break.
// The same identity applies to points in a tie-break with a two-point
// winning margin. After 6–6 or 9–9 each pair has one serve per player.
function race(serve: number, receive: number, pairs: number, split: number) {
  const distribution = Array(2 * pairs + 1).fill(0) as number[];
  distribution[0] = 1;
  for (let i = 0; i < 2 * pairs; i++) {
    const p = i % 2 ? receive : serve;
    for (let k = i + 1; k > 0; k--)
      distribution[k] = distribution[k] * (1 - p) + distribution[k - 1] * p;
    distribution[0] *= 1 - p;
  }
  return sum(distribution.slice(pairs + 1)) + distribution[pairs] * split;
}

function setProbability(left: number, right: number, decider: boolean) {
  const a = hold(left),
    b = 1 - hold(right);
  const extended =
    (left * (1 - right)) / (left * (1 - right) + (1 - left) * right);
  const tie = race(left, 1 - right, decider ? 9 : 6, extended);
  return race(a, b, 5, a * b + (a * (1 - b) + (1 - a) * b) * tie);
}

// Match the second and fourth moments of the simulator's triangular
// match-day service variation with three integration nodes per player.
// Each draw stays fixed for the entire match. Mixing the set probabilities
// before computing the match would understate the odds of straight sets.
const formOffset = 0.045 * Math.sqrt(0.4);
const formNodes = [
  [-formOffset, 5 / 24],
  [0, 14 / 24],
  [formOffset, 5 / 24],
];
export function setForecast(
  left: number,
  right: number,
  best: number,
  slam: boolean,
) {
  const stages = Array.from({ length: best }, () => [0, 0]);
  const scores = new Map<string, number>();
  const need = (best + 1) / 2;
  let win = 0;
  for (const [x, wx] of formNodes)
    for (const [y, wy] of formNodes) {
      const p = setProbability(left + x, right + y, false);
      const last = slam ? setProbability(left + x, right + y, true) : p;
      function walk(a: number, b: number, mass: number) {
        if (a === need || b === need) {
          const key = a + "–" + b;
          scores.set(key, (scores.get(key) ?? 0) + mass);
          if (a === need) win += mass;
          return;
        }
        const i = a + b;
        const chance = i === best - 1 ? last : p;
        stages[i][0] += mass * chance;
        stages[i][1] += mass * (1 - chance);
        walk(a + 1, b, mass * chance);
        walk(a, b + 1, mass * (1 - chance));
      }
      walk(0, 0, wx * wy);
    }
  return { win, stages, scores };
}

// Fit on WTA best-of-three matches only. Condition on each possible winner
// separately, then recombine with the original match probabilities.
export function wtaLength(base: ReturnType<typeof setForecast>) {
  if (base.stages.length !== 3) return;
  return matchLength(base, 0.612);
}

// Apply a multiplier per set conceded conditional on a given winner.
// The final set goes to that winner. Earlier sets are exchangeable under
// each match-day form draw, including in best-of-five matches.
export function matchLength(
  base: ReturnType<typeof setForecast>,
  factor: number,
) {
  const best = base.stages.length;
  if (![3, 5].includes(best) || !(factor > 0 && factor <= 1)) return;
  const need = (best + 1) / 2;
  const scores = new Map<string, number>();
  const stages = Array.from({ length: best }, () => [0, 0]);
  const weights: number[][] = [];
  for (const winner of [0, 1]) {
    const keys = Array.from({ length: need }, (_, j) =>
      winner ? j + "–" + need : need + "–" + j,
    );
    const mass = keys.map((key) => base.scores.get(key) ?? 0);
    if (!mass.every((p) => p > 0) || sum(mass) > 1 + 1e-10) return;
    const scale = sum(mass) / sum(mass.map((p, j) => p * factor ** j));
    weights.push(mass.map((_, j) => scale * factor ** j));
    for (const [j, key] of keys.entries()) {
      const p = mass[j] * weights[winner][j];
      scores.set(key, p);
      const last = need + j - 1;
      stages[last][winner] += p;
      for (let k = 0; k < last; k++) {
        stages[k][winner] += (p * (need - 1)) / last;
        stages[k][1 - winner] += (p * j) / last;
      }
    }
  }
  return { win: base.win, stages, scores, weights };
}

// Systematic resampling applies one index to every measurement of a
// simulated match. All outputs refer to the same set of complete paths.
export function reweightPaths(
  sets: number[][],
  weights: number[][],
  columns: number[][],
) {
  const count = sets[0].length;
  if (!count) return;
  const importance = sets[0].map((x, i) => {
    const y = sets[1][i];
    return weights[Number(y > x)][Math.min(x, y)];
  });
  const step = sum(importance) / count;
  if (!(step > 0 && Number.isFinite(step))) return;
  const indices: number[] = [];
  let i = 0,
    end = importance[0];
  for (let j = 0; j < count; j++) {
    while (i + 1 < count && (j + 0.5) * step > end) end += importance[++i];
    indices.push(i);
  }
  for (const values of columns) {
    const raw = values.slice();
    for (let j = 0; j < count; j++) values[j] = raw[indices[j]];
  }
}
