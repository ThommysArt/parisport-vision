import { feedJson } from "./feedCache.ts";
import { api, type Context, type EventGame } from "./feeds.ts";
import type { Profile, Athlete } from "./review.ts";
import { DAY } from "./fit.ts";

export type TeamUpdate = {
  at: string;
  formation: string;
  players: [
    string,
    string,
    number,
    number,
    number,
    number,
    boolean?,
    number?,
    boolean?,
  ][];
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
// Require a confirmed XI. Older stored rows without a starter flag contain starters only.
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
    const appeared = t.roster.filter(
      (p: any) =>
        p.athlete?.displayName &&
        (p.starter ||
          p.stats?.some(
            (stat: any) =>
              ["appearances", "subIns"].includes(stat.name) && stat.value > 0,
          )),
    );
    const players: TeamUpdate["players"] = appeared.map((p: any) => {
      const stat = (k: string) =>
        Number(p.stats?.find((x: any) => x.name === k)?.value) || 0;
      const changes = (data.keyEvents ?? [])
        .filter(
          (e: any) =>
            p.athlete.id &&
            ["substitution", "second-yellow-card", "red-card"].includes(
              e.type?.type,
            ) &&
            e.participants?.some((q: any) => q.athlete?.id === p.athlete.id),
        )
        .map((e: any) => Math.min(90, Math.round(e.clock?.value / 60)))
        .filter(Number.isFinite)
        .sort((a: number, b: number) => a - b);
      const start = p.starter ? 0 : (changes.shift() ?? 90);
      const end = changes.shift() ?? 90;
      return [
        p.athlete.displayName,
        p.position?.abbreviation || "—",
        Math.max(0, end - start),
        stat("totalGoals"),
        stat("goalAssists"),
        stat("totalShots"),
        !!p.starter,
        p.stats?.find((x: any) => x.name === "shotsOnTarget")?.value,
        ["totalGoals", "goalAssists", "totalShots"].every((key) =>
          Number.isFinite(p.stats?.find((x: any) => x.name === key)?.value),
        ),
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
          ([name, , , , , , started = true]) =>
            started &&
            !valid[i - 1].players.some(
              ([n, , , , , , priorStart = true]) => n === name && priorStart,
            ),
        ).length,
      );
    for (const [
      name,
      position,
      minutes,
      goals,
      assists,
      shots,
      started = true,
      onTarget,
    ] of sheet.players) {
      const p: Athlete = pool.get(name) ?? {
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
      if (onTarget != null && (p.games === 0 || p.onTarget != null))
        p.onTarget = (p.onTarget ?? 0) + onTarget;
      else p.onTarget = undefined;
      p.games++;
      if (started) p.starts++;
      p.last = sheet.at.slice(0, 10);
      if (started) p.chance += 0.8 ** (valid.length - i - 1);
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

export async function collectSheets(
  context: Context,
  match: EventGame,
  asOf: string,
  now: number,
) {
  const queue = context.games
    .filter(
      (g) =>
        g.score &&
        g.at.slice(0, 10) >= asOf &&
        Date.parse(g.at) < now &&
        [match.home, match.away].some(
          (team) =>
            [g.home, g.away].includes(team) &&
            !context.updates?.[team]?.some((s) => s.at === g.at),
        ),
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 6);
  const fresh: Recent = {};
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      while (queue.length) {
        const g = queue.shift()!;
        try {
          const sheets = completedSheets(
            await feedJson(api + "summary?event=" + encodeURIComponent(g.id)),
            g,
          );
          for (const [team, sheet] of Object.entries(sheets))
            (fresh[team] ??= []).push(sheet);
        } catch {
          /* Partial results still improve the team profile. */
        }
      }
    }),
  );
  return fresh;
}
export function mergeSheets(
  previous: Recent | undefined,
  fresh: Recent,
  now: number,
) {
  const merged = { ...previous };
  for (const [team, rows] of Object.entries(fresh)) {
    const byTime = new Map(
      [...(merged[team] ?? []), ...rows].map((s) => [s.at, s]),
    );
    merged[team] = [...byTime.values()]
      .sort((a, b) => a.at.localeCompare(b.at))
      .slice(-8);
  }
  for (const team in merged)
    if (now - Date.parse(merged[team].at(-1)?.at ?? "") > 42 * DAY)
      delete merged[team];
  return merged;
}
