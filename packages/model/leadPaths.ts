import { halftimeForecast } from "./halftime.ts";
import { poisson } from "./index.ts";

type Rates = { home: number; away: number };

// Rows and columns both use home, draw, away. Every cell is a joint
// probability before kickoff. The actual score never enters this calculation.
export function leadPaths(rates: Rates, calibrated = true) {
  const { home, away } = rates;
  if (![home, away].every((v) => v > 0 && v <= 20))
    throw new RangeError("Invalid goal rate");
  const x = poisson(0.45 * home),
    y = poisson(0.45 * away);
  const joint = Array.from({ length: 3 }, () => [0, 0, 0]);

  // Above six goals the halftime calibration uses only the score
  // difference. Pool equivalent scores before running that calculation.
  // Keep tiny tails in the grid, with extreme margins capped at 20.
  const tail = new Float64Array(41);
  function add(h: number, a: number, mass: number) {
    const forecast = halftimeForecast(rates, [h, a]);
    const q = calibrated ? forecast.result : forecast.raw;
    const row = joint[1 - Math.sign(h - a)];
    for (let i = 0; i < 3; i++) row[i] += mass * q[i];
  }
  for (let i = 0; i < x.length; i++) {
    for (let j = 0; j < y.length; j++) {
      const mass = x[i] * y[j];
      if (i + j < 6) add(i, j, mass);
      else tail[20 + Math.max(-20, Math.min(20, i - j))] += mass;
    }
  }
  for (let k = 0; k < tail.length; k++) {
    if (!tail[k]) continue;
    const gap = k - 20;
    const common = Math.max(0, Math.ceil((6 - Math.abs(gap)) / 2));
    add(common + Math.max(gap, 0), common + Math.max(-gap, 0), tail[k]);
  }
  const result = joint[0].map((p, i) => p + joint[1][i] + joint[2][i]);
  const sides = [0, 2].map((i) => {
    const row = joint[i];
    const drop = row[1] + row[2 - i];
    const lead = drop + row[i];
    return { lead, drop, ifAhead: lead > 0 ? drop / lead : 0 };
  });
  return { result, joint, sides };
}

// A pre-match warning conditional on a future lead. Split the failure
// probability into mutually exclusive full-time paths for the favored side.
export function leadRiskNote(
  rates: Rates & { result: number[] },
  names: string[],
) {
  const favorite = rates.result.indexOf(Math.max(...rates.result));
  if (favorite === 1 || Math.max(rates.home, rates.away) > 20) return;
  const forecast = leadPaths(rates);
  const side = forecast.sides[favorite / 2];
  if (side.lead <= 0) return;
  const draw = Math.round((100 * forecast.joint[favorite][1]) / side.lead);
  const loss = Math.round(
    (100 * forecast.joint[favorite][2 - favorite]) / side.lead,
  );
  return (
    "If " +
    names[favorite / 2] +
    " lead at halftime, the team model gives a " +
    draw +
    "% chance of a draw and " +
    loss +
    "% chance of losing."
  );
}
