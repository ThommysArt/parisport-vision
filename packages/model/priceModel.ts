import { DAY } from "./fit.ts";
import type { EventGame } from "./feeds.ts";
import type { Quote } from "./quotes.ts";

// A separate result model. Keep this out of goal-rate estimation, scenario
// simulations and value calculations to avoid comparing prices with themselves.
const pools = new Set([
  "E0",
  "SP1",
  "D1",
  "I1",
  "F1",
  "P1",
  "N1",
  "B1",
  "T1",
  "SC0",
  "E1",
]);

export function priceForecast(quotes: Quote[]) {
  const lines = quotes.filter((q) => q.market === "result");
  if (lines.length !== 3) return;
  const prices = ["home", "draw", "away"].map(
    (side) => lines.find((q) => q.side === side)?.price ?? 0,
  );
  if (!prices.every((p) => Number.isFinite(p) && p > 1 && p <= 1000)) return;
  const implied = prices.map((p) => 1 / p);
  const sum = implied.reduce((s, p) => s + p, 0);
  if (sum < 0.99 || sum > 1.25) return;
  // Multinomial logit fitted to 2020–24 opening prices. Away is the
  // reference category. See docs/result-errors.md for feed limitations.
  const share = implied.map((p) => p / sum);
  const weights = share.map(
    (p, i) => p ** 1.13 * Math.exp([-0.05, 0.04, 0][i]),
  );
  const total = weights.reduce((s, p) => s + p, 0);
  return { share, result: weights.map((p) => p / total) };
}

export function priceCheck(
  game: EventGame,
  checked: number | undefined,
  now: number,
) {
  if (
    !pools.has(game.league) ||
    game.neutral ||
    game.ended ||
    game.score ||
    !game.quotes ||
    !(now < Date.parse(game.at)) ||
    checked === undefined ||
    !(checked <= now && now - checked <= 2 * DAY)
  )
    return;
  return priceForecast(game.quotes)?.result;
}

export function priceNote(team: number[], price: number[]) {
  const different =
    team.indexOf(Math.max(...team)) !== price.indexOf(Math.max(...price));
  return (
    (different ? "The two forecasts favor different outcomes. " : "") +
    "The price model uses recent three-way odds. It is separate from the team forecast and simulations."
  );
}
