import timing from "./timing.json" with { type: "json" };
import { recentProfile } from "./recent.ts";
import {
  forecast,
  markets,
  type League,
  type Fixture,
  type Player,
} from "./index.ts";
import type { Context, Play } from "./feeds.ts";
import { review, type Pack, type Profile } from "./review.ts";
import { DAY } from "./fit.ts";

export type Absence = {
  team: string;
  name: string;
  reason: string;
  defender: boolean;
  available?: boolean;
};
export type Signal = {
  label: string;
  detail: string;
  attack: number;
  defence: number;
};
const clamp = (x: number, limit: number) =>
  Math.max(-limit, Math.min(limit, x));
const normalize = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
export const sameName = (a: string, b: string) =>
  normalize(a) === normalize(b) ||
  normalize(a).endsWith(" " + normalize(b)) ||
  normalize(b).endsWith(" " + normalize(a));

export function scoringPool(profile: Profile): Player[] {
  return profile.roster
    .filter((p) => p.games > 0)
    .map((p) => {
      const fallback =
        p.position === "G"
          ? 0.001
          : /^(D|CB|LB|RB|CD)/.test(p.position)
            ? 0.035
            : 0.1;
      const prior = p.career?.[3]
        ? Math.min(0.7, (90 * p.career[1]) / Math.max(900, p.career[3]))
        : fallback;
      return {
        name: p.name,
        apps: p.games,
        goals: p.goals,
        share: Math.min(0.65, (p.goals + prior * 8) / (p.games + 8) / 1.4),
      };
    })
    .sort((a, b) => b.share - a.share);
}
export function playerPool(pack: Pack, fallback: Record<string, Player[]>) {
  const players = { ...fallback };
  for (const [team, profile] of Object.entries(pack.teams)) {
    const pool = scoringPool(profile);
    if (pool.length) players[team] = pool;
  }
  return players;
}

export function adjusted(
  model: League,
  match: Fixture,
  context: Context,
  players: Record<string, Player[]>,
  changes: Absence[] = [],
  now = Date.now(),
  treeModel?: import("./tree.ts").Forest,
) {
  const { home, away, at } = match;
  const raw = forecast(model, home, away);
  const shift = (model.base[0] - model.base[1]) / 2;
  const base = match.neutral
    ? markets(raw.home * Math.exp(-shift), raw.away * Math.exp(shift))
    : raw;
  const kick = at ? Date.parse(at) : now;
  const cutoff = Math.min(kick, now);
  const sides = [home, away].map((team) => {
    const signals: Signal[] = [];
    const recent = context.games
      .filter(
        (e) =>
          e.score &&
          [e.home, e.away].includes(team) &&
          Date.parse(e.at) < cutoff &&
          kick - Date.parse(e.at) < 21 * DAY,
      )
      .sort((a, b) => b.at.localeCompare(a.at));
    const scorers: Record<string, number> = {};
    for (const g of recent) {
      const i = Number(g.away === team);
      const diff = g.score![i] - g.score![1 - i];
      if (g.league !== match.league || g.at.slice(0, 10) > model.last) {
        const pressure = g.pressure.every((n) => n >= 0)
          ? g.pressure[i] - g.pressure[1 - i]
          : 0;
        const move =
          clamp(diff * 0.03 + pressure * 0.012, 0.085) *
          2 ** (-(kick - Date.parse(g.at)) / (7 * DAY));
        signals.push({
          label: g.league === match.league ? "Recent result" : g.league,
          detail:
            team +
            " " +
            g.score![i] +
            "–" +
            g.score![1 - i] +
            " " +
            (i ? g.home : g.away),
          attack: move,
          defence: -move * 0.5,
        });
      }
      for (const [side, name] of g.goals)
        if (side === i && name) scorers[name] = (scorers[name] || 0) + 1;
    }
    const overrides = changes.filter((c) => c.team === team);
    const unavailable: string[] = [];
    const age = (kick - Date.parse(context.newsDate)) / DAY;
    const sheet = match.lineups?.[Number(team === away)];
    const squad = (context.squads[team] || []).filter((p, i, all) => {
      if (all.findIndex((x) => x.name === p.name) !== i) return false;
      const days = p.date ? (kick - Date.parse(p.date)) / DAY : age;
      return (
        days >= 0 &&
        (p.end ? days < 21 && kick < Date.parse(p.end) + DAY : days < 8)
      );
    });
    for (const p of squad) {
      if (
        !p.risk ||
        sheet?.some((n) => sameName(n, p.name)) ||
        overrides.some((c) => sameName(c.name, p.name))
      )
        continue;
      if (p.risk === 1) unavailable.push(p.name);
      const move =
        Math.max(
          p.impact,
          (players[team]?.find((v) => sameName(v.name, p.name))?.share || 0) *
            0.55,
        ) * p.risk;
      signals.push({
        label: p.name,
        detail: p.news || "Availability uncertain",
        attack: p.attack ? -move : 0,
        defence: p.attack ? 0 : move,
      });
    }
    const last = recent.find((g) => g.league === match.league);
    if (
      last &&
      kick - Date.parse(last.at) < 10 * DAY &&
      !context.games.some(
        (g) =>
          g.league === match.league &&
          [g.home, g.away].includes(team) &&
          g.at > last.at &&
          Date.parse(g.at) < kick,
      )
    ) {
      for (const [i, name] of last.reds) {
        if (
          i !== Number(last.away === team) ||
          sheet?.some((n) => sameName(n, name)) ||
          overrides.some((c) => sameName(c.name, name)) ||
          squad.some((p) => sameName(p.name, name))
        )
          continue;
        signals.push({
          label: name,
          detail: "Red card · suspension unconfirmed",
          attack: -0.02,
          defence: 0.02,
        });
      }
    }
    for (const c of overrides) {
      if (!c.available) unavailable.push(c.name);
      const importance =
        players[team]?.find((p) => sameName(p.name, c.name))?.share ?? 0.14;
      signals.push({
        label: c.name,
        detail: "Manual · " + c.reason,
        attack:
          c.available || c.defender ? 0 : -Math.min(0.2, importance * 0.55),
        defence: c.available || !c.defender ? 0 : 0.08,
      });
    }
    const isOut = (n: string) => unavailable.some((x) => sameName(x, n));
    const rising = Object.entries(scorers)
      .filter(
        ([n, count]) =>
          (count >= 2 ||
            players[team]?.some((p) => sameName(p.name, n) && p.apps <= 25)) &&
          !isOut(n) &&
          (!sheet || sheet.some((v) => sameName(v, n))),
      )
      .sort((a, b) => b[1] - a[1]);
    for (const [name, count] of rising.slice(0, 2))
      signals.push({
        label: name,
        detail:
          count === 1
            ? "Emerging scorer · 1 recent goal"
            : count + " recent goals",
        attack: Math.min(count * 0.009, 0.04),
        defence: 0,
      });
    const star = squad
      .filter(
        (p) =>
          p.attack &&
          p.form > 2 &&
          (!sheet || sheet.some((v) => sameName(v, p.name))) &&
          !isOut(p.name) &&
          !rising.some(([n]) => sameName(p.name, n)),
      )
      .sort((a, b) => b.form - a.form)[0];
    if (star)
      signals.push({
        label: star.name,
        detail: "Rising FPL form",
        attack: star.form * 0.004,
        defence: 0,
      });
    const pack = context.scouting;
    const bundled =
      pack &&
      Date.parse(pack.asOf) <= cutoff &&
      kick - Date.parse(pack.asOf) < 35 * DAY
        ? pack.teams[team]
        : undefined;
    const prior =
      bundled &&
      Date.parse(bundled.last) < cutoff &&
      kick - Date.parse(bundled.last) < 65 * DAY
        ? bundled
        : undefined;
    const local = recentProfile(context.updates?.[team] ?? [], prior, cutoff);
    const profile = local && (!prior || local.matches >= 3) ? local : prior;
    const roster = profile?.roster ?? [];
    if (sheet && roster.length) {
      const regular = roster.filter(
        (p) =>
          p.chance > 0.65 &&
          !sheet.some((n) => sameName(n, p.name)) &&
          !isOut(p.name) &&
          !overrides.some((c) => sameName(c.name, p.name)),
      );
      for (const p of regular) {
        const defence = /^(G|CD|LB|RB|D|LWB|RWB)/.test(p.position);
        const reserve = roster.find(
          (x) =>
            x.chance < 0.65 &&
            sheet.includes(x.name) &&
            x.position === p.position,
        );
        const production = (v: typeof p) =>
          (v.goals + 0.6 * v.assists + 1) / (v.games + 8);
        const penalty = defence
          ? 0.025 * p.chance
          : clamp(
              (production(p) - (reserve ? production(reserve) : 0.1)) * 0.24,
              0.09,
            );
        signals.push({
          label: p.name,
          detail:
            "Regular starter outside the XI" +
            (reserve ? " · " + reserve.name + " starts" : ""),
          attack: defence ? 0 : -penalty,
          defence: defence ? penalty : 0,
        });
      }
    }
    // Build the market from the entire observed roster, including substitutes.
    const pool = profile?.roster.length
      ? scoringPool(profile)
      : [...(players[team] ?? [])];
    // A short run of starting XIs should never hide observed substitutes.
    for (const source of [local, prior]) {
      if (!source || source === profile) continue;
      for (const player of scoringPool(source))
        if (!pool.some((p) => normalize(p.name) === normalize(player.name)))
          pool.push(player);
    }
    const candidates = pool
      .filter((p) => !isOut(p.name))
      .map((p) => ({
        ...p,
        bench: !!sheet && !sheet.some((n) => sameName(n, p.name)),
        share: p.share * (1 + Math.min(0.22, (scorers[p.name] || 0) * 0.05)),
      }))
      .sort((a, b) => Number(a.bench) - Number(b.bench) || b.share - a.share);
    return {
      team,
      profile,
      signals,
      absenceCount: new Set(unavailable.map(normalize)).size,
      out: [
        ...new Set([
          ...unavailable,
          ...roster.filter((p) => isOut(p.name)).map((p) => p.name),
        ]),
      ],
      candidates,
      recent,
      attack: clamp(
        signals.reduce((a, b) => a + b.attack, 0),
        0.35,
      ),
      defence: clamp(
        signals.reduce((a, b) => a + b.defence, 0),
        0.25,
      ),
    };
  });
  return {
    sides,
    base,
    ...review(model, match, context, sides, base, now, treeModel),
  };
}

const firstShare = timing.intervals.slice(0, 9).reduce((a, b) => a + b, 0);
// Expected attack intensity per five minutes. Strong shrinkage for short event histories.
export function projection(
  match: Fixture,
  context: Context,
  rates: number[],
  first = 0.45,
) {
  const teams = [match.home, match.away];
  return teams.map((team, i) => {
    const own = context.profiles[team],
      opp = context.profiles[teams[1 - i]];
    const weights = Array.from({ length: 18 }, (_, j) => {
      // Retain the league half split while learning within-half timing,
      // including stoppage time in the final bin of each half.
      const prior =
        18 *
        timing.intervals[j] *
        (j < 9 ? first / firstShare : (1 - first) / (1 - firstShare));
      const age = match.at
        ? Math.max(
            0,
            (Date.parse(match.at) - Date.parse(context.profileDate)) / DAY,
          )
        : 0;
      const decay = 2 ** (-Math.max(0, age - 14) / 21);
      return (
        64 * prior + decay * ((own?.attack[j] || 0) + (opp?.against[j] || 0))
      );
    });
    const total = weights.reduce((a, b) => a + b);
    return weights.map((w) => (rates[i] * w) / total);
  });
}
export function momentum(plays: Play[]) {
  const series = Array<number>(90).fill(0);
  for (const p of plays)
    for (let lag = 0; lag < 5 && p.minute + lag <= 90; lag++)
      series[p.minute - 1 + lag] +=
        (p.side ? -1 : 1) * p.weight * (1 - lag / 5);
  return series;
}
