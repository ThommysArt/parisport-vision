import { trainSurprises } from "./surprises.ts";
import { trainDrawModel, drawRates } from "./drawModel.ts";
import { historyRates, trainHistory } from "./historicalStrength.ts";
import { windowStart, type Row } from "./fit.ts";

type Rating = {
  attack: number;
  weakness: number;
  last: number;
  entryGames: number;
  signals: number[];
  observations: number;
};
type Dynamic = {
  teams: Map<string, Rating>;
  home: number;
  away: number;
  dependence: number;
  surprises: ReturnType<typeof trainSurprises>;
  draws: ReturnType<typeof trainDrawModel>;
  history: ReturnType<typeof trainHistory>;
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
  // Opponent-adjusted pressure at two speeds, long-run conversion above
  // pressure, and two win/draw/loss ratings. Track the league home advantage
  // of each measurement separately. Residuals are relative to the opposition.
  const venue = [0.3, 0.3, 0, 0.13, 0.13];
  const gains = [0.115, 0.018, 0.008, 0.008, 0.115];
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
      signals: entrant ? [-0.38, -0.38, -0.07, -0.2, -0.2] : [0, 0, 0, 0, 0],
      observations: 0,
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
    const expected = xh != null && xa != null;
    const quality = (g: number, p: number, xg?: number | null) =>
      expected ? xg! : measured ? p * scale : g;
    const r = 0.03 * (0.4 * x + 0.6 * quality(x, ph, xh) - u);
    const s = 0.03 * (0.4 * y + 0.6 * quality(y, pa, xa) - v);
    const margin = x - y;
    const chances = measured ? ph - pa : expected ? xh - xa : margin;
    const result = Math.sign(margin);
    const readings = [chances, chances, margin - chances, result, result];
    for (let i = 0; i < gains.length; i++) {
      const forecast = t.signals[i] - o.signals[i] + (neutral ? 0 : venue[i]);
      const change = gains[i] * (readings[i] - forecast);
      t.signals[i] += change;
      o.signals[i] -= change;
      if (!neutral) venue[i] += 0.002 * (readings[i] - venue[i]);
    }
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
      if (measured || expected) team.observations++;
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
    surprises: trainSurprises(games),
    draws: trainDrawModel(games),
    history: trainHistory(games),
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
  primary: number[] = blend,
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
  const scoringGap = (0.54 * (u - v)) / 2 + (0.58 * (x - y)) / 2;
  // A separately fitted 1X2 model learns the strength difference directly.
  // Leave the closer calls mostly to the scoring model and cap the direct
  // estimate on malformed or extreme inputs. Preserve the same log pace.
  const [fast, slow, conversion, record, form] = h.signals.map(
    (value, i) => value - a.signals[i],
  );
  const balance = bound(
    (neutral ? 0 : 0.065) +
      (0.43 * Math.log(primary[0] / primary[1])) / 2 +
      0.12 * fast +
      0.09 * slow +
      0.055 * conversion +
      0.2 * record +
      0.03 * form,
    1.5,
  );
  const support = Math.min(1, h.observations / 5, a.observations / 5);
  const separation = (Math.abs(scoringGap) + Math.abs(balance)) / 2;
  const weight = support * Math.max(0.25, Math.min(1, separation / 0.2));
  const priorGap = scoringGap + weight * (balance - scoringGap);
  const historical = historyRates(
    model.history,
    names,
    day,
    neutral,
    priorGap,
    mean,
  );
  const gap = historical?.gap ?? priorGap;
  const tempo = historical?.mean ?? mean;
  if (!neutral) {
    const corrected = drawRates(
      model.draws,
      names,
      day,
      gap,
      tempo,
      model.dependence,
    );
    if (corrected) return corrected;
  }
  return {
    rates: [Math.exp(tempo + gap), Math.exp(tempo - gap)],
    dependence: model.dependence,
  };
}
