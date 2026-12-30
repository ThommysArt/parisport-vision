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
  // Preserve all three fair result shares, including draws. A complete
  // spread splits one team's wins into two disjoint margin buckets.
  const target = [...result];
  let threshold = Infinity,
    direction = 1;
  for (const q of quotes) {
    if (q.market !== "handicap" || ![-1.5, -2.5].includes(q.line)) continue;
    const opposite = quotes.find(
      (o) => o.market === "handicap" && o.side !== q.side && o.line === -q.line,
    );
    const cover = fair([q.price, opposite?.price])?.[0];
    const side = q.side === "home" ? 0 : 2;
    if (!cover || cover >= target[side]) continue;
    threshold = -q.line;
    direction = side === 0 ? 1 : -1;
    target[side] -= cover;
    target.push(cover);
    break;
  }
  const bucket = (x: number, y: number) =>
    direction * (x - y) > threshold ? 3 : x > y ? 0 : x === y ? 1 : 2;
  const high = target.map(() => 0),
    low = target.map(() => 0);
  const visitors = mass(sum - home);
  mass(home).forEach((hx, x) =>
    visitors.forEach((ay, y) => {
      const row = x + y > over.line ? high : low;
      row[bucket(x, y)] += hx * ay;
    }),
  );
  // A shared odds multiplier for over vs under preserves relative score
  // weights inside each cell. Renormalise each bucket to its target share.
  // Some buckets (e.g. winning by 3 with O2.5) can only go one way.
  const overShare = (v: number) =>
    target.reduce(
      (s, t, i) => s + (t * (v * high[i])) / (v * high[i] + (1 - v) * low[i]),
      0,
    );
  if (!(overShare(1e-8) <= total[0] && total[0] <= overShare(1 - 1e-8))) return;
  const tilt = solve(1, total[0], overShare);
  const scale = target.map(
    (t, i) => t / (tilt * high[i] + (1 - tilt) * low[i]),
  );
  return markets(
    home,
    sum - home,
    0,
    (x, y) => scale[bucket(x, y)] * (x + y > over.line ? tilt : 1 - tilt),
  );
}
