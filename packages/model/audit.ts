import { adjusted } from "./context.ts";
import { DAY } from "./fit.ts";
import type { Context } from "./feeds.ts";
import type { League, Player } from "./index.ts";

export type RecordEntry = {
  id: string;
  kickoff: string;
  recorded: number;
  base: number[];
  context: number[];
  outcome?: number;
};

// Save each automatic forecast once. Exclude manual scenarios and rescheduled games.
export function track(
  old: RecordEntry[],
  context: Context,
  leagues: Record<string, League>,
  players: Record<string, Player[]>,
  now: number,
) {
  const games = new Map(context.games.map((g) => [g.id, g]));
  const next = new Map<string, RecordEntry>();
  let changed = false;
  for (const item of old) {
    const game = games.get(item.id);
    if (
      now - item.recorded > 90 * DAY ||
      (game && game.at !== item.kickoff) ||
      (item.outcome === undefined &&
        now - Date.parse(item.kickoff) > 14 * DAY &&
        !game?.score)
    ) {
      changed = true;
      continue;
    }
    const score = game?.score;
    if (score && now >= Date.parse(item.kickoff)) {
      const outcome = score[0] > score[1] ? 0 : score[0] === score[1] ? 1 : 2;
      if (item.outcome !== outcome) {
        changed = true;
        next.set(item.id, { ...item, outcome });
        continue;
      }
    }
    next.set(item.id, item);
  }
  for (const g of games.values()) {
    const league = leagues[g.league],
      kick = Date.parse(g.at);
    if (
      next.has(g.id) ||
      g.score ||
      kick <= now ||
      kick > now + 3 * DAY ||
      !league?.teams[g.home] ||
      !league.teams[g.away] ||
      league.last >= g.at.slice(0, 10)
    )
      continue;
    const { base, m } = adjusted(league, g, context, players, [], now);
    next.set(g.id, {
      id: g.id,
      kickoff: g.at,
      recorded: now,
      base: base.result,
      context: m.result,
    });
    changed = true;
  }
  return changed ? [...next.values()] : old;
}

export function report(items: RecordEntry[]) {
  const scored = items.filter((x) => x.outcome !== undefined);
  function score(key: "base" | "context") {
    let hits = 0,
      loss = 0;
    for (const item of scored) {
      const p = item[key];
      hits += Number(p.indexOf(Math.max(...p)) === item.outcome);
      loss -= Math.log(Math.max(1e-12, p[item.outcome!]));
    }
    return {
      accuracy: hits / (scored.length || 1),
      loss: loss / (scored.length || 1),
    };
  }
  return {
    n: scored.length,
    pending: items.length - scored.length,
    base: score("base"),
    context: score("context"),
  };
}
