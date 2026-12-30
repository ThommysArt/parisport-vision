export type League = {
  name: string;
  last: string;
  firstHalf?: number;
  count: number;
  base: number[];
  teams: Record<string, number[]>;
};
export type Fixture = {
  venueId?: string;
  weather?: { temp: number; rain: number; wind: number; at: number };
  lineups?: string[][];
  tournament?: string;
  neutral?: boolean;
  home: string;
  away: string;
  league: string;
  at: string;
};
export type Player = {
  bench?: boolean;
  name: string;
  apps: number;
  goals: number;
  share: number;
};

export function forecast(league: League, home: string, away: string) {
  const h = league.teams[home],
    a = league.teams[away];
  if (!h || !a || home === away)
    throw Error("Select two distinct teams in the same league");
  return markets(
    Math.exp(league.base[0] + h[0] + a[1]),
    Math.exp(league.base[1] + a[0] + h[1]),
  );
}

// Conditional on final counts, every ordering is equiprobable under independent
// constant scoring rates. Reflect paths at the first two-goal lead.
function hitTwo(x: number, y: number) {
  if (x - y >= 2) return 1;
  if (x < 2) return 0;
  return (x * (x - 1)) / ((y + 1) * (y + 2));
}
export function poisson(rate: number) {
  if (!Number.isFinite(rate) || rate <= 0 || rate > 20)
    throw RangeError("Invalid goal rate");
  const p = [Math.exp(-rate)];
  for (let i = 1; i <= Math.ceil(rate + 12 * Math.sqrt(rate) + 12); i++)
    p.push((p[i - 1] * rate) / i);
  return p;
}
export function markets(
  home: number,
  away: number,
  dependence = 0,
  weight?: (x: number, y: number) => number,
  drawBoostThreshold = 0, // Boost draws when |home-away| < threshold
  drawBoostStrength = 0, // How much to boost (0-1)
) {
  const result = [0, 0, 0],
    lead = [0, 0],
    early = [0, 0];
  const goals = [0, 0, 0, 0, 0],
    margin = [0, 0, 0, 0, 0, 0];
  let both = 0,
    weightedHome = 0,
    weightedAway = 0;
  const scores: { x: number; y: number; p: number }[] = [];
  const h = poisson(home),
    a = poisson(away);
  // Dixon-Coles transfers the same mass into each diagonal cell and out
  // of each off-diagonal cell, preserving both goal marginals. Bound it
  // for extreme or manually adjusted rates so no score can turn negative.
  if (!Number.isFinite(dependence)) throw RangeError("Invalid dependence");
  const shift = Math.max(
    -0.95 * Math.min(h[0] * a[0], h[1] * a[1]),
    Math.min(
      0.95 * Math.min(h[0] * a[1], h[1] * a[0]),
      h[1] * a[1] * dependence,
    ),
  );
  h.forEach((hx, x) =>
    a.forEach((ay, y) => {
      let p = hx * ay + (x < 2 && y < 2 ? (x === y ? shift : -shift) : 0);
      if (weight) {
        p *= weight(x, y);
        weightedHome += p * x;
        weightedAway += p * y;
      }
      result[x > y ? 0 : x === y ? 1 : 2] += p;
      if (x && y) both += p;
      for (let i = 0; i < margin.length; i++) {
        if (i < goals.length && x + y > i + 0.5) goals[i] += p;
        if (x - y + i - 2.5 > 0) margin[i] += p;
      }
      lead[0] += p * hitTwo(x, y);
      lead[1] += p * hitTwo(y, x);
      early[0] += p * (x > y ? 1 : hitTwo(x, y));
      early[1] += p * (y > x ? 1 : hitTwo(y, x));
      // Only the five modes are displayed. Maintain a stable short list
      // instead of allocating and sorting the entire score grid per expert.
      if (scores.length < 5 || p > scores[4].p) {
        let i = scores.length;
        while (i > 0 && p > scores[i - 1].p) i--;
        scores.splice(i, 0, { x, y, p });
        if (scores.length > 5) scores.pop();
      }
    }),
  );
  // Draw boost: when the scoring gap is small, increase draw probability
  // by taking mass from the more likely win outcome.
  if (drawBoostThreshold > 0 && drawBoostStrength > 0) {
    const gap = Math.abs(home - away);
    if (gap < drawBoostThreshold) {
      const closeness = 1 - gap / drawBoostThreshold;
      const boost = closeness * drawBoostStrength;
      const [h, d, a] = result;
      const maxWin = Math.max(h, a);
      const takeFromHome = h >= a;
      const take = boost * maxWin * 0.5;
      const newDraw = d + take;
      const newMaxWin = maxWin - take;
      const newMinWin = Math.min(h, a);
      const total = newMaxWin + newDraw + newMinWin;
      if (takeFromHome) {
        result[0] = newMaxWin / total;
        result[1] = newDraw / total;
        result[2] = newMinWin / total;
      } else {
        result[0] = newMinWin / total;
        result[1] = newDraw / total;
        result[2] = newMaxWin / total;
      }
    }
  }

  return {
    home: weight ? weightedHome : home,
    away: weight ? weightedAway : away,
    result,
    lead,
    early,
    goals,
    margin,
    both,
    scores,
  };
}
export function scorer(player: Player, rate: number) {
  return 1 - Math.exp(-rate * player.share);
}
