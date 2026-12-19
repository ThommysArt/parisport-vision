import { markets } from "./index.ts";
import type { Quote } from "./quotes.ts";

// Recover a separate scoring distribution for pricing missing lines. The
// football forecasts never consume these rates. Require complete, matching
// markets and remove the overround before fitting.
function fair(prices: (number | undefined)[]) {
  if (!prices.every((p): p is number => !!p && p > 1 && p <= 1000)) return;
  const sum = prices.reduce((s, p) => s + 1 / p, 0);
  if (sum < 0.99 || sum > 1.25) return;
  return prices.map((p) => 1 / (p * sum));
}

function solve(max: number, target: number, cdf: (n: number) => number) {
  let lo = 0,
    hi = max;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (cdf(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

function mass(mean: number) {
  const values = [Math.exp(-mean)];
  for (let i = 1; i <= 32; i++) values.push((values[i - 1] * mean) / i);
  return values;
}

export function bookMarkets(quotes: Quote[]) {
  const result = fair(
    ["home", "draw", "away"].map(
      (side) =>
        quotes.find((q) => q.market === "result" && q.side === side)?.price,
    ),
  );
  if (!result) return;
  const over = quotes.find((q) => q.market === "total" && q.side === "over");
  if (over?.market !== "total") return;
  const under = quotes.find(
    (q) => q.market === "total" && q.side === "under" && q.line === over.line,
  );
  const total = fair([over.price, under?.price]);
  if (!total) return;
  // Total goals are Poisson with rate home + away. Then split that rate
  // to reproduce the book's share of home wins among decisive results.
  const sum = solve(
    12,
    total[0],
    (mean) =>
      1 -
      mass(mean)
        .slice(0, Math.ceil(over.line))
        .reduce((a, b) => a + b, 0),
  );
  const home = solve(sum, result[0] / (result[0] + result[2]), (h) => {
    const a = mass(sum - h);
    let win = 0,
      draw = 0,
      below = 0;
    for (const [i, p] of mass(h).entries()) {
      win += p * below;
      draw += p * a[i];
      below += a[i];
    }
    return win / (1 - draw);
  });
  const prices = markets(home, sum - home);
  // A quoted main spread also constrains nearby alternate lines. Split
  // the mass between it and a win in proportion to the fitted margins.
  for (const q of quotes) {
    if (q.market !== "handicap" || q.line !== -2.5) continue;
    const opposite = quotes.find(
      (o) => o.market === "handicap" && o.side !== q.side && o.line === 2.5,
    );
    const spread = fair([q.price, opposite?.price]);
    const homeSide = q.side === "home";
    const win = result[homeSide ? 0 : 2];
    if (!spread || spread[0] >= win) continue;
    const m = prices.margin;
    const [p1, p2, p3] = homeSide
      ? [m[2], m[1], m[0]]
      : [1 - m[3], 1 - m[4], 1 - m[5]];
    if (p1 <= p3) continue;
    const cover = spread[0] + ((win - spread[0]) * (p2 - p3)) / (p1 - p3);
    m[homeSide ? 1 : 4] = homeSide ? cover : 1 - cover;
  }
  return prices;
}
