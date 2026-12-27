import { markets } from "./index.ts";

type Rates = { home: number; away: number };

// Preserve the forest's total. The network redistributes it between
// opponents before applying lineup and form changes once per side.
export function clubForecast(
  trees: Rates,
  base: Rates,
  adjustments: number[],
  neutral: boolean,
  margin?: number,
) {
  if (margin === undefined)
    return markets(
      trees.home * Math.exp(adjustments[0]),
      trees.away * Math.exp(adjustments[1]),
    );
  const gap =
    (neutral ? 0 : 0.033) +
    (0.367 * Math.log(trees.home / trees.away)) / 2 +
    (0.103 * Math.log(base.home / base.away)) / 2 +
    0.225 * margin;
  const total = trees.home + trees.away;
  return markets(
    Math.min(20, (total / (1 + Math.exp(-2 * gap))) * Math.exp(adjustments[0])),
    Math.min(20, (total / (1 + Math.exp(2 * gap))) * Math.exp(adjustments[1])),
    -0.002,
  );
}
