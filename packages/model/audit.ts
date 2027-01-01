import { coverageReport } from "./coverage.ts";
import {
  eventCoverage,
  eventReport,
  goalEvents,
  playerEvents,
  type EventTest,
} from "./events.ts";
import { scorer } from "./index.ts";
import { matchResult } from "./priceModel.ts";
import { confidenceReport } from "./confidence.ts";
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
  price?: number[];
  headline?: number[];
  outcome?: number;
  events?: EventTest[];
  leaders?: { team: string; name?: string }[];
  match?: string;
  updates?: { at: number; stage: string; result: number[]; decision: string }[];
  decision?: string;
  warnings?: string[];
};

// Save each automatic forecast once. Exclude manual scenarios and rescheduled games.
export function track(
  old: RecordEntry[],
  context: Context,
  leagues: Record<string, League>,
  players: Record<string, Player[]>,
  now: number,
  checked: Record<string, number> = {},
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
      // Score only a confirmed appearance on the exact fixture. A missing
      // sheet or an unused substitute never counts as zero. Sheets may
      // arrive on a later refresh than the score itself.
      const events = item.events;
      const actuals = goalEvents(undefined, score).map((e) => e.actual);
      for (const { team, name } of item.leaders ?? []) {
        const sheet = context.updates?.[team]?.find(
          (r) => r.at === item.kickoff,
        );
        const rows = sheet?.players.filter((p) => p[0] === name);
        const row = rows?.length === 1 && rows[0][8] ? rows[0] : undefined;
        actuals.push(row?.[3], row?.[4], row?.[5], row?.[7]);
      }
      const revised = events?.some(
        (e, i) => actuals[i] != null && e.actual !== actuals[i],
      );
      if (item.outcome !== outcome || revised) {
        changed = true;
        next.set(item.id, {
          ...item,
          outcome,
          events: revised
            ? events?.map((e, i) => ({ ...e, actual: actuals[i] ?? e.actual }))
            : events,
        });
        continue;
      }
    }
    next.set(item.id, item);
  }
  for (const g of games.values()) {
    const league = leagues[g.league],
      kick = Date.parse(g.at);
    if (
      g.score ||
      kick <= now ||
      kick > now + 3 * DAY ||
      !league?.teams[g.home] ||
      !league.teams[g.away] ||
      league.last >= g.at.slice(0, 10)
    )
      continue;
    const existing = next.get(g.id);
    const stage = g.lineups
      ? "Lineups"
      : kick - now <= DAY
        ? "24 hours"
        : "72 hours";
    if (
      existing &&
      (!existing.updates || existing.updates.some((u) => u.stage === stage))
    )
      continue;
    const { base, m, decision, warnings, surprises, sides } = adjusted(
      league,
      g,
      context,
      players,
      [],
      now,
    );
    const { result, price } = matchResult(
      g,
      m.result,
      checked[g.at.slice(0, 10)],
      now,
      false,
      surprises,
    );
    const update = { at: now, stage, result, decision };
    if (existing) {
      next.set(g.id, { ...existing, updates: [...existing.updates!, update] });
      changed = true;
      continue;
    }
    next.set(g.id, {
      match: g.home + " v " + g.away,
      updates: [update],
      id: g.id,
      kickoff: g.at,
      recorded: now,
      base: base.result,
      context: m.result,
      headline: result,
      leaders: sides.map((s) => ({
        team: s.team,
        name: s.candidates[0]?.name,
      })),
      events: [
        ...goalEvents(m),
        ...sides.flatMap((s, i) => {
          const player = s.candidates[0];
          const rate = i ? m.away : m.home;
          const props = playerEvents(
            s.profile?.roster.find((x) => x.name === player?.name),
            rate,
          );
          if (player)
            props[0] = {
              key: "player goals",
              line: 0.5,
              p: scorer(player, rate),
              mean: rate * player.share,
            };
          return props;
        }),
      ],
      price,
      decision,
      warnings: warnings.map((w) => w.title),
    });
    changed = true;
  }
  return changed ? [...next.values()] : old;
}

export function report(items: RecordEntry[]) {
  const scored = items.filter((x) => x.outcome !== undefined);
  function score(
    key: "base" | "context" | "price" | "headline",
    sample = scored,
  ) {
    let hits = 0,
      loss = 0;
    for (const item of sample) {
      const p = item[key] ?? item.context;
      hits += Number(p.indexOf(Math.max(...p)) === item.outcome);
      loss -= Math.log(Math.max(1e-12, p[item.outcome!]));
    }
    return {
      accuracy: hits / (sample.length || 1),
      loss: loss / (sample.length || 1),
    };
  }
  // Freeze both estimates at the first observation. Later price refreshes
  // cannot replace an unpriced entry or change the comparison sample.
  const paired = scored.filter((x) => x.price);
  const forecasts = scored.map((r) => ({
    probabilities: r.headline ?? r.context,
    outcome: r.outcome!,
  }));
  return {
    selection: coverageReport(forecasts),
    selection85: coverageReport(forecasts, eventCoverage),
    eventRows: eventRows(scored),
    paired: {
      n: paired.length,
      team: score("context", paired),
      price: score("price", paired),
    },
    n: scored.length,
    pending: items.length - scored.length,
    confidence: confidenceReport(forecasts),
    headline: score("headline"),
    base: score("base"),
    context: score("context"),
  };
}

// Compare withheld and retained forecasts, including decisions users never add to a slip.
export function reviewReport(items: RecordEntry[]) {
  const resolved = items.filter((x) => x.decision && x.outcome !== undefined);
  const hits = (prob: number[], outcome: number) =>
    Number(prob.indexOf(Math.max(...prob)) === outcome);
  const flagged = (entry: RecordEntry) =>
    ["Abstain", "Wait", "Reconsider"].includes(entry.decision!);
  const alerts = resolved.filter(flagged);
  const kept = resolved.filter((x) => !flagged(x));
  const misses = (rows: RecordEntry[]) =>
    rows.reduce((a, x) => a + 1 - hits(x.headline ?? x.context, x.outcome!), 0);
  const missed = misses(resolved);
  const caught = misses(alerts);
  const stages = ["72 hours", "24 hours", "Lineups"].flatMap((stage) => {
    let n = 0,
      correct = 0,
      first = 0,
      loss = 0;
    for (const x of resolved) {
      const u = x.updates?.find((v) => v.stage === stage);
      if (!u || u.at >= Date.parse(x.kickoff)) continue;
      n++;
      correct += hits(u.result, x.outcome!);
      first += hits(x.headline ?? x.context, x.outcome!);
      loss -= Math.log(Math.max(1e-12, u.result[x.outcome!]));
    }
    return n
      ? [
          {
            stage,
            n,
            accuracy: correct / n,
            initial: first / n,
            loss: loss / n,
          },
        ]
      : [];
  });
  return {
    n: resolved.length,
    alerts: alerts.length,
    missed,
    caught,
    kept: kept.length,
    keptAccuracy: kept.length ? 1 - misses(kept) / kept.length : undefined,
    stages,
  };
}

// Older saved forecasts do not have event snapshots. Never reconstruct
// them with ratings or player information collected after kickoff.
function eventRows(scored: RecordEntry[]) {
  const groups = new Map<string, EventTest[]>();
  for (const item of scored) {
    if (!Array.isArray(item.events)) continue;
    for (const event of item.events) {
      if (!event?.key) continue;
      if (!groups.has(event.key)) groups.set(event.key, []);
      groups.get(event.key)!.push(event);
    }
  }
  return [...groups].map(([key, events]) => {
    const { verified, required, settled, tests, mae, binary } =
      eventReport(events);
    return {
      key,
      tests,
      verifiedCount: Math.min(required, settled),
      binary,
      correct: verified?.hits,
      accuracy: verified?.accuracy,
      mae,
    };
  });
}
