import type { Context, EventGame } from "./feeds.ts";
import { adjusted, type Absence } from "./context.ts";
import type { League, Player, markets } from "./index.ts";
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

export type Criteria = { min: number; max: number; count: number };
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
    Number.isInteger(count) &&
    count >= 1 &&
    count <= 10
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
};
export const bestFirst = (a: Pick, b: Pick) =>
  b.probability - a.probability ||
  b.price - a.price ||
  a.game.at.localeCompare(b.game.at) ||
  a.game.id.localeCompare(b.game.id);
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
  let priced = 0;
  for (const g of data.context.games) {
    const kick = Date.parse(g.at),
      league = data.leagues[g.league];
    const stamp = data.checked[g.at.slice(0, 10)];
    if (
      !g.quotes?.length ||
      g.score ||
      !(kick > now && kick <= now + 21 * DAY) ||
      !stamp ||
      now - stamp > 2 * DAY ||
      !league?.teams[g.home] ||
      !league.teams[g.away]
    )
      continue;
    priced++;
    const eligible = g.quotes.filter(
      (q) => q.price >= filter.min && q.price <= filter.max,
    );
    if (!eligible.length) continue;
    const { m, decision, warnings } = adjusted(
      league,
      g,
      data.context,
      players,
      changes[g.id],
      now,
    );
    if (decision === "Abstain" || decision === "Wait") continue;
    const top = eligible
      .map((q) => ({
        ...selection(g, m, q),
        decision,
        reason: warnings[0]?.title,
      }))
      .sort(bestFirst)[0];
    if (!picks.has(g.id) || bestFirst(top, picks.get(g.id)!) < 0)
      picks.set(g.id, top);
  }
  const top = [...picks.values()].sort(bestFirst).slice(0, 10);
  return {
    top,
    priced,
    eligible: picks.size,
    selected: top.length >= filter.count ? top.slice(0, filter.count) : [],
  };
}
