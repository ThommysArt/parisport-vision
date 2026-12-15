import type { Context, EventGame } from "./feeds.ts";
import { adjusted, type Absence } from "./context.ts";
import { scorer, type League, type Player, type markets } from "./index.ts";
import { DAY } from "./fit.ts";

type Side = "home" | "away";
export type Quote = { price: number } & (
  | { market: "result"; side: Side | "draw" }
  | { market: "total"; side: "over" | "under"; line: number }
  | { market: "handicap"; side: Side; line: number }
);

// Only use a single book's latest listed side and line together. Whole and
// quarter lines can push or split stakes, so the binary markets exclude them.
export function quotes(odds: unknown): Quote[] {
  const book =
    Array.isArray(odds) && odds.find((b) => b?.provider?.name === "DraftKings");
  if (!book) return [];
  const offers: Quote[] = [];
  function price(raw: unknown) {
    const n = Number(raw);
    if (!Number.isFinite(n) || Math.abs(n) < 100) return 0;
    const value = Math.round((1 + (n > 0 ? n / 100 : -100 / n)) * 100) / 100;
    return value > 1 && value <= 1000 ? value : 0;
  }
  for (const side of ["home", "draw", "away"] as const) {
    const p = price(book.moneyline?.[side]?.close?.odds);
    if (p) offers.push({ market: "result", side, price: p });
  }
  for (const side of ["over", "under"] as const) {
    const q = book.total?.[side]?.close;
    const line = Number(String(q?.line).replace(/^[ou]/i, "")),
      p = price(q?.odds);
    if (p && line >= 0.5 && line <= 4.5 && line % 1 === 0.5)
      offers.push({ market: "total", side, line, price: p });
  }
  for (const side of ["home", "away"] as const) {
    const q = book.pointSpread?.[side]?.close;
    const line = Number(q?.line),
      p = price(q?.odds);
    const homeLine = side === "home" ? line : -line;
    if (p && homeLine >= -2.5 && homeLine <= 1.5 && Math.abs(line) % 1 === 0.5)
      offers.push({ market: "handicap", side, line, price: p });
  }
  return offers;
}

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
  alternative?: number;
  major?: boolean;
  pinned?: boolean;
};
export const bestFirst = (a: Pick, b: Pick) =>
  b.probability - a.probability ||
  b.price - a.price ||
  a.game.at.localeCompare(b.game.at) ||
  a.game.id.localeCompare(b.game.id);
type Report = ReturnType<typeof adjusted>;
export function isMajor(g: EventGame) {
  return (
    /champions league|world cup|euro championship|copa américa/i.test(
      g.tournament ?? "",
    ) ||
    [g.home, g.away].some((t) =>
      [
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
      ].includes(t),
    )
  );
}
export function eventChoices(game: EventGame, r: Report, fresh: boolean) {
  const { m, sides } = r;
  const options: Pick[] = [];
  function add(
    label: string,
    probability: number,
    alternative?: number,
    price = 0,
  ) {
    options.push({
      game,
      label,
      probability,
      price,
      alternative,
      decision: r.decision,
      reason: r.warnings.find((w) => w.level !== "Info")?.title,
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
  add("Both to score · Yes", m.both, r.challenger?.both);
  add("Both to score · No", 1 - m.both, r.challenger && 1 - r.challenger.both);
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
  const from = filter.from ?? localDate(now),
    through = filter.through ?? from;
  for (const g of data.context.games) {
    const kick = Date.parse(g.at),
      league = data.leagues[g.league];
    if (
      g.score ||
      g.ended ||
      !(kick <= now + 21 * DAY) ||
      (kick <= now && !filter.pinned?.[g.id]) ||
      !league?.teams[g.home] ||
      !league.teams[g.away]
    )
      continue;
    const stamp = data.checked[g.at.slice(0, 10)],
      fresh = kick > now && !!stamp && now - stamp <= 2 * DAY;
    const pin = filter.pinned?.[g.id];
    if (!pin) {
      if (
        !fresh ||
        !g.quotes?.length ||
        localDate(kick) < from ||
        localDate(kick) > through
      )
        continue;
      priced++;
      if (!g.quotes.some((q) => q.price >= filter.min && q.price <= filter.max))
        continue;
    }
    const r = adjusted(league, g, data.context, players, changes[g.id], now);
    const choices = eventChoices(g, r, fresh);
    if (pin) {
      const picked = choices.find((p) => p.label === pin);
      if (picked && !pins.some((p) => p.game.id === g.id))
        pins.push({ ...picked, pinned: true });
      continue;
    }
    if (
      r.decision === "Abstain" ||
      r.decision === "Wait" ||
      (filter.major && r.decision === "Reconsider")
    )
      continue;
    const score = (p: Pick) =>
      Math.min(p.probability, p.alternative ?? p.probability);
    const top = choices
      .filter((p) => p.price >= filter.min && p.price <= filter.max)
      .sort((a, b) => score(b) - score(a) || bestFirst(a, b))[0];
    if (top) picks.set(g.id, top);
  }
  const top = [...picks.values()].sort(
    (a, b) =>
      Number(a.decision === "Reconsider") -
        Number(b.decision === "Reconsider") ||
      (filter.major ? Number(b.major) - Number(a.major) : 0) ||
      Math.min(b.probability, b.alternative ?? b.probability) -
        Math.min(a.probability, a.alternative ?? a.probability) ||
      bestFirst(a, b),
  );
  return {
    pins,
    top,
    priced,
    eligible: top.length,
    selected: top.length >= filter.count ? top.slice(0, filter.count) : [],
  };
}
