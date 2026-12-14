import timing from "./timing.json" with { type: "json" };
import type { Fixture } from "./index.ts";
import type { Context } from "./feeds.ts";
import { DAY } from "./fit.ts";

const firstShare = timing.intervals.slice(0, 9).reduce((a, b) => a + b, 0);
// Expected attack intensity per five minutes. Strong shrinkage for short event histories.
export function projection(
  match: Fixture,
  context: Context,
  rates: number[],
  first = 0.45,
) {
  const teams = [match.home, match.away];
  return teams.map((team, i) => {
    const own = context.profiles[team],
      opp = context.profiles[teams[1 - i]];
    const weights = Array.from({ length: 18 }, (_, j) => {
      // Retain the league half split while learning within-half timing,
      // including stoppage time in the final bin of each half.
      const prior =
        18 *
        timing.intervals[j] *
        (j < 9 ? first / firstShare : (1 - first) / (1 - firstShare));
      const age = match.at
        ? Math.max(
            0,
            (Date.parse(match.at) - Date.parse(context.profileDate)) / DAY,
          )
        : 0;
      const decay = 2 ** (-Math.max(0, age - 14) / 21);
      return (
        64 * prior + decay * ((own?.attack[j] || 0) + (opp?.against[j] || 0))
      );
    });
    const total = weights.reduce((a, b) => a + b);
    return weights.map((w) => (rates[i] * w) / total);
  });
}
