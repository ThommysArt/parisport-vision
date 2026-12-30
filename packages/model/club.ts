import { markets, type Fixture } from "./index.ts";
import { windowStart, type Row } from "./fit.ts";
import { trainNational, nationalMargin } from "./national.ts";

type History = { exposure: number; pace: number };

// Use the same domestic and cross-border opponents as the margin model.
// A high total in a lopsided game is weaker evidence for an open style.
export function trainClub(rows: Row[], cut: number) {
  const network = trainNational(rows, cut);
  if (!network) return;
  const history = new Map<string, History>();
  const first = windowStart(cut);
  for (const [day, home, away, x, y, , , , , neutral] of rows) {
    if (day < first || day >= cut) continue;
    const margin = nationalMargin({ home, away, neutral: !!neutral }, network)!;
    const expected = Math.min(6, 2.4 * Math.cosh(margin / 2));
    const residual = Math.min(6, x + y) - expected;
    const weight = 2 ** ((day - cut) / 1800);
    for (const team of [home, away]) {
      const record = history.get(team) ?? { exposure: 0, pace: 0 };
      record.exposure += weight;
      record.pace += weight * residual;
      history.set(team, record);
    }
  }
  for (const record of history.values()) {
    record.pace /= record.exposure + 8;
    record.exposure = Math.log1p(record.exposure);
  }
  return { ...network, history };
}

export function clubStyle(
  match: Pick<Fixture, "home" | "away">,
  model: ReturnType<typeof trainClub>,
) {
  const home = model?.history.get(match.home),
    away = model?.history.get(match.away);
  if (!home || !away) return;
  return {
    exposure: home.exposure - away.exposure,
    pace: home.pace + away.pace,
  };
}

type Rates = { home: number; away: number };

// A margin-only forecast keeps the tree total. When historical exposure
// and pace are available, adjust the balance and the total separately.
export function clubForecast(
  trees: Rates,
  base: Rates,
  adjustments: number[],
  neutral: boolean,
  margin?: number,
  style?: History,
) {
  if (margin === undefined)
    return markets(
      trees.home * Math.exp(adjustments[0]),
      trees.away * Math.exp(adjustments[1]),
    );
  const prior =
    (neutral ? 0 : 0.033) +
    (0.367 * Math.log(trees.home / trees.away)) / 2 +
    (0.103 * Math.log(base.home / base.away)) / 2 +
    0.225 * margin;
  const gap = style
    ? 0.94 * prior + 0.072 * style.exposure + (neutral ? 0 : 0.015)
    : prior;
  const shift = style ? -0.014 + 0.12 * style.pace + 0.181 * prior ** 2 : 0;
  // Limit extrapolation for unusual intercontinental matchups.
  const total =
    (trees.home + trees.away) *
    Math.exp(Math.max(-0.45, Math.min(0.45, shift)));
  return markets(
    Math.min(20, (total / (1 + Math.exp(-2 * gap))) * Math.exp(adjustments[0])),
    Math.min(20, (total / (1 + Math.exp(2 * gap))) * Math.exp(adjustments[1])),
    style ? -0.001 : -0.002,
  );
}
