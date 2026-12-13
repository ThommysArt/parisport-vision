import type { EventGame } from "./feeds.ts";
import type { Profile, Athlete } from "./review.ts";
import { DAY } from "./fit.ts";

export type TeamUpdate = {
  at: string;
  formation: string;
  players: [string, string, number, number, number, number][];
  stats: (number | null)[];
};
export type Recent = Record<string, TeamUpdate[]>;
const fields = [
  "possession",
  "shots",
  "crosses",
  "corners",
  "saves",
  "direct",
] as const;
const source = [
  "possessionPct",
  "totalShots",
  "totalCrosses",
  "wonCorners",
  "saves",
  "totalLongBalls",
];
// Use a complete XI only. Do not retain raw provider responses on the device.
export function completedSheets(
  data: any,
  g: EventGame,
): Record<string, TeamUpdate> {
  const sheets: Record<string, TeamUpdate> = {};
  if (
    !g.score ||
    data?.header?.id !== g.id ||
    !data?.header?.competitions?.[0]?.status?.type?.completed
  )
    return sheets;
  for (const [id, team] of [
    [g.homeId, g.home],
    [g.awayId, g.away],
  ]) {
    const t = data.rosters?.find((x: any) => x.team?.id === id);
    const stats = data.boxscore?.teams?.find(
      (x: any) => x.team?.id === id,
    )?.statistics;
    const starters = t?.roster?.filter((x: any) => x.starter);
    if (
      starters?.length !== 11 ||
      !starters.every((x: any) => x.athlete?.displayName)
    )
      continue;
    const players: TeamUpdate["players"] = starters.map((p: any) => {
      const stat = (k: string) =>
        Number(p.stats?.find((x: any) => x.name === k)?.value) || 0;
      const sub = data.keyEvents?.find(
        (e: any) =>
          e.type?.type === "substitution" &&
          e.participants?.some((q: any) => q.athlete?.id === p.athlete.id),
      );
      return [
        p.athlete.displayName,
        p.position?.abbreviation || "—",
        Math.min(90, Math.round((sub?.clock?.value ?? 5400) / 60)),
        stat("totalGoals"),
        stat("goalAssists"),
        stat("totalShots"),
      ];
    });
    sheets[team] = {
      at: g.at,
      players,
      formation: t.formation ?? "",
      stats: source.map((k) => {
        const v = stats?.find((x: any) => x.name === k)?.displayValue;
        return v != null && v !== "" && Number.isFinite(+v) ? +v : null;
      }),
    };
  }
  return sheets;
}
export function recentProfile(
  sample: TeamUpdate[],
  prior: Profile | undefined,
  at: number,
): Profile | undefined {
  const valid = sample.filter(
    (s) => Date.parse(s.at) < at && at - Date.parse(s.at) < 42 * DAY,
  );
  if (!valid.length) return;
  const pool = new Map<string, Athlete>();
  const rotations: number[] = [];
  for (const [i, sheet] of valid.entries()) {
    if (i > 0)
      rotations.push(
        sheet.players.filter(
          ([name]) => !valid[i - 1].players.some(([n]) => n === name),
        ).length,
      );
    for (const [
      name,
      position,
      minutes,
      goals,
      assists,
      shots,
    ] of sheet.players) {
      const p = pool.get(name) ?? {
        name,
        position,
        minutes: 0,
        goals: 0,
        assists: 0,
        shots: 0,
        starts: 0,
        games: 0,
        load: 0,
        chance: 0,
        last: "",
        career: prior?.roster.find((x) => x.name === name)?.career,
      };
      p.position = position;
      p.minutes += minutes;
      p.goals += goals;
      p.assists += assists;
      p.shots += shots;
      p.games++;
      p.starts++;
      p.last = sheet.at.slice(0, 10);
      p.chance += 0.8 ** (valid.length - i - 1);
      if (at - Date.parse(sheet.at) < 14 * DAY) p.load += minutes;
      pool.set(name, p);
    }
  }
  for (const p of pool.values())
    p.chance =
      (p.chance + 0.18) / (valid.reduce((a, _, i) => a + 0.8 ** i, 0) + 0.5);
  const mean = (nums: number[]) =>
    nums.length ? nums.reduce((n, x) => n + x, 0) / nums.length : null;
  const last = valid.at(-1)!;
  const profile: Profile = {
    last: last.at.slice(0, 10),
    formation: last.formation,
    matches: valid.length,
    roster: [...pool.values()].sort((a, b) => b.chance - a.chance),
    rotation: mean(rotations),
    coach: prior?.coach,
    possession: null,
    shots: null,
    crosses: null,
    corners: null,
    saves: null,
    direct: null,
  };
  fields.forEach(
    (key, i) =>
      (profile[key] = mean(
        valid.map((s) => s.stats[i]).filter((n): n is number => n !== null),
      )),
  );
  return profile;
}
