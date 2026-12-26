import { markets } from "./index.ts";

// National schedules are sparse and teams play very different opponents.
// Shrink the common pace more than the log strength differential. Coefficients
// estimated on monthly out-of-time predictions from 2020–23 (see docs).
export function nationalForecast(
  home: number,
  away: number,
  adjustments: number[],
) {
  const pace = 0.16 + (0.46 * Math.log(home * away)) / 2;
  const gap = (1.03 * Math.log(home / away)) / 2;
  return markets(
    Math.exp(pace + gap + adjustments[0]),
    Math.exp(pace - gap + adjustments[1]),
    0.12,
  );
}
