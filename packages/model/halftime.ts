import { poisson } from "./index.ts";

// Both distributions must come from the same pre-kickoff observation.
type Pregame = { team: number[]; combined: number[] };

// Conditional full-time 1X2 given a specific score at the break.
// The score-only comparison deliberately excludes in-play overrides.
export function halftimeForecast(
  { home, away }: { home: number; away: number },
  score: number[],
  pregame?: Pregame,
) {
  if (
    score.length !== 2 ||
    !score.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 20)
  )
    throw new RangeError("Invalid halftime score");
  const [h, a] = score;
  const raw = [0, 0, 0];
  const u = poisson(0.55 * home),
    v = poisson(0.55 * away);
  for (let i = 0; i < u.length; i++)
    for (let j = 0; j < v.length; j++) {
      const margin = h + i - a - j;
      raw[1 - Math.sign(margin)] += u[i] * v[j];
    }
  // Estimate the win contrast and the relative draw weight separately.
  // Swapping teams negates the first logit and preserves the second.
  const [p, d, q] = raw.map((x) => Math.max(1e-20, x));
  const gap = Math.log(home / away) / 2;
  const pace = Math.log(home * away) / 2;
  const lead = Math.max(-2, Math.min(2, h - a)),
    size = Math.abs(lead);
  const goals = Math.min(6, h + a);
  let contrast =
    (0.935 * Math.log(p / q)) / 2 +
    0.058 * gap -
    0.078 * lead -
    0.053 * Math.sign(lead) +
    (lead === 0 ? 0.112 * gap : 0) -
    0.006 * gap * size +
    0.058 * lead * pace +
    (goals === 1 ? 0.018 * lead : 0) +
    0.072 * goals * gap -
    (goals === 0 ? 0.055 * gap : 0);
  let draw =
    0.833 * Math.log(d / Math.sqrt(p * q)) +
    0.032 +
    0.129 * pace -
    0.009 * size -
    0.044 * size * size +
    0.122 * lead * gap +
    (lead === 0 ? 0.023 : 0) +
    (goals === 0 ? 0.014 : 0) -
    0.001 * goals -
    0.195 * gap * gap;
  // Only the difference between the two pre-match estimates is new
  // information. Fit win balance and draw corrections separately.
  if (pregame) {
    const [hShift, dShift, aShift] = pregame.combined.map((v, i) =>
      Math.log(Math.max(v, 1e-12) / Math.max(pregame.team[i], 1e-12)),
    );
    contrast += (0.83 * (hShift - aShift)) / 2;
    draw += 0.16 * (dShift - (hShift + aShift) / 2);
  }
  const weights = [contrast, draw, -contrast].map((x) => Math.exp(x));
  const total = weights.reduce((s, n) => s + n, 0);
  return { raw, result: weights.map((n) => n / total) };
}

export function halftimeScenarios(
  rates: { home: number; away: number },
  score?: number[],
  pregame?: Pregame,
) {
  const cases = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [2, 0],
    [0, 2],
  ];
  if (score) cases.unshift(score);
  return cases
    .filter(
      (s, i) => i === 0 || !score || s[0] !== score[0] || s[1] !== score[1],
    )
    .map((s) => ({
      label: s.join("–"),
      p: halftimeForecast(rates, s, pregame).result,
    }));
}
