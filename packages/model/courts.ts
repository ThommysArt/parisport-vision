import { nbaOpening, type NbaBook } from "./nbaFeatures.ts";
import { boardJson, feedJson } from "./feedCache.ts";
// ESPN scoreboards use a flat NBA schedule and tournament draws for tennis.
export const sports = ["Football", "Basketball", "Tennis"] as const;
export type CourtSport = "Basketball" | "Tennis";
type Tour = "NBA" | "ATP" | "WTA";
export type Box = {
  ast: number;
  reb: number;
  three: number;
  attempts: number;
  made: number;
  shots: number;
  ft: number;
};
export type Side = {
  logo?: string;
  tiebreaks?: (number | null)[];
  observed?: Record<string, string>;
  box?: Box;
  id: string;
  name: string;
  record?: string;
  split?: string;
  seed?: number;
  rank?: number;
  rankAtEvent?: number;
  winner?: boolean;
  points?: number;
  periods: number[];
};
export type Game = {
  nbaOpening?: ReturnType<typeof nbaOpening>;
  id: string;
  notes?: string[];
  archiveDate?: "Match date" | "Tournament start";
  major?: boolean;
  bestOf?: number;
  neutral?: boolean;
  sport: CourtSport;
  tour: Tour;
  title: string;
  venue: string;
  at: string;
  timed: boolean;
  state: "scheduled" | "live" | "final" | "other";
  status: string;
  period?: number;
  clock?: number;
  sides: [Side, Side];
};
export type Library = {
  sport?: CourtSport;
  mixed?: boolean;
  saved: Record<string, Game>;
  picks: Record<
    string,
    {
      game: Game;
      winner: string;
      market?: boolean;
      probability?: number;
      flagged?: boolean;
    }
  >;
};
export const emptyLibrary: Library = { saved: {}, picks: {} };

export function tennisRankLabel(tour: Game["tour"], side: Side) {
  if (tour === "NBA") return;
  if (side.rankAtEvent) return tour + " #" + side.rankAtEvent + " at event";
  if (side.rank) return tour + " #" + side.rank;
}

type Competitor = {
  id: string;
  team?: { displayName: string; logo?: string };
  statistics?: { name: string; displayValue: string }[];
  athlete?: { displayName: string; flag?: { href: string } };
  homeAway?: string;
  records?: { type: string; summary: string }[];
  score?: string;
  curatedRank?: { current: number };
  winner?: boolean;
  linescores?: { value: number; tiebreak?: number }[];
};
type Competition = {
  odds?: NbaBook[];
  id: string;
  date: string;
  notes?: { text: string }[];
  wasSuspended?: boolean;
  neutralSite?: boolean;
  format?: { regulation?: { periods?: number } };
  timeValid?: boolean;
  venue?: { fullName?: string; court?: string };
  round?: { displayName: string };
  status?: {
    period?: number;
    clock?: number;
    type?: {
      name: string;
      state: string;
      shortDetail: string;
      description: string;
      completed: boolean;
    };
  };
  competitors?: Competitor[];
};
type Scoreboard = {
  events: {
    name: string;
    major?: boolean;
    competitions?: Competition[];
    groupings?: { grouping: { slug: string }; competitions: Competition[] }[];
  }[];
};

function readBox(p: Competitor): Box | undefined {
  const stats = Object.fromEntries(
    (p.statistics ?? []).map((x) => [x.name, Number(x.displayValue)]),
  );
  const box = {
    ast: stats.assists,
    reb: stats.rebounds,
    three: stats.threePointFieldGoalsMade,
    attempts: stats.threePointFieldGoalsAttempted,
    made: stats.fieldGoalsMade,
    shots: stats.fieldGoalsAttempted,
    ft: stats.freeThrowsAttempted,
  };
  return Object.values(box).every((x) => Number.isFinite(x) && x >= 0) &&
    box.shots > 0
    ? box
    : undefined;
}

export function parseBoard(tour: Tour, data: Scoreboard): Game[] {
  if (!Array.isArray(data?.events)) throw Error("Missing scoreboard");
  const games: Game[] = [];
  const nba = tour === "NBA";
  for (const event of data.events) {
    const matches = nba
      ? event.competitions
      : event.groupings?.find(
          (g) =>
            g.grouping.slug ===
            (tour === "ATP" ? "mens-singles" : "womens-singles"),
        )?.competitions;
    for (const c of matches ?? []) {
      const status = c.status?.type;
      if (
        !status ||
        !c.id ||
        !Number.isFinite(Date.parse(c.date)) ||
        c.competitors?.length !== 2
      )
        continue;
      const sides = c.competitors.map((p): Side => ({
        id: p.id,
        name: (nba ? p.team : p.athlete)?.displayName?.trim() ?? "",
        logo: nba ? p.team?.logo : p.athlete?.flag?.href,
        box: nba && status.completed ? readBox(p) : undefined,
        tiebreaks: p.linescores?.map((l) => l.tiebreak ?? null),
        observed: status.completed
          ? Object.fromEntries(
              (p.statistics ?? [])
                .filter(
                  (s) => !s.name.startsWith("avg") && s.displayValue != null,
                )
                .map((s) => [s.name, String(s.displayValue)]),
            )
          : undefined,
        winner: p.winner,
        record: p.records?.find((r) => r.type === "total")?.summary,
        split: p.records?.find(
          (r) => r.type === (p.homeAway === "home" ? "home" : "road"),
        )?.summary,
        seed: p.curatedRank?.current,
        points:
          nba && p.score && /^\d+$/.test(p.score) ? Number(p.score) : undefined,
        periods:
          p.linescores?.map((l) => l.value).filter(Number.isFinite) ?? [],
      }));
      if (
        sides.some(
          (p) =>
            !p.id ||
            !p.name ||
            /^(tbd|bye|qualifier|unknown|to be determined)$/i.test(p.name),
        ) ||
        sides[0].id === sides[1].id
      )
        continue;
      if (nba && c.competitors[1].homeAway === "home") sides.reverse();
      const state = status.completed
        ? "final"
        : status.name === "STATUS_SCHEDULED"
          ? "scheduled"
          : status.state === "in"
            ? "live"
            : "other";
      games.push({
        id: tour + ":" + c.id,
        nbaOpening:
          nba &&
          state === "scheduled" &&
          Array.isArray(c.odds) &&
          c.competitors.some((p) => p.homeAway === "home") &&
          c.competitors.some((p) => p.homeAway === "away")
            ? nbaOpening(c.odds, sides[0].id, sides[1].id)
            : undefined,
        notes: [
          ...(c.wasSuspended ? ["Match was suspended"] : []),
          ...(c.notes ?? []).map((n) => n.text).filter(Boolean),
        ],
        neutral: c.neutralSite,
        major: event.major,
        bestOf: c.format?.regulation?.periods,
        sport: nba ? "Basketball" : "Tennis",
        tour,
        title: nba
          ? "NBA"
          : [tour, event.name, c.round?.displayName]
              .filter(Boolean)
              .join(" · "),
        venue: [c.venue?.fullName, c.venue?.court].filter(Boolean).join(" · "),
        at: c.date,
        timed: c.timeValid !== false,
        state,
        period: c.status?.period,
        clock: c.status?.clock,
        status:
          state === "scheduled"
            ? "Scheduled"
            : status.shortDetail || status.description || "Status unknown",
        sides: [sides[0], sides[1]],
      });
    }
  }
  return games;
}

export function dateKey(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function gameDay(g: Game) {
  return g.timed ? dateKey(new Date(g.at)) : g.at.slice(0, 10);
}
export function dayRange(today: string) {
  return Array.from({ length: 15 }, (_, i) => {
    const date = new Date(today + "T12:00:00");
    date.setDate(date.getDate() + i - 7);
    return dateKey(date);
  });
}
export function when(g: Game) {
  const day = new Date(gameDay(g) + "T12:00:00").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  if (g.archiveDate) return day + " · " + g.archiveDate;
  return (
    day +
    " · " +
    (g.timed
      ? new Date(g.at).toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "Time TBC")
  );
}
export function marketsOpen(g: Game) {
  return g.state === "scheduled" || g.state === "live";
}
export function upcoming(g: Game, now: number) {
  return (
    g.state === "scheduled" &&
    (g.timed ? Date.parse(g.at) > now : gameDay(g) > dateKey(new Date(now)))
  );
}
export function score(g: Game, now: number) {
  if (g.state === "scheduled")
    return !g.timed
      ? "Time TBC"
      : upcoming(g, now)
        ? "Scheduled"
        : "Awaiting update";
  const [a, b] = g.sides;
  const result =
    g.tour === "NBA"
      ? a.points != null && b.points != null
        ? a.points + "–" + b.points
        : ""
      : a.periods
          .slice(0, b.periods.length)
          .map((v, i) => v + "–" + b.periods[i])
          .join("  ");
  return [g.status, result].filter(Boolean).join(" · ");
}

export function describe(g: Game, games: Game[], now: number) {
  const nba = g.tour === "NBA";
  const stats = g.sides.map((side, i) => {
    const recent = games
      .filter(
        (m) =>
          m.tour === g.tour &&
          m.state === "final" &&
          Date.parse(m.at) < Math.min(now, Date.parse(g.at)) &&
          m.sides.some(
            (p) => p.id === side.id && typeof p.winner === "boolean",
          ),
      )
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      .slice(0, 5);
    const form = recent.map((m) =>
      m.sides.find((p) => p.id === side.id)?.winner ? "W" : "L",
    );
    const results = recent.map((m, j) => {
      const opponent = m.sides[m.sides[0].id === side.id ? 1 : 0];
      return form[j] + " vs " + opponent.name;
    });
    const notes = nba
      ? [
          i ? "Away" : "Home",
          side.record && "Overall " + side.record,
          side.split && "Venue record " + side.split,
        ]
      : [
          side.rank && g.state === "scheduled"
            ? "Tour rank " + side.rank
            : null,
          side.seed && "Seed " + side.seed,
        ];
    if (side.periods.length)
      notes.push(
        (nba ? "Quarters / OT" : "Sets") + " · " + side.periods.join(" / "),
      );
    if (side.winner) notes.push("Winner");
    notes.push(
      form.length
        ? "Recent · " + results.join(" · ")
        : "No recent results in this window",
    );
    return { notes: notes.filter(Boolean).join(" · "), form };
  });
  let basis = "";
  let strengths = g.sides.map((p) => {
    if (!nba) return p.rank ? -Math.log(p.rank) * 0.22 : undefined;
    if (!p.record?.match(/^\d+-\d+$/)) return;
    const [w, l] = p.record.split("-").map(Number);
    return w + l >= 3 ? Math.log((w + 5) / (l + 5)) * 0.6 : undefined;
  });
  if (strengths.every((x) => x != null))
    basis = nba
      ? "Season win records, shrunk toward even"
      : "Current ATP/WTA rankings";
  else if (stats.every((s) => s.form.length >= 2)) {
    strengths = stats.map(
      (s) => (s.form.filter((x) => x === "W").length - s.form.length / 2) * 0.2,
    );
    basis = "Recent wins and losses in this window";
  }
  const eligible = marketsOpen(g);
  const first =
    basis && eligible
      ? Math.round(100 / (1 + Math.exp(strengths[1]! - strengths[0]!)))
      : undefined;
  const seeded = g.sides.filter((p) => p.seed);
  const lean =
    !nba && seeded.length === 1
      ? "Tournament seeding favours " +
        seeded[0].name +
        ". High uncertainty. No comparable data for a percentage."
      : "Insufficient comparable data for a forecast.";
  const explanation = !eligible
    ? "Forecast unavailable for this match."
    : !basis
      ? lean
      : basis + ". Experimental, uncalibrated estimate. High uncertainty.";
  return {
    stats,
    percent: first == null ? undefined : [first, 100 - first],
    explanation,
  };
}

// Keep the probability from the time of selection, even as the match progresses.
export function reconcileGames(library: Library, games: Game[]): Library {
  const picks = { ...library.picks };
  const saved = { ...library.saved };
  let changed = false;
  for (const game of games) {
    const pick = picks[game.id];
    if (pick && pick.game.state !== "final" && pick.game.state !== game.state) {
      picks[game.id] = { ...pick, game };
      changed = true;
    }
    if (
      saved[game.id] &&
      saved[game.id].state !== "final" &&
      saved[game.id].state !== game.state
    ) {
      saved[game.id] = game;
      changed = true;
    }
  }
  return changed ? { ...library, picks, saved } : library;
}

export function toggleSaved(lib: Library, g: Game): Library {
  const saved = { ...lib.saved };
  if (saved[g.id]) delete saved[g.id];
  else saved[g.id] = g;
  return { ...lib, saved };
}
export function pickWinner(
  lib: Library,
  g: Game,
  winner?: string,
  now = Date.now(),
  probability?: number,
  flagged = false,
): Library {
  const picks = { ...lib.picks };
  if (!winner || picks[g.id]?.winner === winner) delete picks[g.id];
  else if (marketsOpen(g) && g.sides.some((p) => p.name === winner))
    picks[g.id] = { game: g, winner, probability, flagged };
  return { ...lib, picks };
}

const base = "https://site.api.espn.com/apis/site/v2/sports/";
export function pickEvent(
  lib: Library,
  g: Game,
  label: string,
  now = Date.now(),
  probability?: number,
  flagged = false,
): Library {
  if (!marketsOpen(g) || !label) return lib;
  const picks = { ...lib.picks };
  if (picks[g.id]?.market && picks[g.id].winner === label) delete picks[g.id];
  else
    picks[g.id] = {
      game: g,
      winner: label,
      market: true,
      probability,
      flagged,
    };
  return { ...lib, picks };
}
export async function request(path: string, signal: AbortSignal) {
  return feedJson(base + path, signal);
}
type Rankings = {
  rankings: {
    type: string;
    ranks: { athlete: { id: string }; current: number }[];
  }[];
};
export async function schedule(
  sport: CourtSport,
  today: string,
  signal: AbortSignal,
  cachedOnly = false,
) {
  const days = dayRange(today);
  const key = (d: string) => d.replaceAll("-", "");
  const games = new Map<string, Game>();
  const ranks = new Map<string, number>();
  let errors = 0,
    loaded = 0,
    staleBoards = 0;
  async function load(tour: Tour, dates: string) {
    const path =
      tour === "NBA" ? "basketball/nba" : "tennis/" + tour.toLowerCase();
    try {
      const { data, stale } = await boardJson(
        base + path + "/scoreboard?dates=" + dates + "&limit=200",
        signal,
        cachedOnly,
      );
      for (const game of parseBoard(tour, data))
        if (days.includes(gameDay(game))) games.set(game.id, game);
      loaded++;
      if (stale) staleBoards++;
    } catch {
      errors++;
    }
  }
  if (sport === "Basketball") {
    // NBA dates are Eastern. Include the adjacent days for local time zones.
    // Load both sides of local midnight before the rest of the window.
    const queue = days
      .slice(6, 9)
      .concat(
        dayRange(days[0])[6],
        days.slice(0, 6),
        days.slice(9),
        dayRange(days.at(-1)!)[8],
      );
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (queue.length && !signal.aborted)
          await load("NBA", key(queue.shift()!));
      }),
    );
  } else {
    await Promise.all(
      (["ATP", "WTA"] as const).flatMap((tour) => {
        const slug = tour.toLowerCase();
        return [
          load(tour, key(days[0]) + "-" + key(days.at(-1)!)),
          (async () => {
            try {
              const { data }: { data: Rankings } = await boardJson(
                base + "tennis/" + slug + "/rankings",
                signal,
                cachedOnly,
              );
              for (const row of data.rankings.find((r) => r.type === slug)
                ?.ranks ?? [])
                if (Number.isInteger(row.current) && row.current > 0)
                  ranks.set(tour + row.athlete.id, row.current);
            } catch {
              errors++;
            }
          })(),
        ];
      }),
    );
    for (const g of games.values())
      for (const p of g.sides) p.rank = ranks.get(g.tour + p.id);
  }
  return {
    games: [...games.values()].sort(
      (a, b) => Date.parse(a.at) - Date.parse(b.at),
    ),
    warning: !loaded
      ? "ESPN schedule unavailable. Retry or open saved snapshots."
      : staleBoards
        ? errors
          ? "Showing cached fixtures. Some ESPN data is still unavailable."
          : "Showing cached fixtures while ESPN refreshes are unavailable."
        : errors
          ? "Some ESPN data unavailable. Coverage may be incomplete."
          : "",
  };
}
