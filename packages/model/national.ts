import { markets, type Fixture } from "./index.ts";
import { windowStart, type Row } from "./fit.ts";

type National = { strength: Map<string, number>; venue: number };

// Solve the network of match margins in one fit. Every game is a weighted
// constraint on the difference between the two teams, plus the same learned
// home advantage on non-neutral dates. Repeated matches against weak teams
// are consequently worth less than the same results against stronger teams.
export function trainNational(rows: Row[], cut: number): National | undefined {
  const start = windowStart(cut);
  const games = rows.filter(([day]) => day >= start && day < cut);
  if (!games.length) return;
  const ids = new Map<string, number>();
  function id(team: string) {
    if (!ids.has(team)) ids.set(team, ids.size);
    return ids.get(team)!;
  }
  const h: number[] = [],
    a: number[] = [],
    goals: number[] = [];
  for (const [, home, away, x, y] of games) {
    h.push(id(home));
    a.push(id(away));
    // Keep a one-goal win distinct from a two-goal win, temper blowouts.
    goals.push(2 * Math.asinh((x - y) / 2));
  }
  function solve(halfLife: number) {
    const weights = games.map(([day]) => 2 ** ((day - cut) / halfLife));
    const rating = new Float64Array(ids.size);
    const gradient = new Float64Array(ids.size);
    const mass = new Float64Array(ids.size);
    let venueMass = 0;
    for (let i = 0; i < games.length; i++) {
      mass[h[i]] += weights[i];
      mass[a[i]] += weights[i];
      if (!games[i][9]) venueMass += weights[i];
    }
    // Damped Jacobi steps on the ridge-regularized normal equations.
    let venue = 0;
    const penalty = 0.05;
    for (let step = 0; step < 50; step++) {
      gradient.fill(0);
      let homeError = 0;
      for (let i = 0; i < games.length; i++) {
        const neutral = games[i][9];
        const estimate = rating[h[i]] - rating[a[i]] + (neutral ? 0 : venue);
        const error = weights[i] * (goals[i] - estimate);
        gradient[h[i]] += error;
        gradient[a[i]] -= error;
        if (!neutral) homeError += error;
      }
      for (let i = 0; i < rating.length; i++)
        rating[i] +=
          (0.6 * (gradient[i] - penalty * rating[i])) / (mass[i] + penalty);
      venue += (0.6 * homeError) / (venueMass + 1);
    }
    return { rating, venue };
  }
  // One year responds to changes in form, four years retain evidence from
  // infrequent meetings between different qualification regions.
  const recent = solve(365),
    cycle = solve(1460);
  const strength = new Map<string, number>();
  for (const [team, key] of ids)
    strength.set(team, (recent.rating[key] + cycle.rating[key]) / 2);
  return { strength, venue: (recent.venue + cycle.venue) / 2 };
}

type Match = Pick<Fixture, "home" | "away" | "neutral" | "tournament">;
export function nationalMargin(match: Match, model?: National) {
  if (!model) return;
  const h = model.strength.get(match.home),
    a = model.strength.get(match.away);
  if (h === undefined || a === undefined) return;
  return h - a + (match.neutral ? 0 : model.venue);
}

// Production labels and the historical results archive use different
// names. Leave tournament finals, Nations Leagues and unknown events alone.
export function nationalFormat(tournament?: string) {
  if (tournament === "Friendly" || tournament === "International friendly")
    return "friendly";
  if (
    tournament?.endsWith(" qualification") ||
    tournament === "European qualifying" ||
    tournament?.startsWith("World Cup qualifying · ")
  )
    return "qualifier";
  return "other";
}

export function nationalForecast(
  home: number,
  away: number,
  adjustments: number[],
  match?: Match,
  model?: National,
) {
  const basePace = 0.16 + (0.46 * Math.log(home * away)) / 2;
  const difference = Math.log(home / away) / 2;
  const margin = match && nationalMargin(match, model);
  const baseGap =
    margin === undefined ? 1.03 * difference : 0.5 * difference + 0.25 * margin;
  const format =
    margin === undefined ? "other" : nationalFormat(match?.tournament);
  const pace =
    basePace -
    (format === "friendly" ? 0.05 : format === "qualifier" ? 0.04 : 0);
  const gap = format === "qualifier" ? baseGap * 1.08 : baseGap;
  return markets(
    Math.min(20, Math.exp(pace + gap + adjustments[0])),
    Math.min(20, Math.exp(pace - gap + adjustments[1])),
    0.12,
  );
}
