import { surpriseShift, type Surprise } from "./surprises.ts";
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
  const international = game.league === "CLUB" || game.league === "INT";
  const quotes = international ? game.openingResult : game.quotes;
  if (
    (!international && (!pools.has(game.league) || game.neutral)) ||
    game.ended ||
    game.score ||
    !quotes ||
    !(now < Date.parse(game.at)) ||
    checked === undefined ||
    !(checked <= now && now - checked <= 2 * DAY)
  )
    return;
  const forecast = priceForecast(quotes);
  // No domestic venue bias on neutral or international schedules.
  return international ? forecast?.share : forecast?.result;
}

export function priceNote(
  team: number[],
  price: number[],
  combined?: number[],
) {
  const different =
    team.indexOf(Math.max(...team)) !== price.indexOf(Math.max(...price));
  return (
    (different ? "The team and price models favor different outcomes. " : "") +
    (combined
      ? "The headline combines the team forecast with three-way prices checked before kickoff. Simulations and value estimates use the team model alone."
      : "The price model uses three-way odds checked before kickoff. Your scenario uses the team model alone.")
  );
}

// A dedicated pre-kickoff result classifier. Keep the team's score grid
// untouched for scenario analysis and for comparing value against a book.
// The inputs are a team forecast and the calibrated price model above.
export function combinedResult(
  team: number[],
  price: number[],
  day: number,
  surprises?: Surprise,
) {
  const [h, d, a] = price.map(Math.log);
  const [u, v, w] = team.map((p) => Math.log(Math.max(p, 1e-12)));
  // Recover the original market log contrasts before applying the fitted
  // residuals. The price calibration uses away as its reference category.
  const gap = (h - a + 0.05) / 2.26;
  const draw = (d - (h + a) / 2 - 0.065) / 1.13;
  const teamGap = (u - w) / 2;
  const teamDraw = v - (u + w) / 2;
  const month = new Date(day * DAY).getUTCMonth() + 1;
  const window =
    month === 1 ? 0.1 : month === 8 ? 0.035 : month === 5 ? -0.015 : 0;
  // Close games and heavy favorites have different disagreement effects.
  // Limit extrapolation in the thin tail of the fitted market distribution.
  const weight = Math.min(0.22, 0.182 * Math.abs(gap) - 0.077);
  const contrast = (h - a) / 2 + 0.002 - 0.003 * gap + weight * (teamGap - gap);
  const tie =
    d -
    (h + a) / 2 -
    0.021 -
    0.153 * draw +
    0.088 * (teamDraw - draw) -
    0.031 * gap * gap -
    0.079 * Math.abs(gap) +
    window;
  const shift = surprises ? surpriseShift(surprises) : undefined;
  const adjusted = contrast + (shift?.balance ?? 0);
  const masses = [adjusted, tie + (shift?.draw ?? 0), -adjusted].map((x) =>
    Math.exp(x),
  );
  const sum = masses.reduce((s, p) => s + p, 0);
  return masses.map((p) => p / sum);
}

// Pool log probabilities to shrink extreme opening lines towards the
// independent opponent model. Keep the blend symmetric at neutral sites.
export function internationalResult(team: number[], opening: number[]) {
  const masses = opening.map(
    (p, i) => p ** (0.8 * 1.13) * Math.max(team[i], 1e-12) ** 0.2,
  );
  const sum = masses.reduce((a, b) => a + b, 0);
  return masses.map((v) => v / sum);
}

export function matchResult(
  game: EventGame,
  team: number[],
  checked: number | undefined,
  now: number,
  edited = false,
  surprises?: Surprise,
) {
  const price = priceCheck(game, checked, now);
  const combined =
    price && !edited
      ? game.league === "INT" || game.league === "CLUB"
        ? internationalResult(team, price)
        : combinedResult(
            team,
            price,
            Math.floor(Date.parse(game.at) / DAY),
            surprises,
          )
      : undefined;
  return { result: combined ?? team, price, combined };
}
