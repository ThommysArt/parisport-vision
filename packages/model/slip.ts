import type { Context, EventGame } from "./feeds.ts";
import { adjusted, type Absence } from "./context.ts";
import { scorer, type League, type Player, type markets } from "./index.ts";
import { DAY } from "./fit.ts";

import type { Quote } from "./quotes.ts";
export { quotes, type Quote } from "./quotes.ts";

export type Criteria = {
  min: number;
  max: number;
  count: number;
  from?: string;
  through?: string;
  major?: boolean;
  pinned?: Record<string, string>;
};
export function criteria(
  low: string,
  high: string,
  count: number,
): Criteria | undefined {
  const decimal = (s: string) =>
    /^\d+([.,]\d{1,2})?$/.test(s.trim()) ? Number(s.replace(",", ".")) : NaN;
  const min = decimal(low),
    max = decimal(high);
  if (
    min > 1 &&
    min <= max &&
    max <= 1000 &&
    Number.isSafeInteger(count) &&
    count >= 1
  )
    return { min, max, count };
}

export function selection(
  g: EventGame,
  m: ReturnType<typeof markets>,
  q: Quote,
) {
  const base = { game: g, price: q.price };
  switch (q.market) {
    case "result":
      return {
        ...base,
        label: q.side === "draw" ? "Draw" : g[q.side] + " to win",
        probability:
          m.result[q.side === "home" ? 0 : q.side === "draw" ? 1 : 2],
      };
    case "total": {
      const p = m.goals[q.line - 0.5];
      return {
        ...base,
        label: (q.side === "over" ? "Over " : "Under ") + q.line + " goals",
        probability: q.side === "over" ? p : 1 - p,
      };
    }
    case "handicap": {
      const p = m.margin[(q.side === "home" ? q.line : -q.line) + 2.5];
      return {
        ...base,
        label: g[q.side] + " " + (q.line > 0 ? "+" : "") + q.line + " handicap",
        probability: q.side === "home" ? p : 1 - p,
      };
    }
  }
}

export type Pick = ReturnType<typeof selection> & {
  decision?: string;
  reason?: string;
  warning?: string;
  alternative?: number;
  major?: boolean;
  pinned?: boolean;
  estimated?: boolean;
};
export const bestFirst = (a: Pick, b: Pick) =>
  b.probability - a.probability ||
  Number(!!a.estimated) - Number(!!b.estimated) ||
  b.price - a.price ||
  a.game.at.localeCompare(b.game.at) ||
  a.game.id.localeCompare(b.game.id);
type Report = ReturnType<typeof adjusted>;
const majorTeams = new Set([
  "Arsenal",
  "Liverpool",
  "Man City",
  "Man United",
  "Chelsea",
  "Tottenham",
  "Real Madrid",
  "Barcelona",
  "Atlético Madrid",
  "Ath Madrid",
  "Paris SG",
  "Bayern Munich",
  "Dortmund",
  "PSG",
  "Paris Saint-Germain",
  "Juventus",
  "Milan",
  "Inter",
  "France",
  "Spain",
  "Argentina",
  "Brazil",
  "Germany",
  "England",
  "Portugal",
  "Manchester City",
  "Manchester United",
  "Atletico Madrid",
  "Borussia Dortmund",
  "AC Milan",
  "Inter Milan",
]);
export function isMajor(g: EventGame) {
  return majorTeams.has(g.home) || majorTeams.has(g.away);
}
// A proportional 5% overround on a complete market, not a quoted price.
export function estimatedOdds(probability: number) {
  if (!(probability > 0 && probability < 1)) return 0;
  const price = Math.round(100 / (1.05 * probability)) / 100;
  return price > 1 && price <= 1000 ? price : 0;
}

export function eventChoices(
  game: EventGame,
  r: Report,
  fresh: boolean,
  upcoming: boolean,
) {
  const { m, sides } = r;
  const options: Pick[] = [];
  function add(
    label: string,
    probability: number,
    alternative?: number,
    quote = 0,
    standard = false,
  ) {
    const listed =
      upcoming && fresh && Number.isFinite(quote) && quote > 1 && quote <= 1000;
    const price = listed
      ? quote
      : upcoming && standard
        ? estimatedOdds(probability)
        : 0;
    options.push({
      game,
      label,
      probability,
      price,
      estimated: !listed && price > 0,
      alternative,
      decision: r.decision,
      reason: r.warnings.find((w) => w.level !== "Info")?.title,
      warning: r.warnings.find((w) => w.level === "High")?.detail,
      major: isMajor(game),
    });
  }
  function offer(q: Quote) {
    const v = selection(game, m, q);
    const price = fresh
      ? game.quotes?.find((x) => selection(game, m, x).label === v.label)?.price
      : undefined;
    add(
      v.label,
      v.probability,
      r.challenger && selection(game, r.challenger, q).probability,
      price,
      true,
    );
  }
  for (const side of ["home", "draw", "away"] as const)
    offer({ market: "result", side, price: 0 });
  for (let j = 0; j < 5; j++) {
    for (const side of ["over", "under"] as const)
      offer({ market: "total", side, line: j + 0.5, price: 0 });
    for (const side of ["home", "away"] as const)
      offer({
        market: "handicap",
        side,
        line: (j - 2.5) * (side === "home" ? 1 : -1),
        price: 0,
      });
  }
  add("Both to score · Yes", m.both, r.challenger?.both, 0, true);
  add(
    "Both to score · No",
    1 - m.both,
    r.challenger && 1 - r.challenger.both,
    0,
    true,
  );
  sides.forEach(({ team, candidates }, i) => {
    add(team + " · 2UP", m.early[i], r.challenger?.early[i]);
    for (const p of candidates)
      if (!p.bench)
        add(
          team + " · " + p.name + " to score",
          scorer(p, i ? m.away : m.home),
        );
  });
  for (const { x, y, p } of m.scores) add("Score " + x + "–" + y, p);
  return options;
}
export function assess(
  picks: {
    game: { id: string; home: string; away: string };
    probability: number;
    label: string;
    alternative?: number;
    decision?: string;
  }[],
) {
  if (!picks.length) return;
  const weakest = picks.reduce((a, b) =>
    a.probability <= b.probability ? a : b,
  );
  const teams = picks.flatMap((p) => [p.game.home, p.game.away]);
  const repeated = [...new Set(teams.filter((t, i) => teams.indexOf(t) !== i))];
  const disputed = picks.filter(
    (p) =>
      p.alternative !== undefined &&
      Math.abs(p.probability - p.alternative) >= 0.1,
  );
  const risky = picks.filter((p) =>
    ["Reconsider", "Wait", "Abstain"].includes(p.decision ?? ""),
  );
  return {
    weakest,
    repeated,
    disputed,
    risky,
    chance: picks.reduce((v, p) => v * p.probability, 1),
    comparison: picks.every((p) => p.alternative !== undefined)
      ? picks.reduce((v, p) => v * p.alternative!, 1)
      : undefined,
    verdict: risky.length
      ? "Review flagged matches"
      : repeated.length
        ? "Shared team risk"
        : disputed.length
          ? "Models disagree"
          : weakest.probability < 0.5
            ? "Fragile selection"
            : "No major conflicts detected",
  };
}
const localDate = (ms: number) =>
  new Date(ms - new Date(ms).getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
const confidence = (p: Pick) =>
  Math.min(p.probability, p.alternative ?? p.probability);

// Within a fixture, prefer a listed line when the conservative forecasts
// differ by at most two percentage points. Keep larger probability advantages.
export function bestMarket(choices: Pick[], filter: Criteria) {
  const ranked = choices
    .filter(
      (p) => p.price > 1 && p.price >= filter.min && p.price <= filter.max,
    )
    .sort((a, b) => confidence(b) - confidence(a) || bestFirst(a, b));
  const best = ranked[0];
  if (!best?.estimated) return best;
  return (
    ranked.find(
      (p) =>
        !p.estimated &&
        confidence(p) >= confidence(best) - 0.02 &&
        Math.abs(p.probability - (p.alternative ?? p.probability)) < 0.1,
    ) ?? best
  );
}

export function rank(
  data: {
    context: Context;
    leagues: Record<string, League>;
    checked: Record<string, number>;
  },
  players: Record<string, Player[]>,
  changes: Record<string, Absence[]>,
  filter: Criteria,
  now: number,
) {
  const picks = new Map<string, Pick>();

  const pins: Pick[] = [];
  let priced = 0;
  const excluded = {
    otherTeams: 0,
    missingRatings: 0,
    Wait: 0,
    Abstain: 0,
    odds: 0,
  };
  const reviewed = new Set<string>();
  const from = filter.from ?? localDate(now),
    through = filter.through ?? from;
  for (const g of data.context.games) {
    const kick = Date.parse(g.at),
      league = data.leagues[g.league];
    const pin = filter.pinned?.[g.id];
    if (g.score || g.ended || !(kick <= now + 21 * DAY)) continue;
    if (!pin) {
      if (
        kick <= now ||
        localDate(kick) < from ||
        localDate(kick) > through ||
        reviewed.has(g.id)
      )
        continue;
      reviewed.add(g.id);
      if (filter.major && !isMajor(g)) {
        excluded.otherTeams++;
        continue;
      }
    }
    if (!league?.teams[g.home] || !league.teams[g.away]) {
      if (!pin) excluded.missingRatings++;
      continue;
    }
    const stamp = data.checked[g.at.slice(0, 10)],
      fresh = kick > now && !!stamp && now - stamp <= 2 * DAY;
    if (!pin && fresh && g.quotes?.length) priced++;
    const r = adjusted(league, g, data.context, players, changes[g.id], now);
    const choices = eventChoices(g, r, fresh, kick > now);
    if (pin) {
      const picked = choices.find((p) => p.label === pin);
      if (picked && !pins.some((p) => p.game.id === g.id))
        pins.push({ ...picked, pinned: true });
      continue;
    }
    if (r.decision === "Abstain" || r.decision === "Wait") {
      excluded[r.decision]++;
      continue;
    }
    const top = bestMarket(choices, filter);
    if (top) picks.set(g.id, top);
    else excluded.odds++;
  }
  const top = [...picks.values()].sort(
    (a, b) =>
      Number(a.decision === "Reconsider") -
        Number(b.decision === "Reconsider") ||
      confidence(b) - confidence(a) ||
      bestFirst(a, b),
  );
  const breakdown = [
    reviewed.size + " upcoming unpinned",
    excluded.otherTeams && excluded.otherTeams + " outside major teams",
    excluded.missingRatings && excluded.missingRatings + " missing ratings",
    excluded.Wait && excluded.Wait + " Wait",
    excluded.Abstain && excluded.Abstain + " Abstain",
    excluded.odds && excluded.odds + " outside odds range",
    top.length + " eligible",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    breakdown,
    excluded,
    pins,
    top,
    priced,
    eligible: top.length,
    selected: top.length >= filter.count ? top.slice(0, filter.count) : [],
  };
}
