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
function poisson(rate: number) {
  if (!Number.isFinite(rate) || rate <= 0 || rate > 20)
    throw RangeError("Invalid goal rate");
  const p = [Math.exp(-rate)];
  for (let i = 1; i <= Math.ceil(rate + 12 * Math.sqrt(rate) + 12); i++)
    p.push((p[i - 1] * rate) / i);
  return p;
}
export function markets(home: number, away: number) {
  const result = [0, 0, 0],
    lead = [0, 0],
    early = [0, 0];
  const goals = [0, 0, 0, 0, 0],
    margin = [0, 0, 0, 0, 0, 0];
  let both = 0;
  const scores: { x: number; y: number; p: number }[] = [];
  const h = poisson(home),
    a = poisson(away);
  h.forEach((hx, x) =>
    a.forEach((ay, y) => {
      const p = hx * ay;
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
      scores.push({ x, y, p });
    }),
  );
  return {
    home,
    away,
    result,
    lead,
    early,
    goals,
    margin,
    both,
    scores: scores.sort((a, b) => b.p - a.p).slice(0, 5),
  };
}
export function scorer(player: Player, rate: number) {
  return 1 - Math.exp(-rate * player.share);
}
