type Side = "home" | "away";
export type Quote = { price: number } & (
  | { market: "result"; side: Side | "draw" }
  | { market: "total"; side: "over" | "under"; line: number }
  | { market: "handicap"; side: Side; line: number }
);

function price(raw: unknown) {
  const n = Number(raw);
  if (!Number.isFinite(n) || Math.abs(n) < 100) return 0;
  const value = Math.round((1 + (n > 0 ? n / 100 : -100 / n)) * 100) / 100;
  return value > 1 && value <= 1000 ? value : 0;
}

// These are a separate forecast input. Never offer an opening line as
// the currently available price in a slip, or fill a gap from another book.
export function openingResult(odds: unknown) {
  if (!Array.isArray(odds)) return;
  for (const id of ["100", "40", "58"]) {
    const book = odds.find((b) => b?.provider?.id === id);
    if (!book) continue;
    const offers = (["home", "draw", "away"] as const).map((side) => {
      const raw = book.moneyline?.[side]?.open?.odds;
      const valid = typeof raw === "string" && /^[+-]?\d+$/.test(raw);
      return { market: "result" as const, side, price: valid ? price(raw) : 0 };
    });
    if (offers.every((q) => q.price)) return offers;
  }
}

// Only use a single book's latest listed side and line together. Whole and
// quarter lines can push or split stakes, so the binary markets exclude them.
export function quotes(odds: unknown): Quote[] {
  const book =
    Array.isArray(odds) && odds.find((b) => b?.provider?.name === "DraftKings");
  if (!book) return [];
  const offers: Quote[] = [];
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
    if (p && homeLine >= -2.5 && homeLine <= 2.5 && Math.abs(line) % 1 === 0.5)
      offers.push({ market: "handicap", side, line, price: p });
  }
  return offers;
}
