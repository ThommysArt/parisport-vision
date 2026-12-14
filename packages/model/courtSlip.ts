import {
  upcoming,
  type Library,
  type Game,
  type CourtSport,
  gameDay,
} from "./courts.ts";
import { analyze } from "./courtModel.ts";
import { assess } from "./slip.ts";
import type { Pick } from "./slip.ts";
export const modes = ["Football", "NBA", "Tennis", "Mixed"];
export const slipMode = (lib: Library) =>
  lib.mixed
    ? 3
    : lib.sport === "Basketball"
      ? 1
      : lib.sport === "Tennis"
        ? 2
        : 0;
export function selectMode(lib: Library, i: number): Library {
  return {
    ...lib,
    mixed: i === 3,
    sport: i === 1 ? "Basketball" : i === 2 ? "Tennis" : undefined,
  };
}
export function courtGroups(lib: Library, now: number, sport?: CourtSport) {
  const picks = Object.values(lib.picks).filter(
    (p) => !sport || p.game.sport === sport,
  );
  const eligible = picks.filter(
    (p) =>
      upcoming(p.game, now) &&
      p.probability != null &&
      p.probability >= 0 &&
      p.probability <= 1,
  );
  return { picks, eligible };
}
export function slipReview(
  football: Pick[],
  lib: Library,
  now: number,
  sport?: CourtSport,
) {
  const include = !!sport || lib.mixed;
  const { eligible } = courtGroups(lib, now, sport);
  const extra = include
    ? eligible.map((p) => ({
        game: {
          id: p.game.id,
          home: p.game.sides[0].name,
          away: p.game.sides[1].name,
        },
        probability: p.probability!,
        label: p.game.tour + " · " + p.winner,
        decision: p.flagged ? "Reconsider" : undefined,
        price: 0,
      }))
    : [];
  const all = [...football, ...extra];
  return {
    all,
    assessment: assess(all),
    combined: all.reduce((n, p) => n * p.price, 1),
  };
}
export function suggestions(
  games: Game[],
  lib: Library,
  now: number,
  from: string,
  through: string,
) {
  const candidates = games.flatMap((g) => {
    if (
      !upcoming(g, now) ||
      lib.picks[g.id] ||
      gameDay(g) < from ||
      gameDay(g) > through
    )
      return [];
    const analysis = analyze(g, games, now, 0, undefined, 400);
    if (!analysis.wins.length) return [];
    const i = Number(analysis.wins[1] > analysis.wins[0]);
    return [
      {
        game: g,
        winner: g.sides[i].name,
        probability: analysis.wins[i],
        flagged: true,
      },
    ];
  });
  return candidates.sort((a, b) => b.probability - a.probability);
}
