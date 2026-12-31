import { feedJson } from "./feedCache.ts";
import data from "./court-data.json" with { type: "json" };
import matchesData from "./court-matches.json" with { type: "json" };
import { request, type Game, type Side } from "./courts.ts";

export const asOf = data.asOf;
export const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
const staticProfiles = Object.fromEntries(
  (["ATP", "WTA"] as const).map((t) => [
    t,
    new Map(
      Object.entries(data[t]).map(([k, v]) => [
        normalize(k),
        v as Record<string, number[]>,
      ]),
    ),
  ]),
);
// Dynamic profile override for walk-forward evaluation.
// When set, profile() reads from this instead of static profiles.
let dynamicProfiles: Record<string, Map<string, any>> | null = null;
export function setDynamicProfiles(p: Record<string, Map<string, any>> | null) {
  dynamicProfiles = p;
}
export function dynamicProfilesActive() {
  return dynamicProfiles !== null;
}

// Walk-forward mode: when true, courtHistory() skips the archived array
// and only uses the feed parameter. Used for proper walk-forward NBA eval.
let walkForwardMode = false;
export function setWalkForwardMode(v: boolean) {
  walkForwardMode = v;
}
export function walkForwardModeActive() {
  return walkForwardMode;
}
export function profile(tour: string, name: string) {
  if (dynamicProfiles) return dynamicProfiles[tour]?.get(normalize(name));
  return staticProfiles[tour]?.get(normalize(name));
}
const names: Record<string, string> = data.NBA.teams;
function read(line: (number | string)[]): Side {
  const [id, points, ast, reb, three, attempts, made, shots, ft, ...periods] =
    line.map(Number);
  return {
    id: String(id),
    name: names[id],
    logo: (data.NBA.logos as Record<string, string>)[id],
    points,
    box: { ast, reb, three, attempts, made, shots, ft },
    periods,
  };
}
export const archived: Game[] = Object.entries(data.NBA.games).map(
  ([id, line]) => {
    const [date, a, b] = line as [
      string,
      (string | number)[],
      (string | number)[],
    ];
    const sides: [Side, Side] = [read(a), read(b)];
    sides[0].winner = sides[0].points! > sides[1].points!;
    sides[1].winner = !sides[0].winner;
    return {
      id: "NBA:" + id,
      at: date,
      tour: "NBA",
      title: "NBA",
      sport: "Basketball",
      sides,
      state: "final",
      status: "Final",
      venue: "",
      timed: true,
    };
  },
);
// Tennis archived games from court-matches.json.
function tennisGame(m: any, tour: "ATP" | "WTA", i: number): Game {
  const day = m.day as string;
  const at = `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T12:00Z`;
  const sets = (m.score as string).match(/\d+-\d+/g) || [];
  const winnerPeriods = sets.map((s) => Number(s.split("-")[0]));
  const loserPeriods = sets.map((s) => Number(s.split("-")[1]));
  const winnerSets = winnerPeriods.filter((p, idx) => p > loserPeriods[idx]).length;
  const loserSets = loserPeriods.filter((p, idx) => p > winnerPeriods[idx]).length;
  return {
    id: `tennis:${tour}:${i}`,
    at,
    tour,
    title: m.tourney as string,
    sport: "Tennis",
    sides: [
      {
        id: `w${i}`,
        name: m.winner as string,
        winner: true,
        points: winnerSets,
        periods: winnerPeriods,
      },
      {
        id: `l${i}`,
        name: m.loser as string,
        winner: false,
        points: loserSets,
        periods: loserPeriods,
      },
    ],
    state: "final",
    status: "Final",
    venue: m.surface as string,
    timed: true,
    bestOf: Number(m.best_of) || 3,
  } as Game;
}
export const archivedTennis: Game[] = [
  ...((matchesData.ATP || []) as any[]).map((m, i) => tennisGame(m, "ATP", i)),
  ...((matchesData.WTA || []) as any[]).map((m, i) => tennisGame(m, "WTA", i)),
];

// Pre-sort archived games by date for binary search in courtHistory().
const archivedByDate = [...archived, ...archivedTennis]
  .map((g) => ({ game: g, at: Date.parse(g.at) }))
  .sort((a, b) => a.at - b.at);
const archivedTimes = archivedByDate.map((x) => x.at);

// Binary search: first index with time >= target
function lowerBound(times: number[], target: number): number {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// Source both the short box-score window and the longer NBA schedule from
// the same deduplicated finals, with one pre-match cutoff.
export function courtHistory(g: Game, feed: Game[], now: number, days = 100) {
  const tipoff = Date.parse(g.at);
  const end = Math.min(tipoff, now);
  const windowStart = end - days * 86400000;
  const all = new Map<string, { game: Game; age: number }>();

  // Binary search the pre-sorted archived array for the date window
  // Skip in walk-forward mode (feed provides prior games)
  if (!walkForwardMode) {
    const lo = lowerBound(archivedTimes, windowStart);
    const hi = lowerBound(archivedTimes, end);
    for (let i = lo; i < hi; i++) {
      const { game, at } = archivedByDate[i];
      const age = (tipoff - at) / 86400000;
      if (
        game.id === g.id ||
        game.tour !== g.tour ||
        // Archived NBA games carry tip-off times, not final buzzer times.
        // Keep concurrent games out of historical schedule ratings.
        (g.tour === "NBA" && age < 0.25) ||
        game.state !== "final" ||
        !(at < end && age <= days)
      )
        continue;
      if (!all.has(game.id) || game.sides.every((s) => s.box))
        all.set(game.id, { game, age });
    }
  }
  // Feed games (live/recent) - typically small
  for (const game of feed) {
    const at = Date.parse(game.at);
    const age = (tipoff - at) / 86400000;
    if (
      game.id === g.id ||
      game.tour !== g.tour ||
      game.state !== "final" ||
      !(at < end && age <= days)
    )
      continue;
    if (!all.has(game.id) || game.sides.every((s) => s.box))
      all.set(game.id, { game, age });
  }
  const schedule = [...all.values()].sort((a, b) => a.age - b.age);
  const recent = schedule.filter((x) => x.age <= 100).map((x) => x.game);
  const isTennis = g.tour === "ATP" || g.tour === "WTA";
  const rows = g.sides.map((s) =>
    recent
      .filter((m) =>
        isTennis
          ? m.sides.some((p) => p.name === s.name)
          : m.sides.some((p) => p.id === s.id),
      )
      .slice(0, 15)
      .map((m) => {
        const i = isTennis
          ? m.sides.findIndex((p) => p.name === s.name)
          : m.sides[0].id === s.id ? 0 : 1;
        return { game: m, side: m.sides[i], opp: m.sides[1 - i] };
      }),
  );
  return { rows, schedule };
}
export function history(g: Game, feed: Game[], now: number) {
  return courtHistory(g, feed, now).rows;
}
type Row = ReturnType<typeof history>[number][number];
export type Player = {
  name: string;
  id: string;
  pts: number;
  ast: number;
  reb: number;
  three: number;
  minutes: number;
};
type Injury = { id: string; name: string; status: string; date: string };
export type Choice = { id: string; name: string; status?: string };
export type Report = {
  squad?: Choice[][];
  selected?: (string | undefined)[];
  logs?: Record<string, Player[]>;
  rosters: Player[][][];
  injuries: (Injury[] | undefined)[];
  sample: number[];
};
type InjuryFeed = {
  injuries: {
    id: string;
    injuries: {
      athlete: { id: string; displayName: string };
      status: string;
      date: string;
    }[];
  }[];
};
type BoxFeed = {
  boxscore: {
    players: {
      team: { id: string };
      statistics: {
        names: string[];
        athletes: {
          athlete: { id: string; displayName: string };
          didNotPlay: boolean;
          stats: string[];
        }[];
      }[];
    }[];
  };
};
function roster(data: BoxFeed, id: string) {
  const table = data.boxscore.players.find((t) => t.team.id === id)
    ?.statistics[0];
  if (!table) return [];
  return table.athletes.flatMap((a) => {
    if (a.didNotPlay) return [];
    const get = (name: string) =>
      parseInt(a.stats[table.names.indexOf(name)], 10);
    const line = {
      name: a.athlete.displayName,
      id: a.athlete.id,
      pts: get("PTS"),
      ast: get("AST"),
      reb: get("REB"),
      three: get("3PT"),
      minutes: get("MIN"),
    };
    return [line.pts, line.ast, line.reb, line.three, line.minutes].every(
      Number.isFinite,
    )
      ? [line]
      : [];
  });
}
export async function scout(
  g: Game,
  rows: Row[][],
  signal: AbortSignal,
): Promise<Report> {
  const squad = Promise.all(
    g.sides.map(async (s) => {
      try {
        const data: { athletes: { id: string; displayName: string }[] } =
          await request(
            "basketball/nba/teams/" + encodeURIComponent(s.id) + "/roster",
            signal,
          );
        return data.athletes
          .filter((p) => p.id && p.displayName)
          .map((p) => ({ id: p.id, name: p.displayName }));
      } catch {
        return [];
      }
    }),
  );
  const injuries = request("basketball/nba/injuries", signal)
    .then((d: InjuryFeed) =>
      g.sides.map((s) => {
        if (!Array.isArray(d.injuries)) return undefined;
        return (d.injuries.find((t) => t.id === s.id)?.injuries ?? [])
          .filter((x) => x.athlete?.id && x.status)
          .map((x) => ({
            id: x.athlete.id,
            name: x.athlete.displayName,
            status: x.status,
            date: x.date,
          }));
      }),
    )
    .catch(() => [undefined, undefined]);
  const games = [
    ...new Set(rows.flatMap((r) => r.slice(0, 5).map((x) => x.game.id))),
  ];
  const boxes = new Map<string, BoxFeed>();
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (games.length && !signal.aborted) {
        const id = games.shift()!;
        try {
          const b: BoxFeed = await request(
            "basketball/nba/summary?event=" + encodeURIComponent(id.slice(4)),
            signal,
          );
          if (Array.isArray(b.boxscore?.players)) boxes.set(id, b);
        } catch {
          /* Preserve other completed boxes. */
        }
      }
    }),
  );
  const rosters = rows.map((r, i) =>
    r.slice(0, 5).flatMap((x) => {
      const box = boxes.get(x.game.id);
      if (!box) return [];
      const team = roster(box, g.sides[i].id);
      return team.length ? [team] : [];
    }),
  );
  return {
    rosters,
    squad: await squad,
    injuries: await injuries,
    sample: rosters.map((r) => r.length),
  };
}

type Story = { headline: string; description?: string; published: string };
export function availability(stories: Story[], g: Game, now: number) {
  const cutoff = Math.min(now, Date.parse(g.at));
  return stories
    .filter((article) => {
      const age = cutoff - Date.parse(article.published);
      const text = article.headline + " " + (article.description ?? "");
      return (
        age >= 0 &&
        age < 30 * 86400000 &&
        /injur|withdraw|pulls? out|surgery|retire[ds] |won.t play|illness|ruled out|fitness|sidelined/i.test(
          text,
        ) &&
        g.sides.some(
          (p) =>
            normalize(p.name).length >= 6 &&
            normalize(text).includes(normalize(p.name)),
        )
      );
    })
    .slice(0, 3)
    .map((a) => "ESPN · " + a.published.slice(0, 10) + " · " + a.headline);
}
export async function healthNews(g: Game, signal: AbortSignal) {
  try {
    const news = await request(
      "tennis/" + g.tour.toLowerCase() + "/news?limit=50",
      signal,
    );
    return availability(news.articles, g, Date.now());
  } catch {
    return undefined;
  }
}
export function rotation(report: Report, i: number) {
  const pool = new Map<string, Choice>();
  const current = report.squad?.[i];
  for (const p of current?.length ? current : report.rosters[i].flat()) {
    const status = report.injuries[i]?.find((x) => x.id === p.id)?.status;
    pool.set(p.id, { id: p.id, name: p.name, status });
  }
  return [...pool.values()].sort((a, b) => a.name.localeCompare(b.name));
}
type Logs = {
  names: string[];
  events: Record<string, { gameDate: string }>;
  seasonTypes: {
    categories: { events?: { eventId: string; stats: string[] }[] }[];
  }[];
};
export async function playerLog(p: Choice, g: Game, signal: AbortSignal) {
  const data: Logs = await feedJson(
    "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/" +
      encodeURIComponent(p.id) +
      "/gamelog",
    signal,
  );
  const seen = new Set<string>();
  return data.seasonTypes
    .flatMap((s) => s.categories.flatMap((c) => c.events ?? []))
    .flatMap((e) => {
      const at = Date.parse(data.events[e.eventId]?.gameDate);
      if (
        !Number.isFinite(at) ||
        at >= Math.min(Date.now(), Date.parse(g.at)) ||
        seen.has(e.eventId)
      )
        return [];
      seen.add(e.eventId);
      const get = (k: string) => parseInt(e.stats[data.names.indexOf(k)], 10);
      const line = {
        id: p.id,
        name: p.name,
        minutes: get("minutes"),
        pts: get("points"),
        ast: get("assists"),
        reb: get("totalRebounds"),
        three: get("threePointFieldGoalsMade-threePointFieldGoalsAttempted"),
      };
      return line.minutes > 0 &&
        [line.pts, line.ast, line.reb, line.three].every(Number.isFinite)
        ? [{ at, line }]
        : [];
    })
    .sort((a, b) => b.at - a.at)
    .map((x) => x.line);
}
