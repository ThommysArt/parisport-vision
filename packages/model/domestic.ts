import { windowStart, type Row } from "./fit.ts";

type Rating = {
  attack: number;
  weakness: number;
  last: number;
  entryGames: number;
};
type Dynamic = {
  teams: Map<string, Rating>;
  home: number;
  away: number;
  dependence: number;
};

const bound = (x: number, limit: number) =>
  Math.max(-limit, Math.min(limit, x));

// A second, chronological goal model. Each update uses both teams' ratings
// before this match. An identical performance earns more against a strong side.
export function trainDomestic(rows: Row[], cut: number): Dynamic | undefined {
  const games = rows
    .filter((r) => r[0] >= windowStart(cut) && r[0] < cut)
    .sort((a, b) => a[0] - b[0]);
  if (games.length < 380) return;
  const teams = new Map<string, Rating>();
  // Decayed league totals with 50 pseudo-matches of initial support.
  let home = 75,
    away = 60,
    pressure = 135,
    n = 50;
  // Estimate how teams joining this division tend to perform. A division
  // receiving both relegated and promoted teams needn't have a large penalty.
  let scored = 60,
    conceded = 60;
  function get(name: string, day: number) {
    const team = teams.get(name);
    if (team && day - team.last <= 365) return team;
    const entrant = day - games[0][0] > 365;
    const prior = entrant ? bound(Math.log(conceded / scored) / 2, 0.2) : 0;
    const fresh = {
      attack: -prior,
      weakness: prior,
      last: day,
      entryGames: entrant ? 10 : 0,
    };
    teams.set(name, fresh);
    return fresh;
  }

  // One Newton step on the Dixon-Coles log likelihood with shrinkage
  // towards a fixed development prior. Positive values add draws.
  const prior = 0.05;
  let gradient = 0,
    information = 2000;
  for (const [d, h, a, x, y, ph, pa, , , neutral, xh, xa] of games) {
    const t = get(h, d),
      o = get(a, d);
    const common = Math.sqrt(home * away);
    const u = ((neutral ? common : home) / n) * Math.exp(t.attack + o.weakness);
    const v = ((neutral ? common : away) / n) * Math.exp(o.attack + t.weakness);
    if (x <= 1 && y <= 1 && Math.max(u, v) * prior < 0.95) {
      // The four likelihood factors are 1 + c * dependence.
      const c = x ? (y ? 1 : -v) : y ? -u : u * v;
      const score = c / (1 + c * prior);
      gradient += score;
      information += score * score;
    }
    const scale = (home + away) / pressure;
    const measured = ph >= 0 && pa >= 0;
    const expected = xh !== undefined && xa !== undefined;
    const quality = (g: number, p: number, xg?: number) =>
      expected ? xg! : measured ? p * scale : g;
    const r = 0.03 * (0.4 * x + 0.6 * quality(x, ph, xh) - u);
    const s = 0.03 * (0.4 * y + 0.6 * quality(y, pa, xa) - v);
    function update(
      team: Rating,
      attack: number,
      weakness: number,
      gf: number,
      ga: number,
    ) {
      team.attack = bound(team.attack + attack, 0.9);
      team.weakness = bound(team.weakness + weakness, 0.9);
      team.last = d;
      if (team.entryGames > 0) {
        scored += gf;
        conceded += ga;
        team.entryGames--;
      }
    }
    update(t, r, s, x, y);
    update(o, s, r, y, x);
    home = 0.998 * home + x;
    away = 0.998 * away + y;
    n = 0.998 * n + 1;
    pressure = 0.998 * pressure + (measured ? ph + pa : x + y);
  }
  return {
    teams,
    home: home / n,
    away: away / n,
    dependence: bound(prior + gradient / information, 0.12),
  };
}

// Predict overall pace and the relative strengths separately. Fitting the
// same weights to both overstated variation in totals and muted differences.
export function domesticRates(
  model: Dynamic | undefined,
  names: string[],
  neutral: boolean,
  blend: number[],
  day: number,
) {
  if (!model) return;
  const h = model.teams.get(names[0]),
    a = model.teams.get(names[1]);
  if (!h || !a || day - Math.min(h.last, a.last) > 365) return;
  const common = Math.sqrt(model.home * model.away);
  const x = Math.log(neutral ? common : model.home) + h.attack + a.weakness;
  const y = Math.log(neutral ? common : model.away) + a.attack + h.weakness;
  const [u, v] = blend.map(Math.log);
  const mean = 0.065 + (0.3 * (u + v)) / 2 + (0.45 * (x + y)) / 2;
  const gap = (0.54 * (u - v)) / 2 + (0.58 * (x - y)) / 2;
  return {
    rates: [Math.exp(mean + gap), Math.exp(mean - gap)],
    dependence: model.dependence,
  };
}
