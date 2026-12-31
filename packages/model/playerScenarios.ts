// Conditional frequencies describe the simulated paths only. Keep the
// validated pre-match probabilities and the player's availability separate.
import type { Profile } from "./review.ts";
import type { Player } from "./index.ts";
import { playerEvents } from "./events.ts";
import {
  footballPath,
  basketballPath,
  scenarioRandom,
  type AttackPlan,
  type RotationPlan,
} from "./paths.ts";

type Side = { team: string; profile?: Profile; candidates: Player[] };
export function footballLinks(
  sides: Side[],
  rates: number[],
  selected: Record<string, string>,
) {
  const available: boolean[] = [];
  const plans: AttackPlan[] = sides.map(({ team, profile, candidates }, i) => {
    const player =
      candidates.find((p) => p.name === selected[team]) ?? candidates[0];
    const record = profile?.roster.find((x) => x.name === player?.name);
    const props = playerEvents(record, rates[i]);
    available.push(
      !!record?.games && !!record.minutes && props[3].mean != null,
    );
    return {
      goals: rates[i],
      possession: profile?.possession ?? 50,
      shots: Math.min(24, Math.max(6, profile?.shots ?? 12)),
      accuracy: 0.35,
      red: 0.05,
      player: {
        minutes: record?.games
          ? Math.min(90, record.minutes / record.games)
          : 75,
        goals: (player?.share ?? 0.16) * rates[i],
        assists: props[1].mean ?? 0.1,
        shots: props[2].mean ?? 2,
        target: props[3].mean ?? 0.7,
      },
    };
  });
  const result: Record<string, number> = {};
  if (!available.some(Boolean)) return result;
  const random = scenarioRandom(JSON.stringify(sides.map((s) => s.team)));
  const scored = [0, 0],
    wins = [0, 0];
  for (let trial = 0; trial < 600; trial++) {
    const game = footballPath(plans, random);
    for (let i = 0; i < 2; i++)
      if (game[i].player[0] > 0) {
        scored[i]++;
        if (game[i].goals > game[1 - i].goals) wins[i]++;
      }
  }
  sides.forEach((s, i) => {
    if (available[i] && scored[i] >= 40) result[s.team] = wins[i] / scored[i];
  });
  return result;
}

export function basketballLinks(plans: RotationPlan[], id: string) {
  const random = scenarioRandom(id);
  const reached = [0, 0],
    wins = [0, 0];
  for (let trial = 0; trial < 600; trial++) {
    const game = basketballPath(plans, random);
    for (let i = 0; i < 2; i++)
      if (game[i].player[0] >= 20) {
        reached[i]++;
        if (game[i].points > game[1 - i].points) wins[i]++;
      }
  }
  return reached.map((n, i) => (n >= 40 ? wins[i] / n : undefined));
}
